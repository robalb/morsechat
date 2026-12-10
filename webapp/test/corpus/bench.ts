import { BeamDecoder } from '$lib/morse/beam';
import { type Decoder, DynamicDecoder, render } from '$lib/morse/decode';

import { dialect, jsonl, labels, recordings } from './corpus';

const DECODERS: Record<string, new (d: typeof dialect) => Decoder> = { dynamic: DynamicDecoder, beam: BeamDecoder };
const names = (process.env.DECODERS ?? 'dynamic,beam').split(',');
const split = process.env.SPLIT ?? 'dev';
const show = process.env.SHOW;

const BUCKETS: [string, (f: Record<string, number | string>) => string][] = [
  ['mode', (f) => `${f.mode}`],
  ['dah', (f) => (f.dah < 4 ? '<4' : '≥4')],
  ['letter gap', (f) => (f.letter < 4.5 ? '<4.5' : '≥4.5')],
  ['gap jitter', (f) => (f.gapJitter < 0.2 ? '<0.2' : '≥0.2')],
  ['tempo steps', (f) => (f.steps ? 'yes' : 'no')],
  ['glitches', (f) => (f.glitches ? 'yes' : 'no')],
];

function decode(D: new (d: typeof dialect) => Decoder, text: string, timings: number[]) {
  const d = new D(dialect);
  const expected = labels(text);
  const ends: number[] = [];
  let at = 0;
  timings.forEach((ms, i) => {
    at += ms;
    if (i % 2 === 0 && expected[i + 1] !== 'gap') ends.push(at);
  });
  at = 0;
  let shown = '';
  let rewrites = 0;
  let respaced = 0;
  const lags: number[] = [];
  const step = (t: number, act: () => void) => {
    act();
    const now = d.letters.map((letter) => letter.char).join('');
    if (!now.replace(/ /g, '').startsWith(shown.replace(/ /g, ''))) rewrites++;
    else if (!now.startsWith(shown)) respaced++;
    shown = now;
    const count = d.letters.filter((letter) => letter.code !== ' ').length;
    while (lags.length < Math.min(count, ends.length)) lags.push(t - ends[lags.length]);
  };
  const until = (t: number) => {
    for (let x = d.nextDeadline(), n = 0; x !== null && x <= t && n < 100; x = d.nextDeadline(), n++) {
      const deadline = x;
      step(deadline, () => d.tick(deadline));
    }
  };
  step(0, () => d.down(0));
  timings.forEach((ms, i) => {
    at += ms;
    until(at);
    step(at, () => (i % 2 ? d.down(at) : d.up(at)));
  });
  until(Infinity);
  return { text: render(d, true).replace(/\s+/g, ' ').trim(), rewrites, respaced, lags };
}

const distance = (a: string, b: string) => {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};

const samples = [
  ...jsonl('synthetic.jsonl').filter((s) => s.split === split),
  ...recordings.map(({ text, timings }) => ({ text, tier: 'recorded', timings })),
];

const results = samples.map((s) => ({
  ...s,
  out: Object.fromEntries(names.map((name) => [name, decode(DECODERS[name], s.text, s.timings)])),
}));

const score = (group: typeof results) =>
  names
    .map((name) => {
      const letters = (text: string) => text.replace(/ /g, '');
      const ok = group.filter((s) => letters(s.out[name].text) === letters(s.text)).length;
      const exact = group.filter((s) => s.out[name].text === s.text).length;
      const errors = group.reduce((sum, s) => sum + distance(letters(s.out[name].text), letters(s.text)), 0);
      const chars = group.reduce((sum, s) => sum + letters(s.text).length, 0);
      const rewrites = group.reduce((sum, s) => sum + s.out[name].rewrites, 0);
      const respaced = group.reduce((sum, s) => sum + s.out[name].respaced, 0);
      const lags = group.flatMap((s) => s.out[name].lags).sort((a, b) => a - b);
      const lag = `lag ${Math.round(lags.reduce((sum, ms) => sum + ms, 0) / lags.length)}ms p90 ${lags[Math.floor(0.9 * lags.length)]}ms`;
      const pct = (n: number) => `${Math.round((100 * n) / group.length)}%`.padStart(4);
      return `${name.padEnd(8)} letters ${pct(ok)} exact ${pct(exact)} cer ${((100 * errors) / chars).toFixed(1).padStart(4)}% rewrites ${rewrites} respaced ${respaced} ${lag}`;
    })
    .join('  |  ');

const row = (label: string, group: typeof results) => console.log(`${label.padEnd(22)} ${String(group.length).padStart(4)}  ${score(group)}`);

console.log(`split ${split}`);
for (const tier of ['clean', 'human', 'recorded']) row(tier, results.filter((s) => s.tier === tier));
for (const [bucket, of] of BUCKETS) {
  const human = results.filter((s) => s.tier === 'human');
  for (const value of [...new Set(human.map((s) => of(s.fist)))].sort()) row(`  ${bucket} ${value}`, human.filter((s) => of(s.fist) === value));
}
if (show)
  for (const s of results)
    if (s.out[show].text.replace(/ /g, '') !== s.text.replace(/ /g, ''))
      console.log(`${s.tier.padEnd(8)} ${s.text.padEnd(24)} → ${s.out[show].text}   ${JSON.stringify(s.fist ?? {})}`);
