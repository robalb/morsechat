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
  #dialect: Dialect;

  constructor(dialect: Dialect) {
    this.#dialect = dialect;
  }

  abstract down(t: number): void;
  abstract up(t: number): void;
  abstract tick(t: number): void;
  abstract nextDeadline(): number | null;

  protected commit() {
    if (!this.pending) return;
    const { table } = this.#dialect;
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

export class DynamicDecoder extends Decoder {
  #sure = false;
  #dit = 0;
  #dah = 0;
  #gap = 0;
  #letterGap = 0;
  #done = 0;
  #last = 0;
  #pressed = false;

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
      this.#learn();
    }
    this.commit();
  }

  nextDeadline(): number | null {
    if (this.#pressed || !this.pending) return null;
    if (this.#sure) return this.#last + (this.#gap + this.#letterGap) / 2;
    return this.#last + Math.min(FORCE_AFTER, 2 * Math.min(...this.#gaps()));
  }

  #gaps() {
    return this.timings.filter((ms, i) => i % 2 && ms < FORCE_AFTER);
  }

  #push(ms: number) {
    this.timings.push(ms);
    if (this.#sure) {
      this.#process();
      return;
    }
    const gaps = this.#gaps();
    if (Math.max(...gaps) > 2 * Math.min(...gaps)) {
      this.#sure = true;
      this.#learn();
      return;
    }
    this.#estimate();
    this.pending = this.timings
      .filter((_, i) => i >= this.#done && i % 2 === 0)
      .map((press) => (this.#dash(press) ? '-' : '.'))
      .join('');
  }

  #dash(ms: number) {
    return 2 * ms >= this.#dit + Math.min(this.#dah, 4 * this.#dit);
  }

  #estimate() {
    const [gaps, letterGaps] = split(this.#gaps());
    const [dits, dahs] = split(this.timings.filter((_, i) => i % 2 === 0));
    this.#gap = gaps.length ? mean(gaps) : GUESSED_DOT;
    if (!this.#sure && dahs.length && !letterGaps.length) this.#gap = mean(dahs) / 3;
    this.#letterGap = letterGaps.length ? mean(letterGaps) : 3 * this.#gap;
    this.#dit = dahs.length ? mean(dits) : this.#gap;
    this.#dah = dahs.length ? mean(dahs) : 3 * this.#gap;
  }

  #learn() {
    this.#estimate();
    this.pending = '';
    this.#process();
  }

  #process() {
    for (; this.#done < this.timings.length; this.#done++) {
      const ms = this.timings[this.#done];
      if (this.#done % 2 === 0) {
        const dash = this.#dash(ms);
        this.pending += dash ? '-' : '.';
        if (dash) this.#dah += (ms - this.#dah) / 4;
        else this.#dit += (ms - this.#dit) / 4;
      } else if (2 * ms < this.#gap + this.#letterGap) {
        this.#gap += (ms - this.#gap) / 4;
      } else {
        this.commit();
        if (3 * ms >= 5 * this.#letterGap) this.space();
        else this.#letterGap += (ms - this.#letterGap) / 4;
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
