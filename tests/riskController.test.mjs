import assert from 'node:assert/strict';
import test from 'node:test';
import { createRiskController } from '../src/risk/controller.ts';
import { IGNORE_PREFIX, RESULT_PREFIX, SETTINGS_KEY } from '../src/risk/storage.ts';
function fixture(t, url = 'https://githuub.com/') {
  const original = globalThis.chrome;
  t.after(() => { globalThis.chrome = original; });
  const local = new Map([[SETTINGS_KEY, { enabled: true, threatIntelligenceEnabled: false, protectedDomains: ['github.com'], exceptions: [] }]]);
  const session = new Map(); const tabs = new Map([[1, { id: 1, url, title: 'Test' }]]);
  const sent = []; const removed = [];
  const area = (map) => ({ get: async (key) => key === null ? Object.fromEntries(map) :
    Object.fromEntries([key].flat().filter((item) => map.has(item)).map((item) => [item, map.get(item)])),
    set: async (entries) => { for (const [key, value] of Object.entries(entries)) map.set(key, value); },
    remove: async (keys) => { for (const key of [keys].flat()) map.delete(key); } });
  globalThis.chrome = { storage: { local: area(local), session: area(session) }, tabs: {
    get: async (id) => { if (!tabs.has(id)) throw new Error('Closed'); return { ...tabs.get(id) }; },
    query: async () => [...tabs.values()], sendMessage: async (id, message) => { sent.push({ id, message }); },
    remove: async (id) => { removed.push(id); tabs.delete(id); },
  } };
  return { local, session, tabs, sent, removed };
}
const sender = (url) => ({ id: 'extension-id', frameId: 0, tab: { id: 1, url } });
test('repeated events emit one warning and continued URL stays ignored', async (t) => {
  const state = fixture(t);
  const risk = createRiskController();
  await Promise.all(Array.from({ length: 8 }, () => risk.scanTab(1)));
  assert.equal(state.sent.length, 1);
  assert.equal(state.session.get(RESULT_PREFIX + 1).riskLevel, 'suspicious');
  assert.equal((await risk.handle({ scope: 'risk', action: 'continue', tabId: 1, url: 'https://githuub.com/' }, sender('https://githuub.com/'))).ok, true);
  await risk.scanTab(1);
  assert.equal(state.sent.length, 1);
  assert.equal(state.session.get(IGNORE_PREFIX + 1), 'https://githuub.com/');
});
test('stale asynchronous analysis cannot warn after navigation', async (t) => {
  const state = fixture(t);
  let release; const gate = new Promise((resolve) => { release = resolve; });
  const risk = createRiskController(async (url) => { await gate; return { url, riskLevel: 'high', score: 90, findings: [], checkedAt: 1, source: 'heuristic', status: 'checked' }; });
  const scanning = risk.scanTab(1);
  await new Promise((resolve) => setImmediate(resolve));
  state.tabs.get(1).url = 'https://github.com/'; release(); await scanning;
  assert.equal(state.sent.length, 0);
  assert.equal(state.session.has(RESULT_PREFIX + 1), false);
});
test('close action verifies sender, tab and current URL', async (t) => {
  const state = fixture(t);
  const risk = createRiskController(); await risk.scanTab(1);
  const message = { scope: 'risk', action: 'closeTab', tabId: 1, url: 'https://githuub.com/' };
  assert.equal((await risk.handle(message, { ...sender(message.url), frameId: 2 })).ok, false);
  assert.equal(state.removed.length, 0);
  state.tabs.get(1).url = 'https://github.com/';
  assert.equal((await risk.handle(message, sender(message.url))).ok, false);
  assert.equal(state.removed.length, 0);
  state.tabs.get(1).url = message.url;
  assert.equal((await risk.handle(message, sender(message.url))).ok, true);
  assert.deepEqual(state.removed, [1]);
});
test('content ready resends current warning and ignores a continued URL', async (t) => {
  const state = fixture(t); const risk = createRiskController(); await risk.scanTab(1);
  const ready = { scope: 'risk', action: 'contentReady', url: 'https://githuub.com/' };
  await risk.handle(ready, sender(ready.url)); assert.equal(state.sent.length, 2);
  await risk.handle({ scope: 'risk', action: 'continue', tabId: 1, url: ready.url }, sender(ready.url));
  await risk.handle(ready, sender(ready.url)); assert.equal(state.sent.length, 2);
});
test('manual scan marks unsupported URLs unchecked and disabling stops warnings', async (t) => {
  const state = fixture(t, 'chrome://settings/');
  const risk = createRiskController();
  const scan = await risk.handle({ scope: 'risk', action: 'scanAll' }, { id: 'extension-id' });
  assert.equal(scan.ok, true);
  assert.equal(state.session.get(RESULT_PREFIX + 1).riskLevel, 'unchecked');
  state.tabs.get(1).url = 'https://githuub.com/';
  await risk.handle({ scope: 'risk', action: 'setSettings', settings: { enabled: false } }, { id: 'extension-id' });
  await risk.scanTab(1);
  assert.equal(state.sent.length, 0);
});
