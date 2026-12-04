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
  const drawing = [];
  const snapshot = {
    status: { telemetry: 'live' },
    functions: [{ id: 'gear', state: 'on', word: 'DOWN' }],
    ship: { instruments: [{ id: 'speed', text: '123', unit: 'm/s', level: 'none' }], annunciators: [{ id: 'misl', state: 'minor' }], quantum: null },
    vitals: [{ id: 'oxygen', text: '94', unit: '%', percent: 94, level: 'ok', available: true }]
  };
  const ud = {
    connect() {}, getGlobalSettings() {}, setBaseDataIcon(context) { sent.push(context); }, showAlert() {}
  };
  for (const name of ['Connected', 'Close', 'Add', 'SetActive', 'Clear', 'DidReceiveGlobalSettings', 'SendToPlugin', 'KeyDown', 'DialDown', 'DialRotate']) {
    ud['on' + name] = fn => { callbacks[name] = fn; };
  }
  const ctx = {
    fillText(text, x, y, maxWidth) { drawing.push({ text, x, y, maxWidth, font: this.font, color: this.fillStyle }); },
    fillRect(x, y, width, height) { drawing.push({ x, y, width, height, color: this.fillStyle }); },
    strokeRect(x, y, width, height) { drawing.push({ x, y, width, height, stroke: this.strokeStyle }); }
  };
  const canvas = {
    getContext() { return new Proxy(ctx, { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) }); },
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
  return { context, callbacks, calls, sent, snapshot, drawing };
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

test('telemetry tiles render large readings and a bounded percentage bar', async () => {
  const p = plugin();
  p.callbacks.Connected();
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789' } });
  await settle();
  vm.runInContext("icon('vitaloxygen', status('vitaloxygen'))", p.context);
  const value = p.drawing.find(op => op.text === '94%');
  assert.equal(value.font, 'bold 51px sans-serif');
  assert.equal(value.maxWidth, 120);
  assert.ok(p.drawing.some(op => op.color === '#C084FC' && Math.abs(op.width - 112.8) < 0.001));
  p.snapshot.vitals[0].percent = 150;
  assert.equal(vm.runInContext("status('vitaloxygen').percent", p.context), 100);
  p.snapshot.vitals[0].percent = 0;
  p.drawing.length = 0;
  vm.runInContext("icon('vitaloxygen', status('vitaloxygen'))", p.context);
  assert.ok(p.drawing.some(op => op.color === '#C084FC' && op.width === 0 && op.height === 7));
  p.drawing.length = 0;
  vm.runInContext("icon('instrumentspeed', status('instrumentspeed'))", p.context);
  assert.ok(p.drawing.some(op => op.text === '123' && op.font === 'bold 51px sans-serif'));
  assert.ok(p.drawing.some(op => op.text === 'M/S'));
  p.snapshot.vitals[0].available = false;
  p.drawing.length = 0;
  vm.runInContext("icon('vitaloxygen', status('vitaloxygen'))", p.context);
  assert.ok(p.drawing.some(op => op.text === 'UNKNOWN'));
  assert.equal(p.drawing.some(op => op.height === 7), false);
});

test('uses group colors while distinguishing control and warning states', async () => {
  const p = plugin();
  p.callbacks.Connected();
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789' } });
  await settle();
  const render = name => {
    p.drawing.length = 0;
    vm.runInContext(`icon('${name}', status('${name}'))`, p.context);
    return p.drawing.slice();
  };
  for (const [name, color] of [
    ['gear', '#38BDF8'], ['shields', '#60A5FA'], ['instrumenthydrogen', '#F59E0B'],
    ['vitaloxygen', '#C084FC'], ['mobiglas', '#F3F4F6']
  ]) assert.ok(render(name).some(op => op.stroke === color), name);
  assert.ok(render('gear').some(op => op.text === 'DOWN' && op.color === '#22C55E'));
  p.snapshot.functions[0] = { id: 'gear', state: 'off', word: 'UP' };
  assert.ok(render('gear').some(op => op.text === 'UP' && op.color === '#EF4444'));
  p.snapshot.functions[0].state = 'unknown';
  assert.ok(render('gear').some(op => op.text === 'UNKNOWN' && op.color === '#F3F4F6'));
  assert.ok(render('warningmisl').some(op => op.text === 'MINOR' && op.color === '#F59E0B'));
  p.snapshot.ship.annunciators[0].state = 'major';
  assert.ok(render('warningmisl').some(op => op.text === 'MAJOR' && op.color === '#EF4444'));
  p.snapshot.vitals[0].level = 'bad';
  assert.ok(render('vitaloxygen').some(op => op.height === 7 && op.color === '#EF4444'));
  p.snapshot.ship.instruments[0].level = 'warn';
  assert.ok(render('instrumentspeed').some(op => op.text === '123' && op.color === '#F59E0B'));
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

test('power allocation buttons send their distinct hotkey actions without fabricating pip counts', async () => {
  const p = plugin();
  p.callbacks.Connected();
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789' } });
  await settle();
  vm.runInContext('snapshot = null', p.context);
  for (const name of ['powerenginesup', 'powerenginesdown', 'powershieldsup', 'powershieldsdown', 'powerweaponsup', 'powerweaponsdown']) {
    const context = `com.ulanzi.starcitizen.mfd.${name}___0___test`;
    p.callbacks.Add({ context });
    assert.equal(vm.runInContext(`status('${name}').text`, p.context), 'HOTKEY');
    p.callbacks.KeyDown({ context });
  }
  await settle();
  const posts = p.calls.filter(call => call.opts.method === 'POST');
  assert.deepEqual(posts.map(call => call.url.slice(call.url.lastIndexOf('/') + 1)), [
    'powerenginesup', 'powerenginesdown', 'powershieldsup', 'powershieldsdown', 'powerweaponsup', 'powerweaponsdown'
  ]);
  assert.ok(posts.every(call => call.opts.headers['X-Control-Mode'] === 'hotkey'));
  p.callbacks.DidReceiveGlobalSettings({ settings: { bridgeKey: 'test-bridge-key-123456789', controlMode: 'api' } });
  await settle();
  assert.equal(vm.runInContext("status('powerenginesup').text", p.context), 'LIVE ONLY');
});

test('power allocation hotkeys use the game default function keys and left Alt for decrease', () => {
  const script = fs.readFileSync(path.join(__dirname, 'send-hotkey.ps1'), 'utf8');
  for (const [action, scan, modifier] of [
    ['powerweaponsup', '0x3f', '0'], ['powerweaponsdown', '0x3f', '0x38'],
    ['powerenginesup', '0x40', '0'], ['powerenginesdown', '0x40', '0x38'],
    ['powershieldsup', '0x41', '0'], ['powershieldsdown', '0x41', '0x38']
  ]) {
    assert.ok(script.includes(`'${action}'`), `${action} must be allowed`);
    assert.ok(script.includes(`${action} = @(${scan}, ${modifier}, $false, 70)`), `${action} mapping`);
  }
});
