#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';

const { values } = parseArgs({
  options: {
    channel: { type: 'string', default: 'ch1' },
    tag: { type: 'string', default: '' },
    out: { type: 'string', default: new URL('../webapp/test/corpus/recordings.jsonl', import.meta.url).pathname },
    backend: { type: 'string', default: 'http://localhost:8080' },
  },
});

const session = await fetch(`${values.backend}/api/v1/sess_init`, { method: 'POST' });
const cookie = session.headers.getSetCookie().map((header) => header.split(';')[0]).join('; ');
const ws = new WebSocket(`${values.backend.replace('http', 'ws')}/ws/init`, { headers: { Cookie: cookie } });
let me = null;

ws.on('open', () => ws.send(JSON.stringify({ type: 'join', body: { name: `presence-${values.channel}` } })));
ws.on('close', () => {
  console.log('disconnected');
  process.exit(1);
});
ws.on('message', (raw) => {
  const message = JSON.parse(raw);
  if (message.type === 'join' && !me) {
    me = message.newuser.callsign;
    console.log(`listening on ${values.channel} as ${me}, saving to ${values.out}`);
  }
  if (message.type !== 'message') return;
  const { callsign, dialect, wpm, message: timings } = message;
  appendFileSync(values.out, `${JSON.stringify({ at: new Date().toISOString(), tag: values.tag, callsign, dialect, wpm, timings })}\n`);
  console.log(`${new Date().toLocaleTimeString()} ${callsign}: ${timings.length} timings`);
});
