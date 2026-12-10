import type { Dialect } from '$lib/utils/dialects';

import { Decoder, type Letter } from './decode';

const BEAM = 50;
const MARGIN = 3;
const REWRITE = 6;
const SAME = 0.1;
const UNLIKELY = -8;
const JUMP = -8;
const WORD = 0.3;
const ANY_LETTER = -Math.log(26);
const GUESSED_DOT = 100;
const LONGEST_DIT = 250;
const FORCE_AFTER = 1000;
const RATIOS = [1, 3, 1, 3];
const [DIT, DAH, GAP, LETTER] = [0, 1, 2, 3];

interface Reading {
  letters: (Letter & { end: number })[];
  code: string;
  means: number[];
  seen: number[];
  score: number;
}

const fit = (ms: number, mean: number, sigma: number) => -Math.log(sigma) - (Math.log(ms / mean) / sigma) ** 2 / 2;

const spread = (r: Reading, c: number) => (r.seen[c] ? 0.25 : r.seen[c ^ 1] ? 0.5 : 0.7);

const plain = (r: Reading) => r.letters.filter((letter) => letter.code !== ' ');

const same = (a: Reading, b: Reading) =>
  a.code === b.code && a.means.every((mean, i) => Math.abs(mean / b.means[i] - 1) < SAME);

export class BeamDecoder extends Decoder {
  #beam: Reading[] = [{ letters: [], code: '', means: [], seen: [0, 0, 0, 0], score: 0 }];
  #free = this.#beam;
  #prefixes: Set<string>;
  #committed = 0;
  #forced = 0;
  #guess: Letter[] = [];
  #last = 0;
  #pressed = false;

  constructor(dialect: Dialect) {
    super(dialect);
    this.#prefixes = new Set(Object.keys(dialect.table).flatMap((code) => [...code].map((_, i) => code.slice(0, i + 1))));
  }

  down(t: number) {
    this.tick(t);
    if (this.timings.length) this.#push(t - this.#last);
    this.#last = t;
    this.#pressed = true;
  }

  up(t: number) {
    if (!this.#pressed) return;
    this.#pressed = false;
    this.#push(t - this.#last);
    this.#last = t;
  }

  tick(t: number) {
    const deadline = this.nextDeadline();
    if (deadline === null || t < deadline) return;
    this.#beam = this.#beam.map((reading) => this.#close(reading)).sort((a, b) => b.score - a.score);
    if (t - this.#last >= FORCE_AFTER) {
      this.#free = this.#free.map((reading) => this.#close(reading)).sort((a, b) => b.score - a.score);
      this.#forced = this.timings.length;
      this.#guess = this.#beam[0].letters;
    }
    this.#settle();
  }

  nextDeadline(): number | null {
    if (this.#pressed || !this.pending) return null;
    const [best] = this.#beam;
    const sure = this.#plausible().every((r) => r.code === best.code && plain(r).length === this.#committed);
    const midpoint = (best.means[GAP] + best.means[LETTER]) / 2;
    return this.#last + (sure && best.code ? Math.min(midpoint, FORCE_AFTER) : FORCE_AFTER);
  }

  #plausible() {
    return this.#beam.filter((r) => r.score >= this.#beam[0].score - MARGIN);
  }

  #push(ms: number) {
    const gap = this.timings.length % 2 === 1;
    this.timings.push(ms);
    this.#beam = this.#extend(this.#beam, ms, gap);
    this.#free = this.#extend(this.#free, ms, gap);
    this.#settle();
  }

  #extend(beam: Reading[], ms: number, gap: boolean) {
    const next = beam.flatMap((r) => (gap ? this.#gap(r, ms) : this.#press(r, ms))).sort((a, b) => b.score - a.score);
    const kept: Reading[] = [];
    for (const r of next) {
      if (kept.length === BEAM) break;
      if (!kept.some((k) => same(k, r))) kept.push(r);
    }
    return kept;
  }

  #press(r: Reading, ms: number) {
    return (ms > LONGEST_DIT ? [DAH] : [DIT, DAH]).flatMap((c) => {
      const code = r.code + (c === DIT ? '.' : '-');
      const invalid = this.#prefixes.has(r.code) && !this.#prefixes.has(code);
      return this.#observe({ ...r, code, score: r.score + (invalid ? UNLIKELY : 0) }, ms, c);
    });
  }

  #gap(r: Reading, ms: number) {
    const closed = this.#close(r);
    const word = (7 / 3) * r.means[LETTER];
    const space = { code: ' ', char: '  ', end: this.timings.length };
    return [
      ...(r.code ? this.#observe(r, ms, GAP) : []),
      ...this.#observe({ ...closed, score: closed.score + Math.log(1 - WORD) }, ms, LETTER),
      {
        ...closed,
        letters: [...closed.letters, space],
        score: closed.score + Math.log(WORD) + fit(Math.min(ms, word), word, spread(r, LETTER)),
      },
    ];
  }

  #observe(r: Reading, ms: number, c: number): Reading[] {
    const fresh = !r.means.length;
    const means = fresh ? RATIOS.map((ratio) => (ratio * ms) / RATIOS[c]) : r.means;
    const score = r.score - (fresh ? (Math.log(means[DIT] / GUESSED_DOT) / 0.7) ** 2 / 2 : 0);
    const fits = fit(ms, means[c], spread(r, c));
    const factor = ms / means[c];
    const readings = [this.#learn(r, means, score + fits, ms, c)];
    if (c === DAH && factor > 1.5) readings.push({ ...r, means, score: score + UNLIKELY });
    if (Math.abs(Math.log(factor)) > 0.4) {
      const scaled = means.map((mean) => mean * factor);
      readings.push(this.#learn(r, scaled, score + JUMP + fit(ms, ms, spread(r, c)), ms, c));
    }
    return readings;
  }

  #learn(r: Reading, means: number[], score: number, ms: number, c: number): Reading {
    const updated = [...means];
    updated[c] += (ms - updated[c]) / Math.min(r.seen[c] + (r.seen[c ^ 1] ? 2 : 1), 4);
    if (!r.seen[c ^ 1]) updated[c ^ 1] = (updated[c] * RATIOS[c ^ 1]) / RATIOS[c];
    if (!r.seen[GAP] && c !== GAP) updated[GAP] = updated[DIT];
    updated[c | 1] = Math.max(updated[c | 1], 2 * updated[c & 2]);
    return { ...r, means: updated, seen: r.seen.map((n, i) => (i === c ? n + 1 : n)), score };
  }

  #close(r: Reading): Reading {
    if (!r.code) return r;
    const known = Object.hasOwn(this.dialect.table, r.code);
    const char = known ? this.dialect.table[r.code] : ` ${r.code} `;
    const invalid = !known && this.#prefixes.has(r.code);
    return {
      ...r,
      code: '',
      letters: [...r.letters, { code: r.code, char, end: this.timings.length }],
      score: r.score + ANY_LETTER + (invalid ? UNLIKELY : 0),
    };
  }

  #settle() {
    const [fresh] = this.#free;
    if (fresh.seen.every((n) => n) && this.#close(fresh).score > this.#close(this.#beam[0]).score + REWRITE) {
      this.#beam = this.#free;
      this.#committed = 0;
      this.#forced = 0;
    }
    const [best] = this.#beam;
    const sure = plain(best);
    const plausible = this.#plausible().map(plain);
    const from = this.#committed;
    let n = from;
    while (n < sure.length && plausible.every((letters) => letters[n]?.code === sure[n].code)) n++;
    if (n > from) {
      this.#beam = this.#beam.filter((r) =>
        sure.slice(from, n).every((letter, i) => plain(r)[from + i]?.code === letter.code)
      );
      this.#committed = n;
    }
    const to = n ? best.letters.indexOf(sure[n - 1]) + 1 : 0;
    const agreed = !this.#forced || (to > 0 && best.letters[to - 1].end >= this.#forced);
    const rest = agreed ? best.letters.slice(to) : best.letters.filter((letter) => letter.end > this.#forced);
    this.letters = agreed ? best.letters.slice(0, to) : this.#guess;
    this.pending = [...rest.map((letter) => letter.code), best.code].join(' ').trim();
  }
}
