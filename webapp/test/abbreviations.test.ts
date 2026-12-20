import assert from 'node:assert/strict';
import { test } from 'node:test';

import { annotate, label } from '$lib/morse/abbreviations';

const marked = (text: string, done: boolean) =>
  annotate(text, done)
    .filter((segment) => segment.abbreviation)
    .map((segment) => segment.text);

test('segments keep the text intact', () => {
  const text = 'cq  cq de  it0abc ? aa  k';
  assert.equal(
    annotate(text, true)
      .map((segment) => segment.text)
      .join(''),
    text
  );
});

test('a word is marked only once it is closed', () => {
  assert.deepEqual(marked('c', false), []);
  assert.deepEqual(marked('cq', false), []);
  assert.deepEqual(marked('cq  ', false), ['cq']);
  assert.deepEqual(marked('cq  de', false), ['cq']);
  assert.deepEqual(marked('cq  de', true), ['cq', 'de']);
});

test('end of message rules wait for the message to end', () => {
  assert.deepEqual(marked('cq de it0abc  k', false), ['cq', 'de']);
  assert.deepEqual(marked('cq de it0abc  k', true), ['cq', 'de', 'k']);
  assert.deepEqual(marked('k  cq', true), ['cq']);
  assert.deepEqual(marked('73 +', true), ['73', '+']);
  assert.deepEqual(marked('a + b c', true), []);
  assert.deepEqual(marked('73 + k', true), ['73', '+', 'k']);
  assert.deepEqual(marked('73 + sk', true), ['73', '+', 'sk']);
  assert.deepEqual(marked('hw? + (', true), ['hw?', '+', '(']);
  assert.deepEqual(marked('73 + k', false), ['73']);
  assert.deepEqual(marked('+ k k', true), ['k']);
  assert.deepEqual(marked('hello (', true), ['(']);
  assert.deepEqual(marked('pse &', true), ['pse', '&']);
  assert.deepEqual(marked('not & lick it', true), []);
  assert.deepEqual(marked('( hello', true), []);
});

test('alone rules need a message of one word', () => {
  assert.deepEqual(marked('r', true), ['r']);
  assert.deepEqual(marked('r  r', true), []);
  assert.deepEqual(marked('wx 20 c', true), ['wx']);
  assert.deepEqual(marked('?', true), ['?']);
  assert.deepEqual(marked('ur name ?', true), ['ur']);
});

test('two word abbreviations', () => {
  assert.deepEqual(marked('? aa  qth', true), ['? aa', 'qth']);
  assert.deepEqual(marked('? aa', false), []);
});

test('prosign labels and q codes', () => {
  assert.deepEqual(marked('tu 73 SK', true), ['tu', '73', 'SK']);
  assert.deepEqual(marked('........', false), []);
  assert.deepEqual(marked('........ cq', false), ['........']);
  assert.deepEqual(marked('qth? = qrs', true), ['qth?', '=', 'qrs']);
  assert.deepEqual(marked('nm qsx', true), []);
});

test('overlined prosigns render by name', () => {
  const labels = (text: string) =>
    annotate(text, true).flatMap(({ text, abbreviation }) => (abbreviation ? [label(text, abbreviation)] : []));
  assert.deepEqual(labels('cq = 73 +'), ['cq', '=', '73', 'AR']);
  assert.deepEqual(labels('hw? ('), ['hw?', 'KN']);
  assert.deepEqual(labels('tu SK SOS ........'), ['tu', 'SK', 'SOS', '........']);
  assert.deepEqual(labels('hw? BK 73 CL &'), ['hw?', 'BK', '73', 'CL', 'AS']);
  assert.deepEqual(labels('bk fb 73 cl'), ['bk', 'fb', '73', 'cl']);
});
