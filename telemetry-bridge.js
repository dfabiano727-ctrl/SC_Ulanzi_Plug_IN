'use strict';

const http = require('node:http');
const crypto = require('node:crypto');

const bridgeKey = process.env.SC_BRIDGE_KEY || '';
const token = process.env.SC_TELEMETRY_TOKEN || '';
const base = new URL(process.env.SC_TELEMETRY_URL || 'http://127.0.0.1:2943');
const port = Number(process.env.SC_BRIDGE_PORT || 2944);
if (bridgeKey.length < 24 || !token) throw new Error('Set SC_BRIDGE_KEY (at least 24 characters) and SC_TELEMETRY_TOKEN.');
if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
  throw new Error('SC_TELEMETRY_URL must be an http://127.0.0.1:<port> origin.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SC_BRIDGE_PORT.');

const controls = {
  atc: '/api/v1/actions/v_atc_request/trigger',
  gear: '/api/v1/ship/functions/gear/press',
  flightready: '/api/v1/actions/v_flightready/trigger',
  power: '/api/v1/ship/functions/power_main/press',
  engines: '/api/v1/ship/functions/power_engines/press',
  shields: '/api/v1/ship/functions/power_shields/press',
  weapons: '/api/v1/ship/functions/power_weapons/press',
  quantum: '/api/v1/actions/v_toggle_qdrive_engagement/trigger'
};

function reply(res, status, data, cors = {}) {
  res.writeHead(status, { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
async function upstream(path, method = 'GET') {
  const response = await fetch(new URL(path, base), {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === 'POST' ? { body: JSON.stringify({ mode: 'toggle' }) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(3000)
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(`Telemetry server: HTTP ${response.status} ${String(data.error || data.reason || '')}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'X-Bridge-Key' };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  const supplied = Buffer.from(String(req.headers['x-bridge-key'] || ''));
  const expected = Buffer.from(bridgeKey);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    reply(res, 401, { error: 'Invalid bridge key' }, cors);
    return;
  }
  try {
    if (req.method === 'GET' && req.url === '/state') {
      const [status, functions, ship] = await Promise.all([
        upstream('/api/v1/status'), upstream('/api/v1/ship/functions'), upstream('/api/v1/ship/status')
      ]);
      reply(res, 200, { status, functions, ship }, cors);
    } else if (req.method === 'POST' && /^\/press\/[a-z]+$/.test(req.url)) {
      const name = req.url.slice('/press/'.length);
      if (!Object.hasOwn(controls, name)) return reply(res, 404, { error: 'Unknown action' }, cors);
      reply(res, 200, await upstream(controls[name], 'POST'), cors);
    } else {
      reply(res, 404, { error: 'Not found' }, cors);
    }
  } catch (error) {
    console.error('Telemetry request failed:', error.message);
    reply(res, error.status || 502, { error: error.message }, cors);
  }
}).listen(port, '127.0.0.1', () => console.log(`Bridge listening on http://127.0.0.1:${port}`));
