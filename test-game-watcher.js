'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createController } = require('./game-watcher.js');

function harness() {
  const state = { game: false, available: {}, ports: {}, children: [], events: [], fail: '', failStop: '', gameChecks: 0 };
  const io = {
    log: message => state.events.push(message),
    gameRunning: async () => { state.gameChecks++; return state.game; },
    available: async service => !!state.available[service],
    portOpen: async service => !!state.ports[service],
    start: async service => {
      state.events.push(`start ${service}`);
      const child = { service, alive: true };
      state.children.push(child);
      return child;
    },
    alive: child => child.alive,
    waitReady: async (service, child) => {
      if (state.fail === service) return false;
      state.available[service] = true;
      if (state.fail === 'game-exits') state.game = false;
      return child.alive;
    },
    stop: async child => {
      if (!child.alive) return;
      if (state.failStop === child.service) throw new Error('stop failed');
      child.alive = false;
      state.available[child.service] = false;
      state.events.push(`stop ${child.service}`);
    }
  };
  return { state, controller: createController(io) };
}

test('starts once and stops only watcher-owned services when game exits', async () => {
  const { state, controller } = harness();
  await controller.tick();
  assert.equal(state.children.length, 0);
  state.game = true;
  await controller.tick();
  await controller.tick();
  assert.deepEqual(state.events.filter(x => x.startsWith('start ')), ['start sokren', 'start bridge']);
  state.game = false;
  await controller.tick();
  assert.deepEqual(state.events.filter(x => x.startsWith('stop ')), ['stop bridge', 'stop sokren']);
});

test('reuses authenticated existing services without stopping them', async () => {
  const { state, controller } = harness();
  state.game = true;
  state.available.sokren = true;
  state.available.bridge = true;
  await controller.tick();
  state.game = false;
  await controller.tick();
  assert.equal(state.children.length, 0);
  assert.equal(state.available.sokren, true);
  assert.equal(state.available.bridge, true);
});

test('refuses occupied ports and cleans up services it started', async () => {
  const { state, controller } = harness();
  state.game = true;
  state.ports.bridge = true;
  await assert.rejects(controller.tick(), /port is in use/);
  assert.deepEqual(state.events.filter(x => x.startsWith('stop ')), ['stop sokren']);
});

test('cleans up on failed startup or game exit during startup', async () => {
  for (const fail of ['bridge', 'game-exits']) {
    const { state, controller } = harness();
    state.game = true;
    state.fail = fail;
    await assert.rejects(controller.tick());
    assert.ok(state.children.every(child => !child.alive));
  }
});

test('restarts owned services when an externally managed service disappears', async () => {
  const { state, controller } = harness();
  state.game = true;
  state.available.sokren = true;
  await controller.tick();
  assert.equal(state.children.length, 1);
  state.available.sokren = false;
  await controller.tick();
  assert.deepEqual(state.events.filter(x => x.startsWith('start ')), ['start bridge', 'start sokren', 'start bridge']);
  await controller.close();
});

test('attempts to stop both owned services even if one stop fails', async () => {
  const { state, controller } = harness();
  state.game = true;
  await controller.tick();
  state.failStop = 'bridge';
  state.game = false;
  await assert.rejects(controller.tick(), /stop failed/);
  assert.equal(state.children.find(child => child.service === 'sokren').alive, false);
  state.failStop = '';
  await controller.tick();
  assert.ok(state.children.every(child => !child.alive));
});
