'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const actions = require('./com.ulanzi.starcitizen.ulanziPlugin/plugin/catalog.js');
const execFileAsync = promisify(execFile);

const bridgeKey = process.env.SC_BRIDGE_KEY || '';
const token = process.env.SC_TELEMETRY_TOKEN || '';
const base = new URL(process.env.SC_TELEMETRY_URL || 'http://127.0.0.1:2943');
const port = Number(process.env.SC_BRIDGE_PORT || 2944);
if (bridgeKey.length < 24 || !token) throw new Error('Set SC_BRIDGE_KEY (at least 24 characters) and SC_TELEMETRY_TOKEN.');
if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
  throw new Error('SC_TELEMETRY_URL must be an http://127.0.0.1:<port> origin.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SC_BRIDGE_PORT.');

let hotkeyBusy = false;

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
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'X-Bridge-Key, X-Control-Mode' };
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
      const [status, functions, ship, vitals] = await Promise.all([
        upstream('/api/v1/status'), upstream('/api/v1/ship/functions'), upstream('/api/v1/ship/status'), upstream('/api/v1/vitals')
      ]);
      reply(res, 200, { status, functions, ship, vitals }, cors);
    } else if (req.method === 'POST' && /^\/press\/[a-z]+$/.test(req.url)) {
      const name = req.url.slice('/press/'.length);
      if (!Object.hasOwn(actions, name)) return reply(res, 404, { error: 'Unknown action' }, cors);
      const action = actions[name];
      if (!action.function && !action.command && !action.hotkeyOnly) return reply(res, 405, { error: 'Display-only action' }, cors);
      const mode = req.headers['x-control-mode'] || 'hotkey';
      if (mode === 'hotkey') {
        if (!action.hotkey) return reply(res, 409, { error: 'No verified default hotkey for this action' }, cors);
        if (process.platform !== 'win32') return reply(res, 501, { error: 'Hotkeys require Windows' }, cors);
        if (hotkeyBusy) return reply(res, 409, { error: 'Another hotkey is in progress' }, cors);
        hotkeyBusy = true;
        try {
          await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'send-hotkey.ps1'), '-Action', action.hotkey], { timeout: 10000, windowsHide: true });
        } finally {
          hotkeyBusy = false;
        }
        reply(res, 200, { ok: true }, cors);
      } else if (mode === 'api') {
        if (action.hotkeyOnly) return reply(res, 409, { error: 'This action is available only in LIVE hotkey mode' }, cors);
        const target = action.function ? `/api/v1/ship/functions/${action.function}/press` : `/api/v1/actions/${action.command}/trigger`;
        reply(res, 200, await upstream(target, 'POST'), cors);
      } else {
        reply(res, 400, { error: 'Invalid control mode' }, cors);
      }
    } else {
      reply(res, 404, { error: 'Not found' }, cors);
    }
  } catch (error) {
    const message = error.stderr ? String(error.stderr).trim().slice(0, 500) : error.message;
    console.error('Telemetry request failed:', message);
    reply(res, error.status || 502, { error: message }, cors);
  }
}).listen(port, '127.0.0.1', () => console.log(`Bridge listening on http://127.0.0.1:${port}`));
