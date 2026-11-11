import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const compiled = await build({
  entryPoints: [root + 'src/services/appConfigService.ts'], bundle: true, write: false, platform: 'node', format: 'cjs',
  plugins: [{ name: 'mock-http-boundary', setup(plugin) {
    plugin.onResolve({ filter: /api\/endpoints$/ }, () => ({ path: 'endpoints', namespace: 'test' }));
    plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const appConfigEndpoints = globalThis.endpoints;' }));
  } }],
});
const code = compiled.outputFiles[0].text;
const config = (userId, themeMode = 'light') => ({ userId, themeMode, layout: 'sidebar', defaultLanguage: 'vi',
  configVersion: 1, currentVersion: '1.0.0', minimumSupportedVersion: '0.0.0', forceUpdate: false, featureFlags: {}, serverTime: Date.now() });
const ok = data => ({ success: true, data: { success: true, data } });
function fixture(endpoints) {
  const map = new Map();
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key), key: index => [...map.keys()][index], get length() { return map.size; } };
  const window = new EventTarget(); window.localStorage = storage;
  const sandbox = { module: { exports: {} }, endpoints, window, localStorage: storage, Event, performance, console };
  vm.runInNewContext(code, sandbox);
  return { service: sandbox.module.exports.appConfigService, storage, window, map };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('one cache uses the server appearance and removes legacy browser-only preferences', async () => {
  const f = fixture({ get: async () => ok(config('a', 'dark')) });
  f.storage.setItem('appPreferences', JSON.stringify({ themeMode: 'light' }));
  f.service.setIdentity('a'); await f.service.load();
  assert.equal(f.service.getCached().themeMode, 'dark');
  assert.deepEqual([...f.map.keys()], ['appConfig']);
  f.service.clear(); f.service.setIdentity('a'); await f.service.load();
  assert.equal(f.service.getCached().themeMode, 'dark');
});

test('a late response for account A cannot overwrite account B', async () => {
  const resolves = [];
  const f = fixture({ get: () => new Promise(resolve => resolves.push(resolve)) });
  f.service.setIdentity('a'); const a = f.service.load();
  f.service.setIdentity('b'); const b = f.service.load();
  resolves[1](ok(config('b', 'dark'))); await b;
  resolves[0](ok(config('a'))); await a;
  assert.equal(f.service.getCached().userId, 'b');
});

test('rapid appearance changes write in order and the last selection wins', async () => {
  const calls = [], resolves = [];
  const f = fixture({ saveAppearance: value => { calls.push(value.themeMode); return new Promise(resolve => resolves.push(resolve)); } });
  f.service.setIdentity('a');
  const a = f.service.savePreferences({ themeMode: 'light', layout: 'sidebar', language: 'vi' });
  const b = f.service.savePreferences({ themeMode: 'dark', layout: 'sidebar', language: 'vi' });
  await tick(); assert.deepEqual(calls, ['light']);
  resolves[0](ok(config('a'))); await a; await tick();
  assert.deepEqual(calls, ['light', 'dark']);
  resolves[1](ok(config('a', 'dark'))); await b;
  assert.equal(f.service.getCached().themeMode, 'dark');
});

test('failed save keeps the last confirmed cache and reports a failure', async () => {
  const f = fixture({ get: async () => ok(config('a')), saveAppearance: async () => ({ success: true, data: { success: false } }) });
  f.service.setIdentity('a'); await f.service.load();
  await assert.rejects(f.service.savePreferences({ themeMode: 'dark', layout: 'top', language: 'en' }));
  assert.equal(f.service.getCached().themeMode, 'light');
});

test('logout prevents an in-flight response from restoring the cache', async () => {
  let finish;
  const f = fixture({ get: () => new Promise(resolve => { finish = resolve; }) });
  f.service.setIdentity('a'); const task = f.service.load(); f.service.clear();
  finish(ok(config('a'))); await task;
  assert.equal(f.service.getCached(), null); assert.equal(f.storage.getItem('appConfig'), null);
});

test('same-browser notification applies only the active account cache', async () => {
  const f = fixture({ get: async () => ok(config('a')) });
  f.service.setIdentity('a'); let observed;
  const stop = f.service.subscribe(value => { observed = value; }); await f.service.load();
  assert.equal(observed.userId, 'a');
  f.storage.setItem('appConfig', JSON.stringify(config('b')));
  f.window.dispatchEvent(new Event('app-config-updated')); assert.equal(observed, null); stop();
});

test('an account switch does not leave the new account behind the previous save queue', async () => {
  const resolves = [];
  const f = fixture({ saveAppearance: () => new Promise(resolve => resolves.push(resolve)) });
  f.service.setIdentity('a');
  const a = f.service.savePreferences({ themeMode: 'light', layout: 'sidebar', language: 'vi' });
  await tick();
  f.service.setIdentity('b');
  const b = f.service.savePreferences({ themeMode: 'dark', layout: 'sidebar', language: 'vi' });
  await tick(); assert.equal(resolves.length, 2);
  resolves[1](ok(config('b', 'dark'))); await b;
  resolves[0](ok(config('a'))); await a;
  assert.equal(f.service.getCached().userId, 'b');
});

test('saving defaults forces a fresh load even when an older request is still running', async () => {
  const resolves = [];
  const f = fixture({ get: () => new Promise(resolve => resolves.push(resolve)), saveAdmin: async () => ok(config('a', 'dark')) });
  f.service.setIdentity('a'); const old = f.service.load();
  const save = f.service.saveAdmin({}); await tick(); assert.equal(resolves.length, 2);
  resolves[1](ok(config('a', 'dark'))); await save;
  resolves[0](ok(config('a'))); await old;
  assert.equal(f.service.getCached().themeMode, 'dark');
});

test('an administrator saving their own pasted identity refreshes the active appearance', async () => {
  let saved;
  const f = fixture({ saveUserAppearance: async value => { saved = value; return ok(null); }, get: async () => ok(config('a', 'dark')) });
  f.service.setIdentity('a');
  await f.service.saveUserAppearance({ userId: ' a ', username: ' account ', displayName: ' User A ', email: '', appearance: { themeMode: 'dark', layout: 'sidebar', language: 'vi' } });
  assert.equal(saved.userId, 'a'); assert.equal(saved.username, 'account');
  assert.equal(f.service.getCached().themeMode, 'dark');
});

const audit = await build({ entryPoints: [root + 'src/utils/auditPayload.ts'], bundle: true, write: false, format: 'cjs', platform: 'node' });
const sandbox = { module: { exports: {} } }; vm.runInNewContext(audit.outputFiles[0].text, sandbox);
const { auditPayload } = sandbox.module.exports;
test('large audit bodies stop traversal before cloning the whole catalog', () => {
  let reads = 0;
  const rows = Array.from({ length: 100_000 }, (_, i) => ({ get maHH() { reads++; return `SKU${i}`; }, tenHH: 'Sản phẩm thử nghiệm' }));
  const result = auditPayload(rows);
  assert(reads < 2_000); assert(JSON.stringify(result.body).length < 70_000);
  assert.equal(rows.length, 100_000);
});
test('audit masks secrets in objects and serialized request bodies, and handles cycles', () => {
  const result = auditPayload('{"password":"private","nested":{"access_token":"hidden"},"name":"Giày"}');
  assert(!result.json.includes('private')); assert(!result.json.includes('hidden')); assert(result.json.includes('Giày'));
  const cycle = {}; cycle.self = cycle; assert.doesNotThrow(() => auditPayload(cycle));
});
