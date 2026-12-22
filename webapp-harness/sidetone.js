#!/usr/bin/env node
import { connectDevice, dialectTable, launch, openApp, sleep } from './lib/app.js';
import { appSettings, MESSAGE_OPTIONS, message, parse, save, source } from './lib/cli.js';
import { openDevice, performIambic } from './lib/input.js';
import { dotLength, wordsToMorse } from './lib/morse.js';
import { analyzeSidetone, describeSidetone, instrument } from './lib/sidetone.js';

const USAGE = `usage: node sidetone.js [options]

Measures the keyer's sidetone: how late each keyer timer fired, and every tone
and gap as the page rendered it (to the audio sample) against the length the
keyer recorded for it. The harness cannot hear the speaker, so delays after
rendering only show up as jumps of the audio output clock.

  --device           use Chrome on the Android device adb sees (USB debugging on,
                     Chrome open); it reaches this machine's dev server as localhost
  --watch SECONDS    key by hand for that long instead of the harness keying
  --input NAME       keyboard or touch (default keyboard; touch with --device).
                     Desktop Chrome holds timers back for ~100ms after an
                     emulated touchstart, so desktop touch runs show that too
  --cpu N            desktop only: slow the page's CPU down N times
  --mode NAME        iambic or iambic-b                  (default iambic-b)
  --wpm N            (default 25)
  --text TEXT        (default "paris paris paris")
  --squeeze          hold both paddles across dit/dah alternations

--url, --morse, --dialect, --slop, --wobble, --out and --headful are as in type.js.
--mode, --wpm and --dialect also set the app's settings with --watch.`;

const values = parse(
  {
    ...MESSAGE_OPTIONS,
    mode: { type: 'string', default: 'iambic-b' },
    wpm: { type: 'string', default: '25' },
    text: { type: 'string', default: 'paris paris paris' },
    device: { type: 'boolean', default: false },
    watch: { type: 'string' },
    cpu: { type: 'string' },
    input: { type: 'string' },
  },
  USAGE
);

const input = values.input ?? (values.device ? 'touch' : 'keyboard');
const browser = values.device ? await connectDevice(values.url) : await launch({ headful: values.headful || !!values.watch });
const settings = { ...appSettings(values, values.mode), volume_key: 50 };
const app = await openApp(browser, {
  url: values.url,
  channel: 'training',
  touch: input === 'touch',
  settings,
  device: values.device,
  init: instrument,
});
try {
  const { page } = app;
  if (values.cpu) await page.emulateCPUThrottling(Number(values.cpu));
  const dot = dotLength(app.settings.wpm);
  let keyed = 'by hand';
  if (values.watch) {
    console.log(`key on the ${values.device ? 'device' : 'browser'} now, recording for ${values.watch}s`);
    await sleep(Number(values.watch) * 1000);
  } else {
    const msg = message(values, values.mode, await dialectTable(page, app.settings.dialect));
    await performIambic(page, await openDevice(page, input, app.settings), msg.letters, dot);
    keyed = `${source(values)}: ${wordsToMorse(msg.words)}`;
  }
  await sleep(500);
  const data = await page.evaluate(() => window.__sidetoneCollect());
  const result = analyzeSidetone(data);
  const where = values.device ? 'device' : `desktop chrome${values.cpu ? `, cpu ÷${values.cpu}` : ''}`;
  const report = [
    `sidetone — ${values.watch ? 'by hand' : input} / ${app.settings.key_mode}, ${app.settings.wpm} wpm (dot ${dot}ms), ${where}`,
    `  keyed     ${keyed}`,
    ...describeSidetone(result, data.messages),
    ...app.errors.map((error) => `  ⚠ page    ${error}`),
  ].join('\n');
  const base = await save(values.out, `sidetone-${values.device ? 'device' : 'desktop'}`, { meta: { options: values, dot }, data, result }, report);
  console.log(report);
  console.log(`  log       ${base}.json ${base}.txt`);
} finally {
  await app.close();
  if (values.device) await browser.disconnect();
  else await browser.close();
}
