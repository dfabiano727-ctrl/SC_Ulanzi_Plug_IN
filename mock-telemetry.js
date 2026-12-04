'use strict';

const http = require('node:http');
const token = process.env.SC_TELEMETRY_TOKEN || '';
const port = Number(process.env.SC_MOCK_PORT || 2943);
if (!token) throw new Error('Set SC_TELEMETRY_TOKEN before starting the mock.');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SC_MOCK_PORT.');

const actions = require('./com.ulanzi.starcitizen.ulanziPlugin/plugin/catalog.js');
const states = Object.fromEntries(Object.values(actions).filter(a => a.function).map(a => [a.function, 'off']));
Object.assign(states, { gear: 'on', power_main: 'on', power_engines: 'on', power_shields: 'on' });
const instruments = Object.values(actions).filter(a => a.instrument).map(a => ({
  id: a.instrument, label: a.label, text: '42', unit: a.instrument === 'speed' ? 'm/s' : '%', ...(a.instrument === 'speed' ? {} : { percent: 42 }), level: 'ok'
}));
const vitals = Object.values(actions).filter(a => a.vital).map(a => ({
  id: a.vital, label: a.label, available: true, text: '80', unit: '%', percent: 80, level: 'ok'
}));
const annunciators = Object.values(actions).filter(a => a.warning).map(a => ({
  id: a.warning, label: a.label, state: 'nominal', flashing: false
}));
let quantum = 'off';
http.createServer((req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: 'unauthorized' });
  if (req.method === 'GET' && req.url === '/api/v1/status') return send(200, { app: 'mock', telemetry: 'live', character: 'spawned' });
  if (req.method === 'GET' && req.url === '/api/v1/ship/functions') {
    return send(200, Object.entries(states).map(([id, state]) => ({
      id, state, word: id === 'gear' ? (state === 'on' ? 'DOWN' : 'UP') : state.toUpperCase()
    })));
  }
  if (req.method === 'GET' && req.url === '/api/v1/ship/status') return send(200, { available: true, instruments, annunciators, quantum: { state: quantum, label: quantum.toUpperCase() } });
  if (req.method === 'GET' && req.url === '/api/v1/vitals') return send(200, vitals);
  const fn = req.url.match(/^\/api\/v1\/ship\/functions\/([a-z_]+)\/press$/);
  if (req.method === 'POST' && fn && Object.hasOwn(states, fn[1])) {
    states[fn[1]] = states[fn[1]] === 'on' ? 'off' : 'on';
    console.log(`Mock function ${fn[1]}: ${states[fn[1]]}`);
    return send(200, { decision: 'sent', ok: true });
  }
  const action = req.url.match(/^\/api\/v1\/actions\/(v_atc_request|v_flightready|v_toggle_qdrive_engagement|mobiglas)\/trigger$/);
  if (req.method === 'POST' && action) {
    if (action[1] === 'v_toggle_qdrive_engagement') quantum = quantum === 'off' ? 'idle' : 'off';
    console.log(`Mock action ${action[1]}`);
    return send(200, { ok: true });
  }
  send(404, { error: 'not_found' });
}).listen(port, '127.0.0.1', () => console.log(`Mock telemetry listening on http://127.0.0.1:${port}`));
