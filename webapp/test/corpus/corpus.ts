import { readFileSync } from 'node:fs';

import getDialect from '$lib/utils/dialects';

export const dialect = getDialect('international');
export const codes: Record<string, string> = Object.fromEntries(
  Object.entries(dialect.table).map(([code, char]) => [char, code])
);

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8').trim().split('\n');

export const phrases = read('phrases.txt');
export const jsonl = (file: string) => read(file).map((line) => JSON.parse(line));

export const labels = (text: string) =>
  text.split(' ').flatMap((word, w) =>
    [...word].flatMap((char, c) =>
      [...codes[char]].flatMap((el, e) => [
        ...(w || c || e ? [e ? 'gap' : c ? 'letter' : 'word'] : []),
        el === '.' ? 'dit' : 'dah',
      ])
    )
  );

export const fits = (text: string, timings: number[]) => {
  const expected = labels(text);
  if (expected.length !== timings.length) return false;
  const of = (...names: string[]) => timings.filter((_, i) => names.includes(expected[i]));
  const below = (a: number[], b: number[]) => !a.length || !b.length || Math.max(...a) < Math.min(...b);
  return below(of('dit'), of('dah')) && below(of('gap'), of('letter', 'word'));
};

const pairs = phrases.slice(1).map((p, i) => `${phrases[i]} ${p}`);
export const recordings = jsonl('recordings.jsonl').flatMap((r) => {
  const text = [...phrases, ...pairs].find((t) => fits(t, r.timings));
  return text ? [{ ...r, text }] : [];
});
