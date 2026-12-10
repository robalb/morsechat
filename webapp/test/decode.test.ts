import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { BeamDecoder } from '$lib/morse/beam';
import { type Decoder, dotLength, DynamicDecoder, FixedWpmDecoder, render } from '$lib/morse/decode';
import getDialect from '$lib/utils/dialects';

import { jsonl, recordings } from './corpus/corpus';

const dialect = getDialect('international');
const feed = <T extends Decoder>(decoder: T, buffer: number[], complete = true, ticks = false) => {
  let t = 0;
  decoder.down(t);
  buffer.forEach((ms, i) => {
    t += ms;
    for (let at = decoder.nextDeadline(); ticks && at !== null && at <= t; at = decoder.nextDeadline()) {
      decoder.tick(at);
    }
    if (i % 2) decoder.down(t);
    else decoder.up(t);
  });
  if (complete) decoder.tick(Infinity);
  return decoder;
};
const decode = (buffer: number[], wpm: number, complete = true) =>
  feed(new FixedWpmDecoder(wpm, dialect), buffer, complete);
const dynamic = (buffer: number[], complete = true, ticks = false) =>
  feed(new DynamicDecoder(dialect), buffer, complete, ticks);
const beam = (buffer: number[], complete = true, ticks = false) =>
  feed(new BeamDecoder(dialect), buffer, complete, ticks);
const text = (decoder: Decoder) => render(decoder, true).replace(/\s+/g, ' ').trim();

const codes = Object.fromEntries(Object.entries(dialect.table).map(([code, char]) => [char, code]));
const key = (message: string, unit: (i: number) => number, switching = 1) => {
  const timings: number[] = [];
  message.split(' ').forEach((word) =>
    [...word].forEach((char, l) =>
      [...codes[char]].forEach((element, e, code) => {
        const gap = e ? (element === code[e - 1] ? 1 : switching) : l ? 3 : 7;
        if (timings.length) timings.push(gap * unit(timings.length));
        timings.push((element === '.' ? 1 : 3) * unit(timings.length));
      })
    )
  );
  return timings;
};

const SOS = [46, 105, 42, 88, 39, 502, 429, 115, 446, 103, 406, 540, 54, 97, 30, 110, 23];
const FOX = [
  280, 403, 49, 101, 53, 97, 44, 86, 62, 406, 59, 949, 229, 114, 237, 95, 47, 105, 370, 414, 59, 92, 65, 85,
  394, 391, 63, 73, 62, 420, 273, 90, 38, 113, 285, 79, 53, 415, 262, 102, 30, 121, 414, 803, 230, 94, 46, 100,
  46, 85, 54, 413, 62, 93, 261, 86, 46, 449, 342, 121, 309, 102, 357, 295, 55, 88, 317, 99, 345, 404, 317, 102,
  53, 792, 62, 99, 47, 111, 332, 93, 46, 488, 368, 154, 291, 105, 356, 341, 245, 112, 39, 110, 39, 98, 453,
];
const PANGRAM = 'the quick brown fox jumps over the lazy dog';
const read = (buffer: number[], wpm: number, complete = true) => render(decode(buffer, wpm, complete), true);
const morse = (buffer: number[], wpm: number) => render(decode(buffer, wpm), false);

describe('FixedWpmDecoder', () => {
  test('matches backend/internal/morse/decode_test.go', () => {
    const cases: [number[], number, string][] = [
      [[72], 12, 'e'],
      [[534], 12, 't'],
      [SOS, 17, 's o s'],
      [FOX, 16, 'the quick brown fox'],
      [[], 16, ''],
    ];
    for (const [buffer, wpm, expected] of cases) {
      assert.equal(read(buffer, wpm).replace(/\s+/g, ' '), expected);
    }
  });

  test('uses the same dot length as the backend', () => {
    assert.equal(dotLength(17), 70);
    assert.equal(dotLength(0), 1200);
  });

  test('splits presses at three dots and gaps at three and seven', () => {
    assert.equal(read([150], 20), 'e');
    assert.equal(read([60, 150, 180], 20), 'a');
    assert.equal(read([60, 180, 60], 20), 'ee');
    assert.equal(read([60, 420, 60], 20), 'e  e');
  });

  test('shows the letter being keyed as morse until it is complete', () => {
    assert.equal(read([60, 180, 180, 60, 60], 20, false), 'e –.');
    assert.equal(read([60, 180, 180, 60, 60], 20, true), 'en');
  });

  test('renders morse with letters and words spaced apart', () => {
    assert.equal(morse([60, 180, 180, 420, 60], 20), '. –   .');
  });

  test('records the timings and completes a letter three dots after the release', () => {
    const decoder = decode([60, 60, 180], 20, false);
    assert.deepEqual(decoder.timings, [60, 60, 180]);
    assert.equal(decoder.nextDeadline(), 480);
    decoder.tick(479);
    assert.equal(decoder.pending, '.-');
    decoder.tick(480);
    assert.deepEqual(decoder.letters, [{ code: '.-', char: 'a' }]);
    assert.equal(decoder.nextDeadline(), null);
  });

  test('shows an unknown code as itself', () => {
    assert.equal(read(Array(17).fill(60), 20), ' ......... ');
  });
});

describe('DynamicDecoder', () => {
  test('reads the fists in backend/internal/morse/decode_test.go without a speed', () => {
    assert.equal(text(dynamic(SOS)), 's o s');
    assert.equal(text(dynamic(FOX)), 'the quick brown fox');
  });

  test('follows a speed that changes during the message', () => {
    assert.equal(text(dynamic(key(PANGRAM, (i) => 120 * 0.995 ** i))), PANGRAM);
    assert.equal(text(dynamic(key(PANGRAM, (i) => 40 * 1.005 ** i))), PANGRAM);
  });

  test('tells dits from dahs by their length when switching paddles leaves longer gaps', () => {
    assert.equal(text(dynamic(key(PANGRAM, () => 100, 1.85))), PANGRAM);
  });

  test('reads dahs after one held far too long', () => {
    const buffer = key('hello world', () => 100);
    buffer[buffer.indexOf(300, 10)] = 1400;
    assert.equal(text(dynamic(buffer)), 'hello world');
  });

  test('reads the same at any speed', () => {
    for (const unit of [20, 50, 100, 240, 600]) {
      assert.equal(text(dynamic(key(PANGRAM, () => unit))), PANGRAM);
    }
  });

  test('shows dits and dahs for up to a second while it does not know the speed', () => {
    const decoder = dynamic([100, 100, 100, 100, 100, 100, 100], false);
    assert.equal(render(decoder, true), ' ....');
    assert.equal(decoder.nextDeadline(), 1700);
    decoder.tick(1699);
    assert.equal(render(decoder, true), ' ....');
    decoder.tick(1700);
    assert.equal(render(decoder, true), 'h');
  });

  test('spaces the letters it shows as dits and dahs', () => {
    assert.equal(render(dynamic(key('hi', () => 100), false), true), ' .... ..');
  });

  test('waits for a dah before reading the dits of a heavy fist', () => {
    const buffer = key('hi de k1abc', () => 100).map((ms, i) => (i % 2 ? ms - 45 : ms + 45));
    assert.equal(text(dynamic(buffer, true, true)), 'hi de k1abc');
  });

  test('reads a first word made only of e and t', () => {
    for (const start of ['e', 't', 'ee', 'tt', 'e e', 'eee']) {
      assert.equal(text(dynamic(key(`${start} de k1abc`, () => 100), true, true)), `${start} de k1abc`);
    }
  });

  test('changes a guess when the next element shows the speed', () => {
    const decoder = new DynamicDecoder(dialect);
    decoder.down(0);
    decoder.up(144);
    assert.equal(decoder.pending, '.');
    decoder.down(192);
    decoder.up(240);
    assert.equal(decoder.pending, '-.');
  });

  test('shows the letter being keyed once it knows the speed', () => {
    const decoder = dynamic([100, 100, 100, 300, 300, 100, 100], false);
    assert.equal(render(decoder, true), 'i –.');
  });

  test('decides the same whenever it is ticked', () => {
    const buffer = key(PANGRAM, (i) => 120 * 0.995 ** i);
    assert.deepEqual(dynamic(buffer, true, true).letters, dynamic(buffer).letters);
  });

  test('commits its guess for a lone press after a second of silence', () => {
    const decoder = dynamic([100], false);
    assert.equal(decoder.nextDeadline(), 1100);
    decoder.tick(1099);
    assert.equal(render(decoder, true), ' .');
    decoder.tick(1100);
    assert.equal(render(decoder, true), 'e');
    assert.equal(text(dynamic([300])), 't');
    assert.equal(text(dynamic([100, 700, 300])), 'e t');
  });

  test('still learns the speed after a forced guess', () => {
    assert.equal(text(dynamic([100, 1500, ...key('hello', () => 60)])), 'e hello');
  });

  test('learns the speed again when the keying gets much slower', () => {
    const buffer = [...key('cq cq de k1abc', () => 50), 7 * 150, ...key(PANGRAM, () => 150)];
    assert.match(text(dynamic(buffer)), /^cq cq de k1abc .* brown fox jumps over the lazy dog$/);
  });

  test('learns the speed again when the keying gets much faster', () => {
    const buffer = [...key('cq cq de k1abc', () => 100), 7 * 50, ...key(PANGRAM, () => 50)];
    assert.match(text(dynamic(buffer)), /^cq cq de k1abc ?the quick brown fox jumps over the lazy dog$/);
  });

  test('learns letters spaced far apart from the gaps between words', () => {
    const buffer = key(`cq cq de k1abc ${PANGRAM}`, () => 67).map((ms, i) => (i % 2 && ms > 67 ? 3.1 * ms : ms));
    assert.equal(text(dynamic(buffer, true, true)), `cq cq de k1abc ${PANGRAM}`);
  });

  test('rewrites the letters it guessed once it learns how far apart they are', () => {
    const buffer = key('cq cq de', () => 67).map((ms, i) => (i % 2 && ms > 67 ? 3.1 * ms : ms));
    assert.equal(text(dynamic(buffer.slice(0, 37), false, true)), 'c q c q –..');
    assert.equal(text(dynamic(buffer, true, true)), 'cq cq de');
  });

  test('does not take thinking pauses for the gaps between words of letters spaced far apart', () => {
    const buffer = key('i c u r ok', () => 100);
    buffer[11] = 1500;
    buffer[17] = 2000;
    assert.equal(text(dynamic(buffer, true, true)), 'i c u r ok');
  });

  test('keeps the speed when one dah among e and t is held too long', () => {
    const buffer = [...key('cq de k1abc ee', () => 100), 700, 600, 300, 300, 700, ...key('ee tt e t e', () => 100)];
    assert.equal(text(dynamic(buffer, true, true)), 'cq de k1abc ee tt ee tt e t e');
  });
});

describe('BeamDecoder', () => {
  test('reads every clean message of the corpus', () => {
    for (const sample of jsonl('synthetic.jsonl').filter((s) => s.tier === 'clean')) {
      assert.equal(text(beam(sample.timings, true, true)), sample.text);
    }
  });

  test('reads the letters of every real recording', () => {
    for (const recording of recordings) {
      assert.equal(text(beam(recording.timings, true, true)).replace(/ /g, ''), recording.text.replace(/ /g, ''));
    }
  });

  test('reads the fists in backend/internal/morse/decode_test.go without a speed', () => {
    assert.match(text(beam(SOS)), /^s ?o ?s$/);
    assert.equal(text(beam(FOX)), 'the quick brown fox');
  });

  test('follows a speed that changes during the message', () => {
    assert.equal(text(beam(key(PANGRAM, (i) => 120 * 0.995 ** i))), PANGRAM);
    assert.equal(text(beam(key(PANGRAM, (i) => 40 * 1.005 ** i))), PANGRAM);
  });

  test('tells dits from dahs by their length when switching paddles leaves longer gaps', () => {
    assert.equal(text(beam(key(PANGRAM, () => 100, 1.7))), PANGRAM);
  });

  test('reads dahs after one held far too long', () => {
    const buffer = key('hello world', () => 100);
    buffer[buffer.indexOf(300, 10)] = 1400;
    assert.equal(text(beam(buffer)), 'hello world');
  });

  test('reads the same at any speed a human keys dits at', () => {
    for (const unit of [20, 50, 100, 240]) {
      assert.equal(text(beam(key(PANGRAM, () => unit))), PANGRAM);
    }
  });

  test('shows dits and dahs for up to a second while it does not know the speed', () => {
    const decoder = beam([100, 100, 100, 100, 100, 100, 100], false);
    assert.equal(render(decoder, true), ' ....');
    assert.equal(decoder.nextDeadline(), 1700);
    decoder.tick(1699);
    assert.equal(render(decoder, true), ' ....');
    decoder.tick(1700);
    assert.equal(render(decoder, true), 'h');
  });

  test('waits for a dah before reading the dits of a heavy fist', () => {
    const buffer = key('hi de k1abc', () => 100).map((ms, i) => (i % 2 ? ms - 45 : ms + 45));
    assert.equal(text(beam(buffer, true, true)), 'hi de k1abc');
  });

  test('reads a first word made only of e and t', () => {
    for (const start of ['e', 't', 'ee', 'tt', 'et', 'te', 'e e', 'eee', 'eeee', 'ttt']) {
      assert.equal(text(beam(key(`${start} de k1abc`, () => 100), true, true)), `${start} de k1abc`);
    }
  });

  test('reads the message after a fumbled start', () => {
    for (const fumble of [[30, 30, 30, 30, 30, 30, 30], key('hi', () => 45)]) {
      assert.match(text(beam([...fumble, 800, ...key('cq de k1abc', () => 100)], true, true)), /^\S+ cq de k1abc$/);
    }
  });

  test('decides the same whenever it is ticked', () => {
    const buffer = key(PANGRAM, (i) => 120 * 0.995 ** i);
    assert.deepEqual(beam(buffer, true, true).letters, beam(buffer).letters);
  });

  test('commits its guess for a lone press after a second of silence', () => {
    const decoder = beam([100], false);
    assert.equal(decoder.nextDeadline(), 1100);
    decoder.tick(1100);
    assert.equal(render(decoder, true), 'e');
    assert.equal(text(beam([300])), 't');
  });

  test('learns the speed again when the keying gets much slower', () => {
    for (const [from, to] of [[50, 150], [40, 240]]) {
      const buffer = [...key('cq cq de k1abc', () => from), 7 * to, ...key(PANGRAM, () => to)];
      assert.equal(text(beam(buffer, true, true)), `cq cq de k1abc ${PANGRAM}`);
    }
  });

  test('recovers within a few letters when the keying gets twice as fast', () => {
    const buffer = [...key('cq cq de k1abc', () => 100), 7 * 50, ...key(PANGRAM, () => 50)];
    assert.match(text(beam(buffer, true, true)), /^cq cq de k1abc.*quick brown fox jumps over the lazy dog$/);
  });

  test('learns letters spaced far apart from the gaps between words', () => {
    const buffer = key(`cq cq de k1abc ${PANGRAM}`, () => 67).map((ms, i) => (i % 2 && ms > 67 ? 3.1 * ms : ms));
    assert.equal(text(beam(buffer, true, true)), `cq cq de k1abc ${PANGRAM}`);
  });

  test('does not take thinking pauses for the gaps between words of letters spaced far apart', () => {
    const buffer = key('i c u r ok', () => 100);
    buffer[11] = 1500;
    buffer[17] = 2000;
    assert.equal(text(beam(buffer, true, true)), 'i c u r ok');
  });

  test('keeps the speed through words of e and t', () => {
    const buffer = [...key('cq de k1abc ee', () => 100), 700, 600, 300, 300, 700, ...key('ee tt e t e', () => 100)];
    assert.equal(text(beam(buffer, true, true)), 'cq de k1abc ee tt ee tt e t e');
    assert.equal(text(beam(key('cq de k1abc e e e e e e e e', () => 100), true, true)), 'cq de k1abc e e e e e e e e');
  });
});
