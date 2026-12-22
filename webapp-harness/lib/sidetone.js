/**
 * Runs in the page before the app loads (evaluateOnNewDocument). Records how
 * late each keyer timer fires, where every tone edge lands in the rendered
 * audio (to the sample), and jumps of the audio output clock against the
 * performance clock. `window.__sidetoneCollect()` returns it all.
 */
export function instrument() {
  const log = { timers: [], edges: [], calls: [], output: [], decoders: [] };
  let context = null;

  const later = window.setTimeout.bind(window);
  window.setTimeout = (fn, delay = 0, ...args) => {
    if (typeof fn !== 'function' || !new Error().stack?.includes('keyer')) return later(fn, delay, ...args);
    const due = performance.now() + Math.max(0, Number(delay) || 0);
    return later(() => {
      log.timers.push({ at: due, late: performance.now() - due });
      fn(...args);
    }, delay);
  };

  // Every node that drives an AudioParam (a tone's smoothed envelope) also
  // feeds this worklet, which reports the frame where it crosses half its peak.
  const TAP = `registerProcessor('sidetone-tap', class extends AudioWorkletProcessor {
    peak = 0;
    high = false;
    process([input]) {
      const data = input[0];
      if (data) for (let i = 0; i < data.length; i++) {
        this.peak = Math.max(this.peak, data[i]);
        const high = this.peak > 1e-6 && data[i] > this.peak / 2;
        if (high !== this.high) {
          this.high = high;
          this.port.postMessage({ frame: currentFrame + i, high });
        }
      }
      return true;
    }
  });`;
  const modules = new WeakMap();
  const Context = window.AudioContext;
  window.AudioContext = class extends Context {
    constructor(...args) {
      super(...args);
      context = this;
      modules.set(this, this.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))));
      setInterval(() => {
        if (this.state !== 'running') return;
        const { contextTime, performanceTime } = this.getOutputTimestamp();
        if (performanceTime) log.output.push(performanceTime - contextTime * 1000);
      }, 100);
    }
  };

  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    const result = connect.call(this, target, ...rest);
    if (target instanceof AudioParam) {
      const ctx = this.context;
      void modules.get(ctx)?.then(() => {
        const tap = new AudioWorkletNode(ctx, 'sidetone-tap');
        tap.port.onmessage = ({ data }) => log.edges.push({ t: (data.frame / ctx.sampleRate) * 1000, high: data.high });
        const mute = ctx.createGain();
        mute.gain.value = 0;
        connect.call(this, tap);
        connect.call(tap, mute);
        connect.call(mute, ctx.destination);
      });
    }
    return result;
  };

  // Each call into the keyer's tone notes which message (decoder) it belongs
  // to and the audio clock at that moment, to group the rendered edges.
  const watch = (keyer, tone) => {
    for (const name of ['on', 'off']) {
      const original = tone[name];
      tone[name] = (...args) => {
        const call = { at: performance.now(), ctx: (context?.currentTime ?? 0) * 1000 };
        log.calls.push(call);
        // after the keyer's handler, which may have just started a new message
        queueMicrotask(() => {
          call.d = log.decoders.indexOf(keyer.decoder);
          if (call.d < 0) call.d = log.decoders.push(keyer.decoder) - 1;
        });
        return original.apply(tone, args);
      };
    }
    return tone;
  };
  let morsechat;
  Object.defineProperty(window, 'morsechat', {
    configurable: true,
    get: () => morsechat,
    set(value) {
      morsechat = value;
      const { keyer } = value;
      let tone = keyer.tone && watch(keyer, keyer.tone);
      Object.defineProperty(keyer, 'tone', {
        configurable: true,
        get: () => tone,
        set: (next) => (tone = next && watch(keyer, next)),
      });
    },
  });

  window.__sidetoneCollect = () => ({
    timers: log.timers,
    edges: log.edges,
    calls: log.calls,
    output: log.output,
    messages: log.decoders.map((decoder) => ({
      timings: [...decoder.timings],
      text: decoder.letters.map((letter) => letter.char).join('').trim(),
    })),
    latency: context && { base: context.baseLatency * 1000, output: context.outputLatency * 1000 },
  });
}

const sorted = (values) => [...values].sort((a, b) => a - b);

export function spread(values) {
  const s = sorted(values);
  const at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { n: s.length, median: at(0.5), p90: at(0.9), max: s.at(-1) };
}

const SKIP = 30;

/**
 * Pairs the keyer's scheduled edges with the rendered ones. Consecutive pairs
 * cost how much the interval between them differs; a scheduled gap that was
 * not rendered at all (its two tones merged) skips an off/on pair, and so does
 * a rendered blip the keyer never recorded. Returns [due index, heard index]
 * pairs.
 */
function pair(due, heard) {
  const best = due.map(() => heard.map(() => null));
  if (!heard.length || !heard[0].high) return [];
  best[0][0] = { cost: 0, from: null };
  for (let k = 1; k < due.length; k++) {
    for (let m = 1; m < heard.length; m++) {
      if (heard[m].high !== (k % 2 === 0)) continue;
      for (const a of [0, 2, 4]) {
        for (const b of [0, 2, 4]) {
          const pk = k - 1 - a;
          const pm = m - 1 - b;
          const prev = pk >= 0 && pm >= 0 ? best[pk][pm] : null;
          if (!prev) continue;
          const cost = prev.cost + Math.abs(heard[m].t - heard[pm].t - (due[k] - due[pk])) + SKIP * (a + b);
          if (!best[k][m] || cost < best[k][m].cost) best[k][m] = { cost, from: [pk, pm] };
        }
      }
    }
  }
  let end = null;
  for (const a of [0, 2, 4]) {
    for (const b of [0, 2, 4]) {
      const k = due.length - 1 - a;
      const m = heard.length - 1 - b;
      const cell = k >= 0 && m >= 0 ? best[k][m] : null;
      if (cell && (!end || cell.cost + SKIP * (a + b) < end.cost)) end = { cost: cell.cost + SKIP * (a + b), at: [k, m] };
    }
  }
  const pairs = [];
  for (let at = end?.at; at; at = best[at[0]][at[1]].from) pairs.unshift(at);
  return pairs;
}

/**
 * Lines the rendered tone edges of each message up with the keyer's schedule
 * (the message's own timings) and measures every tone and gap as rendered
 * against its scheduled length.
 */
export function analyzeSidetone({ timers, edges, calls, messages, output, latency }) {
  const starts = messages.map((_, d) => calls.find((call) => call.d === d)?.ctx);
  const intervals = [];
  const merged = [];
  const extra = [];
  messages.forEach(({ timings }, d) => {
    if (starts[d] === undefined || !timings.length) return;
    const end = starts.slice(d + 1).find((start) => start !== undefined) ?? Infinity;
    const heard = edges.filter((edge) => edge.t >= starts[d] - 50 && edge.t < end - 50);
    const due = timings.reduce((at, ms) => [...at, at.at(-1) + ms], [0]);
    const pairs = pair(due, heard);
    for (let i = 1; i < pairs.length; i++) {
      const [pk, pm] = pairs[i - 1];
      const [k, m] = pairs[i];
      for (let skipped = pk + 1; skipped < k; skipped += 2) merged.push({ message: d, k: skipped, gap: due[skipped + 1] - due[skipped] });
      if (m - pm > 1) extra.push({ message: d, k, blips: (m - pm - 1) / 2 });
      if (k - pk === 1) {
        const want = due[k] - due[pk];
        const got = heard[m].t - heard[pm].t;
        intervals.push({ message: d, k, tone: k % 2 === 1, want, got, error: got - want });
      }
    }
    const last = pairs.at(-1)?.[0] ?? -1;
    if (last < due.length - 1) merged.push({ message: d, k: last + 1, gap: null });
  });
  const jumps = output.slice(1).map((offset, i) => offset - output[i]).filter((jump) => Math.abs(jump) > 2);
  return {
    timers: timers.length ? spread(timers.map((timer) => timer.late)) : null,
    lateTimers: timers.filter((timer) => timer.late > 10).length,
    intervals,
    errors: intervals.length ? spread(intervals.map((i) => Math.abs(i.error))) : null,
    worst: [...intervals].sort((a, b) => Math.abs(b.error) - Math.abs(a.error)).filter((i) => Math.abs(i.error) > 5).slice(0, 5),
    merged,
    extra,
    jumps,
    latency,
    outputSamples: output.length,
  };
}

const ms = (value) => `${value.toFixed(value < 10 ? 1 : 0)}ms`;

export function describeSidetone(result, messages) {
  const lines = [];
  const { timers, errors } = result;
  lines.push(timers
    ? `  timers    ${timers.n} keyer timers fired: median ${ms(timers.median)}, p90 ${ms(timers.p90)}, max ${ms(timers.max)} late; ${result.lateTimers} over 10ms`
    : '  timers    none fired');
  lines.push(errors
    ? `  sidetone  ${errors.n} tones and gaps as rendered, off by: median ${ms(errors.median)}, p90 ${ms(errors.p90)}, max ${ms(errors.max)}`
    : messages.some((m) => m.timings.length)
      ? '  sidetone  no tone edges were rendered (sidetone volume 0, or no audio?)'
      : '  sidetone  nothing was keyed');
  for (const i of result.worst) {
    lines.push(`            message ${i.message + 1} edge ${i.k}: ${i.tone ? 'tone' : 'gap'} ${ms(i.got)}, scheduled ${ms(i.want)}`);
  }
  for (const m of result.merged) {
    lines.push(m.gap === null
      ? `  ⚠ merged  message ${m.message + 1}: the last edges from ${m.k} on were not rendered`
      : `  ⚠ merged  message ${m.message + 1} edge ${m.k}: a ${ms(m.gap)} gap was not rendered, its two tones sounded as one`);
  }
  for (const e of result.extra) lines.push(`  ⚠ extra   message ${e.message + 1} edge ${e.k}: ${e.blips} tone(s) rendered that the keyer did not record`);
  const { latency, jumps } = result;
  const clock = result.outputSamples
    ? `${jumps.length} jumps of the output clock${jumps.length ? ` (${jumps.map((j) => ms(j)).join(', ')})` : ''}`
    : 'output clock not reported';
  lines.push(`  output    ${latency ? `latency ${ms(latency.output)} (base ${ms(latency.base)}), ` : ''}${clock}`);
  messages.forEach((m, d) => m.timings.length && lines.push(`  message ${d + 1}  "${m.text}"`));
  return lines;
}
