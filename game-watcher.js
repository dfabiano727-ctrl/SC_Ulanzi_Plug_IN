'use strict';

const net = require('node:net');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);

function createController(io) {
  let owned = [];
  let active = false;
  async function stopOwned() {
    const errors = [];
    for (const process of [...owned].reverse()) {
      try { await io.stop(process); }
      catch (error) { errors.push(error.message); }
    }
    owned = owned.filter(process => io.alive(process));
    active = false;
    if (owned.length && !errors.length) errors.push('A watcher-owned process did not stop.');
    if (errors.length) throw new Error(`Could not stop watcher-owned services: ${errors.join('; ')}`);
  }
  return {
    async tick() {
      const running = await io.gameRunning();
      if (!running) {
        if (active || owned.length) {
          await stopOwned();
          io.log('Star Citizen exited; stopped watcher-owned services.');
        }
        return;
      }
      if (active && owned.every(process => io.alive(process)) && await io.available('sokren') && await io.available('bridge')) return;
      await stopOwned();
      try {
        for (const service of ['sokren', 'bridge']) {
          if (await io.available(service)) {
            io.log(`${service}: using existing authenticated service.`);
            continue;
          }
          if (await io.portOpen(service)) throw new Error(`${service} port is in use but authentication failed; not starting or stopping it.`);
          const process = await io.start(service);
          owned.push(process);
          if (!(await io.waitReady(service, process))) throw new Error(`${service} did not become ready.`);
          if (!(await io.gameRunning())) throw new Error('Star Citizen exited during startup.');
          io.log(`${service}: started.`);
        }
        active = true;
      } catch (error) {
        try { await stopOwned(); }
        catch (cleanup) { throw new Error(`${error.message}; ${cleanup.message}`); }
        throw error;
      }
    },
    async close() {
      await stopOwned();
    }
  };
}

async function main() {
  const sokrenPath = process.env.SC_SOKREN_EXE;
  const token = process.env.SC_TELEMETRY_TOKEN;
  const key = process.env.SC_BRIDGE_KEY;
  const configuredUrl = process.env.SC_TELEMETRY_URL || 'http://127.0.0.1:8743';
  if (!sokrenPath || !token || !key || key.length < 24) throw new Error('Watcher configuration is incomplete. Run setup-game-watcher.cmd again.');
  const url = new URL(configuredUrl);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The Sokren URL must be a loopback HTTP origin.');
  }
  const telemetryUrl = url.origin;
  const targets = {
    sokren: { port: Number(url.port || 80), url: telemetryUrl + '/api/v1/status', headers: { Authorization: `Bearer ${token}` } },
    bridge: { port: 2944, url: 'http://127.0.0.1:2944/state', headers: { 'X-Bridge-Key': key } }
  };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function available(service) {
    try {
      const response = await fetch(targets[service].url, { headers: targets[service].headers, redirect: 'error', signal: AbortSignal.timeout(2000) });
      if (!response.ok) return false;
      const data = await response.json();
      return service === 'sokren' ? data.app === 'sc-telemetry-web' : !!data.status && Array.isArray(data.functions) && Array.isArray(data.vitals);
    } catch { return false; }
  }
  const io = {
    log: message => console.log(`${new Date().toISOString()} ${message}`),
    async gameRunning() {
      const { stdout } = await execFileAsync('tasklist.exe', ['/FI', 'IMAGENAME eq StarCitizen.exe', '/FO', 'CSV', '/NH'], { timeout: 5000, windowsHide: true });
      return /^"StarCitizen\.exe",/im.test(stdout);
    },
    available,
    portOpen(service) {
      return new Promise(resolve => {
        const socket = net.createConnection({ host: '127.0.0.1', port: targets[service].port });
        socket.setTimeout(1000);
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
        socket.once('timeout', () => { socket.destroy(); resolve(false); });
      });
    },
    start(service) {
      const command = service === 'sokren' ? sokrenPath : process.execPath;
      const args = service === 'sokren' ? ['--no-open'] : [path.join(__dirname, 'telemetry-bridge.js')];
      const env = { ...process.env, SC_TELEMETRY_URL: telemetryUrl, SC_BRIDGE_PORT: '2944' };
      if (service === 'sokren') {
        delete env.SC_TELEMETRY_TOKEN;
        delete env.SC_BRIDGE_KEY;
      }
      const child = spawn(command, args, { cwd: __dirname, windowsHide: true, stdio: 'ignore', env });
      return new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('spawn', () => resolve(child));
      });
    },
    alive: child => child.exitCode === null && child.signalCode === null,
    async waitReady(service, child) {
      for (let i = 0; i < 30; i++) {
        if (!io.alive(child)) return false;
        if (!(await io.gameRunning())) return false;
        if (await available(service)) return true;
        await delay(1000);
      }
      return false;
    },
    async stop(child) {
      if (!io.alive(child)) return;
      child.kill();
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(3000)]);
    }
  };
  const controller = createController(io);
  io.log('Watcher started; waiting for Star Citizen.');
  let shuttingDown = false;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
    process.on(signal, () => { shuttingDown = true; });
  }
  try {
    while (!shuttingDown) {
      try { await controller.tick(); }
      catch (error) { io.log(`ERROR: ${error.message}`); }
      await delay(5000);
    }
  } finally { await controller.close(); }
}

if (require.main === module) {
  main().catch(error => { console.error(`Watcher failed: ${error.message}`); process.exitCode = 1; });
}
module.exports = { createController };
