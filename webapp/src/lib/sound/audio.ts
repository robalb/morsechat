const BASE_GAIN = 0.0000001;
const ENVELOPE_HZ = 150;
const IDLE_SUSPEND = 30000;
const MIN_LEAD = 0.01;

export const DEFAULT_FREQUENCY = 400;

let context: AudioContext | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

/**
 * Returns the page's single AudioContext, creating it on the first call and
 * registering one-shot window listeners that resume it on the first gesture.
 *
 * @returns the shared AudioContext
 */
export function audioContext(): AudioContext {
  if (!context) {
    context = new AudioContext();
    idle = setTimeout(() => void context?.suspend(), IDLE_SUSPEND);
    for (const event of ['keydown', 'touchstart', 'mousedown'] as const) {
      window.addEventListener(event, resumeAudio, { once: true, passive: true });
    }
  }
  return context;
}

/** Resumes the shared AudioContext. */
export function resumeAudio() {
  clearTimeout(idle);
  idle = setTimeout(() => void context?.suspend(), IDLE_SUSPEND);
  return context?.state === 'suspended' ? context.resume() : undefined;
}

export class Tone {
  #frequency: number;
  #volume: number;

  #oscillator: OscillatorNode | null = null;
  #envelope: ConstantSourceNode | null = null;
  #gain: GainNode | null = null;
  #playing = false;
  #origin = { audio: 0, performance: 0 };

  /**
   * @param frequency - the note, in hz
   * @param volume - 0-100, the scale both volume settings use
   */
  constructor(frequency: number, volume: number) {
    this.#frequency = frequency;
    this.#volume = volume;
  }

  /** Sets the note in hz, applied at once when the oscillator exists. */
  set frequency(hz: number) {
    this.#frequency = hz;
    if (this.#oscillator) {
      this.#oscillator.frequency.setValueAtTime(hz, audioContext().currentTime);
    }
  }

  /** Sets the volume, 0-100, applied at once while the tone is sounding. */
  set volume(value: number) {
    this.#volume = value;
    if (this.#playing) this.#apply(this.#level());
  }

  /**
   * Sets the origin that times given to `on`, `off` and `cancel` are measured
   * from: now sounds one audio callback from now, so that a step can still be
   * scheduled or cancelled up to its own time, before the audio thread renders
   * it. Steps keep their exact spacing however late the timers that schedule
   * them run. The origin is kept while the audio clock still runs that far
   * ahead, so the steps of consecutive calls keep their spacing too.
   */
  sync() {
    resumeAudio();
    this.#build();
    const ctx = audioContext();
    const lead = Math.max(ctx.baseLatency || 0, MIN_LEAD);
    const ahead = this.#time(performance.now()) - ctx.currentTime;
    if (ahead < 0 || ahead > 2 * lead) {
      this.#origin = { audio: ctx.currentTime + lead, performance: performance.now() };
    }
  }

  /**
   * Sounds the tone, building its nodes on the first call and resuming the
   * shared AudioContext. Without `at` it sounds now; with it, at that
   * performance.now() time, on the audio clock (see `sync`).
   */
  on(at?: number) {
    resumeAudio();
    this.#build();
    if (at === undefined) {
      this.#playing = true;
      this.#now(this.#level());
    } else {
      this.#playing = false;
      this.#envelope?.offset.setValueAtTime(this.#level(), this.#time(at));
    }
  }

  /**
   * Silences the tone, leaving its nodes in place for the next `on()`: now,
   * or at the performance.now() time `at`, on the audio clock.
   */
  off(at?: number) {
    if (!this.#gain) return;
    this.#playing = false;
    if (at === undefined) this.#now(BASE_GAIN);
    else this.#envelope?.offset.setValueAtTime(BASE_GAIN, this.#time(at));
  }

  /**
   * Drops what was scheduled from `at` on, unless the audio thread has already
   * rendered `at`.
   *
   * @returns false when it was too late: a tone scheduled at `at` has started
   */
  cancel(at: number): boolean {
    if (!this.#envelope) return true;
    const time = this.#time(at);
    if (time < audioContext().currentTime) return false;
    this.#envelope.offset.cancelScheduledValues(time);
    return true;
  }

  /** Stops the oscillator and takes the nodes out of the audio graph for good. */
  disconnect() {
    const gain = this.#gain;
    this.off();
    if (this.#oscillator) {
      const end = audioContext().currentTime + 0.05;
      this.#oscillator.onended = () => gain?.disconnect();
      this.#oscillator.stop(end);
      this.#envelope?.stop(end);
    }
    this.#oscillator = null;
    this.#envelope = null;
    this.#gain = null;
  }

  /**
   * @returns the gain a sounding tone sits at, never zero: a gain of zero
   * silences the whole graph in some browsers
   */
  #level(): number {
    const volume = Math.min(Math.max(this.#volume, 0), 100);
    return (volume + BASE_GAIN) / 100;
  }

  /** Steps the envelope to a level, which the low-pass then ramps the gain to. */
  #apply(level: number) {
    if (this.#envelope) this.#envelope.offset.value = level;
  }

  /** Steps the envelope now, dropping anything scheduled. */
  #now(level: number) {
    if (!this.#envelope) return;
    this.#envelope.offset.cancelScheduledValues(audioContext().currentTime);
    this.#apply(level);
  }

  /** The audio clock time of a performance.now() time, from the last `sync`. */
  #time(at: number): number {
    return this.#origin.audio + (at - this.#origin.performance) / 1000;
  }

  /** Builds the oscillator and gain nodes and starts them, once per tone. */
  #build() {
    if (this.#gain) return;
    const ctx = audioContext();
    const oscillator = ctx.createOscillator();
    oscillator.frequency.value = this.#frequency;
    oscillator.type = 'sine';
    // The envelope only steps, and a low-pass on the audio thread shapes the
    // ramps rather than scheduled ramps: Firefox's currentTime can lag the
    // rendering by a few ms on a busy page, and a ramp that starts in the past
    // is skipped, which clicks. A step in the past just applies at once.
    const envelope = ctx.createConstantSource();
    envelope.offset.value = BASE_GAIN;
    const smooth = ctx.createBiquadFilter();
    smooth.type = 'lowpass';
    smooth.frequency.value = ENVELOPE_HZ;
    smooth.Q.value = -6; // in dB: critically damped, so no overshoot
    const gain = ctx.createGain();
    gain.gain.value = 0;
    envelope.connect(smooth).connect(gain.gain);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    envelope.start();
    this.#oscillator = oscillator;
    this.#envelope = envelope;
    this.#gain = gain;
  }
}

export function frequencyFromCallsign(callsign: string): number {
  const scale = [261, 293, 329, 392, 440];
  const pool = [...scale, ...scale.map((f) => f * 2)];

  let hash = 0;
  for (let i = 0; i < callsign.length; i++) {
    hash = (hash << 5) - hash + callsign.charCodeAt(i);
    hash = hash & hash;
  }
  return pool[Math.abs(hash % pool.length)];
}
