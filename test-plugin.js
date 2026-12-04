'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('./com.ulanzi.starcitizen.ulanziPlugin/plugin/catalog.js');

test('manifest exposes every catalog entry with its referenced assets', () => {
  const dir = path.join(__dirname, 'com.ulanzi.starcitizen.ulanziPlugin');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const ids = manifest.Actions.map(action => action.UUID.slice(manifest.UUID.length + 1));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice().sort(), Object.keys(catalog).sort());
  for (const action of manifest.Actions) {
    for (const asset of [action.Icon, action.PropertyInspectorPath, ...action.States.map(state => state.Image)]) {
      assert.ok(fs.existsSync(path.join(dir, asset)), asset);
    }
  }
});

function plugin() {
  const callbacks = {};
  const sent = [];
  const calls = [];
  const snapshot = {
    status: { telemetry: 'live' },
    functions: [{ id: 'gear', state: 'on', word: 'DOWN' }],
    ship: { instruments: [{ id: 'speed', text: '123', unit: 'm/s', level: 'none' }], quantum: null },
    vitals: [{ id: 'oxygen', text: '94', unit: '%', level: 'ok', available: true }]
  };
  const ud = {
    connect() {}, getGlobalSettings() {}, setBaseDataIcon(context) { sent.push(context); }, showAlert() {}
  };
  for (const name of ['Connected', 'Close', 'Add', 'SetActive', 'Clear', 'DidReceiveGlobalSettings', 'SendToPlugin', 'KeyDown', 'DialDown', 'DialRotate']) {
    ud['on' + name] = fn => { callbacks[name] = fn; };
  }
  const canvas = {
    getContext() { return new Proxy({}, { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) }); },
    toDataURL() { return 'data:image/png;base64,abc'; }
  };
  const context = vm.createContext({
    window: { SC_ACTIONS: catalog }, document: { createElement: () => canvas }, Utils: {}, $UD: ud,
    setInterval() {}, clearTimeout() {}, setTimeout() {}, AbortSignal, console,
    fetch: async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, json: async () => url.endsWith('/state') ? snapshot : { ok: true } };
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'com.ulanzi.starcitizen.ulanziPlugin/plugin/app.js'), 'utf8'), context);
  return { context, callbacks, calls, sent, snapshot };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('renders ship and character values, handles missing data and active keys', async () => {
  const p = plugin();
  p.callbacks.Connected();
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789' } });
  await settle();
  assert.equal(vm.runInContext("status('instrumentspeed').text", p.context), '123 M/S');
  assert.equal(vm.runInContext("status('vitaloxygen').text", p.context), '94 %');
  p.snapshot.vitals[0].available = false;
  assert.equal(vm.runInContext("status('vitaloxygen').text", p.context), 'UNKNOWN');
  const context = 'com.ulanzi.starcitizen.mfd.gear___0___test';
  p.callbacks.Add({ context });
  p.callbacks.SetActive({ context, active: false });
  const count = p.sent.length;
  p.callbacks.DialRotate({ context });
  await settle();
  assert.equal(p.sent.length, count);
  assert.equal(p.calls.filter(call => call.opts.method === 'POST').length, 0);
  p.callbacks.SetActive({ context, active: true });
  assert.ok(p.sent.length > count);
});

test('defaults to hotkeys, preserves API mode and does not trigger display tiles', async () => {
  const p = plugin();
  p.callbacks.Connected();
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789' } });
  await settle();
  const gear = 'com.ulanzi.starcitizen.mfd.gear___0___test';
  const speed = 'com.ulanzi.starcitizen.mfd.instrumentspeed___1___test';
  p.callbacks.Add({ context: gear });
  p.callbacks.Add({ context: speed });
  p.callbacks.KeyDown({ context: speed });
  p.callbacks.KeyDown({ context: gear });
  await settle();
  let posts = p.calls.filter(call => call.opts.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].opts.headers['X-Control-Mode'], 'hotkey');
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789', controlMode: 'api' } });
  await settle();
  p.callbacks.KeyDown({ context: gear });
  await settle();
  posts = p.calls.filter(call => call.opts.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(posts[1].opts.headers['X-Control-Mode'], 'api');
});
