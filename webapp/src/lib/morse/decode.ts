import type { Dialect } from '$lib/utils/dialects';

import { annotate, type Segment } from './abbreviations';
import { compose } from './hangul';

const DASH = '–';

const PROSIGNS: Record<string, string> = {
  '...-.-': 'SK',
  '........': '........',
  '...---...': 'SOS',
  '-...-.-': 'BK',
  '-.-..-..': 'CL',
};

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
    this.dialect = { ...dialect, table: { ...PROSIGNS, ...dialect.table } };
  }

  abstract down(t: number): void;
  abstract up(t: number): void;
  abstract tick(t: number): void;
  abstract nextDeadline(): number | null;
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
      if (gap >= 7 * this.#dot) this.letters.push({ code: ' ', char: '  ' });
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
    if (deadline === null || t < deadline) return;
    const { table } = this.dialect;
    const char = Object.hasOwn(table, this.pending) ? table[this.pending] : ` ${this.pending} `;
    this.letters.push({ code: this.pending, char });
    this.pending = '';
  }

  nextDeadline(): number | null {
    return this.#pressed || !this.pending ? null : this.#last + 3 * this.#dot;
  }
}

export function render({ letters, pending }: Decoder, readable: boolean, done = false): string {
  const out = readable
    ? compose(letters.map((letter) => letter.char).join(''), done) + (pending && ` ${pending}`)
    : [...letters.map((letter) => letter.code), pending].filter(Boolean).join(' ');
  return out.replaceAll('-', DASH);
}

export function highlight({ letters, pending }: Decoder, done: boolean): Segment[] {
  const segments = annotate(compose(letters.map((letter) => letter.char).join(''), done && !pending), done && !pending);
  if (pending) segments.push({ text: ` ${pending}` });
  return segments.map((segment) => ({ ...segment, text: segment.text.replaceAll('-', DASH) }));
}
