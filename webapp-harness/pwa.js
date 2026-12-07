#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer';

import { PREVIEW, sleep } from './lib/app.js';

const HARNESS = import.meta.dirname;
const ROOT = resolve(HARNESS, '..');
const WEBAPP = resolve(ROOT, 'webapp');
const WORK = resolve(HARNESS, '.run/pwa');
const SHOTS = resolve(HARNESS, 'runs', `pwa-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const BACKEND_PORT = 8095;
const WEB_PORT = 4173;
const URL = `http://localhost:${WEB_PORT}/`;
const SECRET = Buffer.alloc(32, 7).toString('base64');

const KILL_SW = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
  );
});
`;

const failures = [];
function check(name, ok, detail = '') {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
}

function listening(port) {
  return new Promise((done) => {
    const socket = connect(port, '127.0.0.1');
    socket.on('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.on('error', () => done(false));
  });
}

async function waitPort(port, up) {
  for (let i = 0; i < 600; i++) {
    if ((await listening(port)) === up) return;
    await sleep(100);
  }
  throw new Error(`:${port} did not go ${up ? 'up' : 'down'}`);
}

function start(name, cmd, args, options) {
  const log = openSync(`${WORK}/${name}.log`, 'a');
  return spawn(cmd, args, { detached: true, stdio: ['ignore', log, log], ...options });
}

let backend;
let web;

async function up(version, dist) {
  backend = start('backend', `${WORK}/morsechat-${version}`, [], {
    env: {
      ...process.env,
      PORT: String(BACKEND_PORT),
      SQLITE_PATH: `${WORK}/db.sqlite`,
      SECRET,
      METRICS_ENABLED: 'false',
    },
  });
  web = start('web', 'npx', ['vite', 'preview', '--config', `${WORK}/vite.config.js`, '--outDir', `${WORK}/${dist}`], {
    cwd: WEBAPP,
  });
  await waitPort(BACKEND_PORT, true);
  await waitPort(WEB_PORT, true);
}

async function down() {
  process.kill(-backend.pid, 'SIGTERM');
  process.kill(-web.pid, 'SIGTERM');
  await waitPort(BACKEND_PORT, false);
  await waitPort(WEB_PORT, false);
}

function build(version) {
  execFileSync(
    'go',
    ['build', '-o', `${WORK}/morsechat-${version}`, '-ldflags', `-X github.com/robalb/morsechat/internal/config.Version=${version}`, './cmd/morsechat'],
    { cwd: resolve(ROOT, 'backend'), stdio: 'ignore' }
  );
  execFileSync('npx', ['vite', 'build', '--outDir', `${WORK}/${version}`, '--emptyOutDir'], {
    cwd: WEBAPP,
    env: { ...process.env, VITE_BUILD_ID: version },
    stdio: 'ignore',
  });
}

const precached = (dist) =>
  JSON.parse(readFileSync(`${WORK}/${dist}/sw.js`, 'utf8').match(/const FILES = (.*);/)[1]).length;

for (const port of [BACKEND_PORT, WEB_PORT]) {
  if (await listening(port)) throw new Error(`:${port} is taken, the test needs it`);
}
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

console.log('building v1 and v2 of the backend and the webapp...');
build('v1');
build('v2');
cpSync(`${WORK}/v2`, `${WORK}/kill`, { recursive: true });
writeFileSync(`${WORK}/kill/sw.js`, KILL_SW);
writeFileSync(
  `${WORK}/vite.config.js`,
  `import config from '${WEBAPP}/vite.config.js';
export default {
  ...config,
  preview: {
    port: ${WEB_PORT},
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:${BACKEND_PORT}',
      '/ws': { target: 'ws://localhost:${BACKEND_PORT}', ws: true },
    },
  },
};
`
);

const browser = await puppeteer.launch({
  headless: !process.argv.includes('--headful'),
  userDataDir: `${WORK}/profile`,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const [page] = await browser.pages();
await page.setViewport({ width: 1500, height: 950 });
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));

const sw = () =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    return {
      controlled: !!navigator.serviceWorker.controller,
      caches: keys,
      entries: await Promise.all(keys.map(async (key) => (await (await caches.open(key)).keys()).length)),
      registered: !!registration,
      waiting: !!registration?.waiting,
    };
  });
const waitPill = (text, timeout = 30000) =>
  page.waitForFunction((t) => document.querySelector('.status')?.textContent.trim() === t, { timeout }, text);
const hasText = (text) => page.evaluate((t) => document.body.innerText.includes(t), text);
const waitText = (text, timeout = 30000) =>
  page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
const scriptSrc = () => page.$eval('script[type=module]', (s) => s.getAttribute('src'));
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const PROMPT = 'A new version of Morsechat is ready';

try {
  await up('v1', 'v1');
  await page.goto(`${URL}?channel=ch1`);
  await waitPill('connected');
  await page.evaluate(() => navigator.serviceWorker.ready);
  let state = await sw();
  check(
    'first visit: worker active, v1 cache holds every file',
    state.caches.join() === 'v1' && state.entries[0] === precached('v1'),
    JSON.stringify(state)
  );
  check('first visit: no update prompt', !(await hasText(PROMPT)));
  const cdp = await page.createCDPSession();
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  check('installable as an app', installabilityErrors.length === 0, JSON.stringify(installabilityErrors));

  await down();
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'load' });
  await waitPill('offline');
  await waitText('You are offline');
  check('offline: reload is served by the service worker', (await sw()).controlled);
  console.log(`      navigator.onLine after the offline reload: ${await page.evaluate(() => navigator.onLine)}`);
  await shot('1-offline-ch1');

  await page.locator('::-p-text(go to training)').click();
  await page.waitForFunction(() => !document.body.innerText.includes('You are offline'));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('c');
  await sleep(400);
  await page.keyboard.up('c');
  await page
    .waitForFunction((sel) => document.querySelector(sel)?.textContent.trim().length > 0, { timeout: 5000 }, PREVIEW)
    .catch(() => {});
  const keyed = await page.$eval(PREVIEW, (el) => el.textContent.trim());
  check('offline: keying on training shows in the preview', keyed.length > 0, `preview "${keyed}"`);
  await shot('2-offline-training');

  await up('v1', 'v1');
  await page.setOfflineMode(false);
  await page.setOfflineMode(true);
  await page.setOfflineMode(false);
  await waitPill('connected');
  check('back online: connects without a reload', true);

  const v1Script = await scriptSrc();
  await page.evaluate(() => (window.__sameDocument = true));
  await down();
  await up('v2', 'v2');
  await waitText(PROMPT, 60000);
  state = await sw();
  check('deploy v2: update prompt shown', true);
  check('deploy v2: page not reloaded by itself', await page.evaluate(() => window.__sameDocument === true));
  check('deploy v2: new worker waiting, old cache kept', state.waiting && state.caches.includes('v1') && state.caches.includes('v2'), JSON.stringify(state));
  await sleep(500);
  await shot('3-update-prompt');

  await Promise.all([page.waitForNavigation(), page.click('.update button')]);
  await waitPill('connected');
  state = await sw();
  check('after reload: new assets', (await scriptSrc()) !== v1Script);
  check('after reload: only the v2 cache is left', state.caches.join() === 'v2' && state.controlled && !state.waiting, JSON.stringify(state));
  await sleep(3000);
  check('after reload: no prompt, versions match', !(await hasText(PROMPT)));

  await down();
  await up('v2', 'kill');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(
    async () => (await caches.keys()).length === 0 && !(await navigator.serviceWorker.getRegistration()),
    { timeout: 30000 }
  );
  await page.reload({ waitUntil: 'load' });
  check('kill switch: caches deleted, page no longer controlled', !(await sw()).controlled);
  await page.setOfflineMode(true);
  const offlineLoad = await page.reload({ waitUntil: 'load' }).then(
    () => page.evaluate(() => (document.getElementById('root') ? 'the app loaded' : location.href)),
    (error) => error.message
  );
  await shot('4-kill-switch-offline');
  check('kill switch: page no longer loads offline', offlineLoad !== 'the app loaded', offlineLoad);
  await page.setOfflineMode(false);

  check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL  ${error}`);
  await shot('failure').catch(() => {});
} finally {
  await browser.close();
  await down().catch(() => {});
}

console.log(`\nscreenshots: ${SHOTS}\nlogs: ${WORK}/backend.log, ${WORK}/web.log`);
console.log(failures.length ? `${failures.length} failed` : 'all passed');
process.exit(failures.length ? 1 : 0);
