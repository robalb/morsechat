import type { Dialect } from '$lib/utils/dialects';

const DASH = '–';

export interface Letter {
  code: string;
  char: string;
}

export function dotLength(wpm: number): number {
  return Math.floor(1200 / Math.min(Math.max(wpm, 1), 200));
}

export abstract class Decoder {
  timings: number[] = [];
  letters: Letter[] = [];
  pending = '';
  protected dialect: Dialect;

  constructor(dialect: Dialect) {
    this.dialect = dialect;
  }

  abstract down(t: number): void;
  abstract up(t: number): void;
  abstract tick(t: number): void;
  abstract nextDeadline(): number | null;

  protected commit() {
    if (!this.pending) return;
    const { table } = this.dialect;
    const char = Object.hasOwn(table, this.pending) ? table[this.pending] : ` ${this.pending} `;
    this.letters.push({ code: this.pending, char });
    this.pending = '';
  }

  protected space() {
    this.letters.push({ code: ' ', char: '  ' });
  }
}

export class FixedWpmDecoder extends Decoder {
  #dot: number;
  #last = 0;
  #pressed = false;

  constructor(wpm: number, dialect: Dialect) {
    super(dialect);
    this.#dot = dotLength(wpm);
  }

  down(t: number) {
    this.tick(t);
    if (this.timings.length) {
      const gap = t - this.#last;
      this.timings.push(gap);
      if (gap >= 7 * this.#dot) this.space();
    }
    this.#last = t;
    this.#pressed = true;
  }

  up(t: number) {
    if (!this.#pressed) return;
    const press = t - this.#last;
    this.timings.push(press);
    this.pending += press < 3 * this.#dot ? '.' : '-';
    this.#last = t;
    this.#pressed = false;
  }

  tick(t: number) {
    const deadline = this.nextDeadline();
    if (deadline !== null && t >= deadline) this.commit();
  }

  nextDeadline(): number | null {
    return this.#pressed || !this.pending ? null : this.#last + 3 * this.#dot;
  }
}

const GUESSED_DOT = 100;
const FORCE_AFTER = 1000;

const mean = (values: number[]) => values.reduce((sum, value) => sum + value) / values.length;

const split = (values: number[]) => {
  const min = Math.min(...values);
  return [values.filter((ms) => ms <= 2 * min), values.filter((ms) => ms > 2 * min)];
};

const spread = (values: number[]) => Math.max(...values) > 2 * Math.min(...values);

export class DynamicDecoder extends Decoder {
  #sure = false;
  #dit = 0;
  #dah = 0;
  #gap = 0;
  #letterGap = 0;
  #done = 0;
  #last = 0;
  #pressed = false;
  #start = 0;
  #run = 0;
  #overlong = -1;
  #overlongs = 0;
  #letterGapGuessed = false;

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
    if (!this.#sure) {
      this.#sure = 2 * Math.min(...this.#gaps()) <= FORCE_AFTER;
      this.#letterGapGuessed = this.#sure;
      this.#learn();
    }
    this.#commit();
  }

  nextDeadline(): number | null {
    if (this.#pressed || !this.pending) return null;
    if (this.#sure) return this.#last + (this.#gap + this.#letterGap) / 2;
    return this.#last + Math.min(FORCE_AFTER, 2 * Math.min(...this.#gaps()));
  }

  #gaps(timings = this.timings) {
    return timings.filter((ms, i) => i % 2 && ms < FORCE_AFTER);
  }

  #push(ms: number) {
    this.timings.push(ms);
    if (this.#sure) {
      this.#process();
      return;
    }
    if (spread(this.#gaps())) {
      this.#sure = true;
      this.#learn();
      return;
    }
    this.#estimate(this.timings);
    this.pending = this.timings
      .filter((_, i) => i >= this.#done && i % 2 === 0)
      .map((press) => (this.#dash(press) ? '-' : '.'))
      .join('');
  }

  #dash(ms: number) {
    return 2 * ms >= this.#dit + Math.min(this.#dah, 4 * this.#dit);
  }

  #estimate(timings: number[]) {
    const [gaps, letterGaps] = split(this.#gaps(timings));
    const [dits, dahs] = split(timings.filter((_, i) => i % 2 === 0));
    this.#gap = gaps.length ? mean(gaps) : GUESSED_DOT;
    if (!this.#sure && dahs.length && !letterGaps.length) this.#gap = mean(dahs) / 3;
    this.#letterGap = letterGaps.length ? mean(letterGaps) : 3 * this.#gap;
    this.#dit = dahs.length ? mean(dits) : this.#gap;
    this.#dah = dahs.length ? mean(dahs) : 3 * this.#gap;
  }

  #learn() {
    this.#estimate(this.timings);
    this.pending = '';
    this.#process();
  }

  #relearn(from: number, end: number) {
    const window = this.timings.slice(from, end);
    if (!spread(this.#gaps(window))) return false;
    this.#estimate(window);
    return true;
  }

  #commit() {
    const end = this.#start + 2 * this.pending.length - 1;
    const unknown = this.pending && !Object.hasOwn(this.dialect.table, this.pending);
    if (unknown && this.#relearn(this.#start, end)) {
      this.pending = '';
      this.#done = this.#start;
      this.#process(end);
    }
    this.commit();
  }

  #process(end = this.timings.length) {
    for (; this.#done < end; this.#done++) {
      const ms = this.timings[this.#done];
      if (this.#done % 2 === 0) {
        if (!this.pending) this.#start = this.#done;
        const dash = this.#dash(ms);
        this.pending += dash ? '-' : '.';
        if (dash && ms > 1.5 * this.#dah) {
          this.#overlong = this.#done;
          this.#overlongs++;
        } else if (dash) this.#dah += (ms - this.#dah) / 4;
        else this.#dit += (ms - this.#dit) / 4;
      } else if (2 * ms < this.#gap + this.#letterGap) {
        this.#gap += (ms - this.#gap) / 4;
      } else {
        this.#commit();
        const normal = this.#done - this.#start > 1 && this.#overlong < this.#start;
        if (normal || (this.#overlongs > 1 && this.#relearn(this.#run, this.#done + 1))) {
          this.#run = this.#done + 1;
          this.#overlongs = 0;
        }
        if (3 * ms < 5 * this.#letterGap) {
          this.#letterGap += (ms - this.#letterGap) / 4;
          this.#letterGapGuessed = false;
        } else {
          this.space();
          const [letterGaps, wordGaps] = split(split(this.timings.filter((_, i) => i % 2))[1]);
          if (this.#letterGapGuessed && wordGaps.length > 1) {
            this.#letterGap = mean(letterGaps);
            this.#letterGapGuessed = false;
          }
        }
      }
    }
  }
}

export function render({ letters, pending }: Decoder, readable: boolean): string {
  const out = readable
    ? letters.map((letter) => letter.char).join('') + (pending && ` ${pending}`)
    : [...letters.map((letter) => letter.code), pending].filter(Boolean).join(' ');
  return out.replaceAll('-', DASH);
}
