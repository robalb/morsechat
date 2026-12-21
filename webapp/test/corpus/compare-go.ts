import { spawnSync } from 'node:child_process';

import { BeamDecoder } from '$lib/morse/beam';
import { dialects } from '$lib/utils/dialects';

import { jsonl } from './corpus';

type Event = ['down' | 'up' | 'tick', number];
type State = [string, string, string, number | null];

let seed = 1;
const random = (low: number, high: number) => low + Math.round(((seed = (seed * 16807) % 2147483647) / 2147483647) * (high - low));
const noise = Array.from({ length: 200 }, () =>
  Array.from({ length: 2 * random(1, 40) - 1 }, (_, i) => (i % 2 ? random(1, 3000) : random(1, 1000)))
);
const messages: number[][] = [...jsonl('synthetic.jsonl'), ...jsonl('recordings.jsonl')].map((s) => s.timings).concat(noise);

const truncate = (timings: number[]) => {
  let at = 0;
  const cut = timings.findIndex((ms, i) => (at += ms) > 60000 && i % 2 === 0);
  return cut < 0 ? timings : timings.slice(0, cut - 1);
};

const replay = (timings: number[], ticks: boolean, dialect: string) => {
  const d = new BeamDecoder(dialects[dialect]);
  const events: Event[] = [];
  const states: State[] = [];
  const apply = (event: Event) => {
    const [kind, t] = event;
    if (kind === 'tick') d.tick(t);
    else d[kind](t);
    events.push(event);
    states.push([d.letters.map((l) => l.code).join(' '), d.letters.map((l) => l.char).join(''), d.pending, d.nextDeadline()]);
  };
  let at = 0;
  apply(['down', 0]);
  timings.forEach((ms, i) => {
    at += ms;
    for (let x = d.nextDeadline(); ticks && x !== null && x <= at; x = d.nextDeadline()) apply(['tick', x]);
    apply([i % 2 ? 'down' : 'up', at]);
  });
  for (let x = d.nextDeadline(); x !== null; x = d.nextDeadline()) apply(['tick', x]);
  return { events, states, text: states.at(-1)![1].replace(/\s+/g, ' ').trim() };
};

const runs = messages.flatMap((timings, message) =>
  ['international', 'extended', 'greek'].flatMap((dialect) => [
    { message, dialect, schedule: 'sender', timings, ...replay(timings, true, dialect) },
    { message, dialect, schedule: 'receiver', timings, ...replay(truncate(timings), false, dialect) },
  ])
);

// Go reads the extended and greek letters as the latin letters they look like (ü is u, ρ is p), so for those only the codes are compared.
const shown = (dialect: string, [codes, chars, ...rest]: State) =>
  JSON.stringify(dialect !== 'international' ? [codes, ...rest] : [codes, chars, ...rest]);

const go = spawnSync('go', ['run', './cmd/morsereplay'], {
  cwd: new URL('../../../backend', import.meta.url).pathname,
  input: runs.map(({ timings, dialect, events }) => JSON.stringify({ timings, dialect, events })).join('\n'),
  encoding: 'utf8',
  maxBuffer: 1 << 30,
});
if (go.status !== 0) throw new Error(go.stderr);
const results: { states: State[]; text: string }[] = go.stdout.trim().split('\n').map((line) => JSON.parse(line));

let differ = 0;
runs.forEach((run, i) => {
  const { states, text } = results[i];
  const at = run.states.findIndex((state, k) => !states[k] || shown(run.dialect, state) !== shown(run.dialect, states[k]));
  const wrongText = run.schedule === 'receiver' && run.dialect === 'international' && text !== run.text;
  if (at < 0 && !wrongText) return;
  if (++differ > 5) return;
  console.log(`message ${run.message}, ${run.dialect}, ${run.schedule} schedule, timings ${JSON.stringify(run.timings)}`);
  if (at >= 0) console.log(`  after ${JSON.stringify(run.events[at])} (event ${at})\n  ts: ${JSON.stringify(run.states[at])}\n  go: ${JSON.stringify(states[at])}`);
  if (wrongText) console.log(`  Translate: ts "${run.text}", go "${text}"`);
});
const events = runs.reduce((sum, run) => sum + run.events.length, 0);
console.log(`${messages.length} messages, ${runs.length} replays, ${events} events: ${differ ? `${differ} replays differ` : 'Go and TypeScript match'}`);
process.exit(differ ? 1 : 0);
