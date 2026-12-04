'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

function start(file, env) {
  const child = spawn(process.execPath, [path.join(__dirname, file)], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Startup timeout: ${output}`)), 5000);
    child.once('error', reject);
    child.once('exit', code => { clearTimeout(timer); if (code !== null) reject(new Error(`Process exited: ${output}`)); });
    child.stdout.on('data', () => {
      if (output.includes('listening on')) { clearTimeout(timer); resolve(); }
    });
  });
  return { child, ready };
}

test('bridge authenticates and forwards only supported operations', async t => {
  const mockPort = await freePort();
  const bridgePort = await freePort();
  const token = 'mock-telemetry-token';
  const key = 'mock-bridge-key-123456789';
  const mock = start('mock-telemetry.js', { SC_TELEMETRY_TOKEN: token, SC_MOCK_PORT: String(mockPort) });
  const bridge = start('telemetry-bridge.js', { SC_TELEMETRY_TOKEN: token, SC_BRIDGE_KEY: key, SC_BRIDGE_PORT: String(bridgePort), SC_TELEMETRY_URL: `http://127.0.0.1:${mockPort}` });
  t.after(() => { mock.child.kill(); bridge.child.kill(); });
  await Promise.all([mock.ready, bridge.ready]);
  const base = `http://127.0.0.1:${bridgePort}`;
  const headers = { 'X-Bridge-Key': key };
  const apiHeaders = { ...headers, 'X-Control-Mode': 'api' };
  assert.equal((await fetch(base + '/state')).status, 401);
  assert.equal((await fetch(base + '/press/notallowed', { method: 'POST', headers })).status, 404);
  const read = async () => (await fetch(base + '/state', { headers })).json();
  const initial = await read();
  assert.equal(initial.functions.find(x => x.id === 'gear').state, 'on');
  assert.equal(initial.functions.length, 18);
  assert.equal(initial.ship.instruments.length, 15);
  assert.equal(initial.vitals.length, 13);
  assert.equal(initial.ship.annunciators.length, 10);
  assert.equal((await fetch(base + '/press/instrumentspeed', { method: 'POST', headers })).status, 405);
  assert.equal((await fetch(base + '/press/quantum', { method: 'POST', headers })).status, 409);
  assert.equal((await fetch(base + '/press/gear', { method: 'POST', headers: { ...headers, 'X-Control-Mode': 'invalid' } })).status, 400);
  for (const name of ['powerenginesup', 'powerenginesdown', 'powershieldsup', 'powershieldsdown', 'powerweaponsup', 'powerweaponsdown']) {
    const result = await fetch(base + '/press/' + name, { method: 'POST', headers: apiHeaders });
    assert.equal(result.status, 409);
    assert.match((await result.json()).error, /only in LIVE hotkey mode/);
    if (process.platform !== 'win32') {
      assert.equal((await fetch(base + '/press/' + name, { method: 'POST', headers })).status, 501);
    }
  }
  if (process.platform !== 'win32') {
    assert.equal((await fetch(base + '/press/gear', { method: 'POST', headers })).status, 501);
  }
  assert.equal((await fetch(base + '/press/gear', { method: 'POST', headers: apiHeaders })).status, 200);
  assert.equal((await read()).functions.find(x => x.id === 'gear').state, 'off');
  assert.equal((await fetch(base + '/press/quantum', { method: 'POST', headers: apiHeaders })).status, 200);
  assert.equal((await read()).ship.quantum.state, 'idle');
  mock.child.kill();
  await new Promise(resolve => mock.child.once('exit', resolve));
  assert.equal((await fetch(base + '/state', { headers })).status, 502);
});
