import { writeFileSync } from 'node:fs';

import { codes, fits, labels, phrases } from './corpus';

const LONGEST_DIT = 250;
const LONGEST_DAH = 750;
const LONGEST_LETTER_GAP = 1000;
const LONGEST_TIMING = 6000;
const PER_PHRASE = 7;
const FAMILIAR = new Set(['cq', 'de', 'k', 'r', 'tu', 'bk', 'es', 'om', '5nn', 'qrz?']);

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function sample(r: () => number, clean: boolean) {
  const between = (a: number, b: number) => a + r() * (b - a);
  const scale = (a: number, b: number) => a * (b / a) ** r();
  if (clean)
    return { mode: 'straight', dit: 1200 / between(8, 25), dah: 3, gap: 1, letter: 3, word: 7 / 3, jitter: 0.05,
      gapJitter: 0.05, bias: 0, drift: 0, steps: 0, step: 0, pressShare: 1, familiar: 1, pauses: 0, glitches: 0, quantum: 1 };
  const iambic = r() < 0.25;
  const dit = iambic ? 1200 / between(8, 30) : scale(50, 200);
  const gap = iambic ? 1 : scale(0.7, 1.5);
  return {
    mode: iambic ? 'iambic' : 'straight',
    dit,
    dah: iambic ? 3 : Math.min(scale(2.5, 7), LONGEST_DAH / dit),
    gap,
    letter: Math.min(scale(2.5, 8), LONGEST_LETTER_GAP / dit),
    word: between(1.4, 2.6),
    jitter: iambic ? 0 : between(0.05, 0.25),
    gapJitter: between(0.1, 0.35),
    bias: iambic ? 0 : between(-0.2, 0.3) * gap * dit,
    drift: between(0, 0.04),
    steps: r() < 0.5 ? between(0.1, 0.3) : 0,
    step: between(0.15, 0.5),
    pressShare: iambic ? 0 : between(0.3, 1),
    familiar: r() < 0.5 ? between(0.7, 0.9) : 1,
    pauses: between(0, 0.15),
    glitches: !iambic && r() < 0.2 ? 0.05 : 0,
    quantum: [1, 4, 8, 16][Math.floor(r() * 4)],
  };
}

function key(text: string, f: ReturnType<typeof sample>, r: () => number) {
  const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const noisy = (ms: number, sigma: number) => ms * Math.exp(sigma * normal());
  const iambic = f.mode === 'iambic';
  const timings: number[] = [];
  const push = (ms: number) => timings.push(Math.max(f.quantum, Math.round(ms / f.quantum) * f.quantum));
  let tempo = 1;
  text.split(' ').forEach((word, w) => {
    const pace = FAMILIAR.has(word) || /\d/.test(word) ? f.familiar : 1;
    if (w && r() < f.steps) tempo *= Math.exp(f.step * (2 * r() - 1));
    [...word].forEach((char, c) => {
      tempo *= Math.exp(f.drift * normal());
      const unit = f.dit * tempo * pace;
      const code = codes[char];
      [...code].forEach((el, e) => {
        if (timings.length) {
          const pause = r() < (e ? 0 : c ? f.pauses / 3 : f.pauses) ? 500 + 2000 * r() : 0;
          const glitch = el === '.' && code[e - 1] === '.' && r() < f.glitches;
          const gap = e
            ? iambic ? f.dit : noisy(f.gap * unit, f.gapJitter)
            : noisy(f.letter * unit * (c ? 1 : f.word), f.gapJitter) + pause;
          push(glitch ? 5 + 20 * r() : gap - f.bias);
        }
        const press = (el === '.' ? 1 : f.dah) * f.dit;
        push(iambic ? press : noisy(press * tempo ** f.pressShare * pace, f.jitter) + f.bias);
      });
    });
  });
  return timings;
}

const valid = (text: string, timings: number[]) =>
  fits(text, timings) &&
  labels(text).every((label, i) => timings[i] <= (label === 'dit' ? LONGEST_DIT : LONGEST_TIMING));

const lines = phrases.flatMap((text, p) =>
  Array.from({ length: PER_PHRASE }, (_, k) => {
    const r = random(1000 * p + k);
    let fist, timings;
    do {
      fist = sample(r, k === 0);
      timings = key(text, fist, r);
    } while (!valid(text, timings));
    const rounded = Object.fromEntries(Object.entries(fist).map(([name, v]) => [name, typeof v === 'number' ? +v.toFixed(3) : v]));
    return JSON.stringify({ text, split: p % 2 ? 'test' : 'dev', tier: k ? 'human' : 'clean', fist: rounded, timings });
  })
);
writeFileSync(new URL('synthetic.jsonl', import.meta.url), `${lines.join('\n')}\n`);
