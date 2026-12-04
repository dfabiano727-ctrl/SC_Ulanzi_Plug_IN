'use strict';

// The SDK logs complete messages, including shared settings; suppress those logs.
Utils.log = () => {};

const MAIN_UUID = 'com.ulanzi.starcitizen.mfd';
const BRIDGE = 'http://127.0.0.1:2944';
const definitions = window.SC_ACTIONS;
const keys = new Map();
let bridgeKey = '';
let controlMode = 'hotkey';
let snapshot = null;
let socketReady = false;
let reconnectTimer;
let polling = false;
let configurationVersion = 0;
let lastPollError = '';

function kind(context) {
  const uuid = (context || '').split('___')[0];
  if (!uuid.startsWith(MAIN_UUID + '.')) return null;
  const name = uuid.slice(MAIN_UUID.length + 1);
  return Object.hasOwn(definitions, name) ? name : null;
}

function remember(message) {
  const name = kind(message.context);
  if (!name) return;
  keys.set(message.context, { name, active: message.active !== false });
  render(message.context);
}

function status(name) {
  if (!bridgeKey) return { text: 'SET KEY', active: false };
  if (!snapshot) return { text: 'OFFLINE', active: false };
  if (snapshot.status.telemetry !== 'live') return { text: 'NO DATA', active: false };
  const def = definitions[name];
  if (def.warning) {
    const item = Array.isArray(snapshot.ship.annunciators) ? snapshot.ship.annunciators.find(x => x.id === def.warning) : null;
    if (!item || !item.state || item.state === 'unknown') return { text: 'UNKNOWN', active: false };
    return { text: item.state.toUpperCase(), active: item.state === 'nominal' };
  }
  if (def.instrument || def.vital) {
    const list = def.instrument ? snapshot.ship.instruments : snapshot.vitals;
    const item = Array.isArray(list) ? list.find(x => x.id === (def.instrument || def.vital)) : null;
    if (!item || item.available === false || item.text == null || item.text === '—') return { text: 'UNKNOWN', active: false };
    const percent = typeof item.percent === 'number' && Number.isFinite(item.percent)
      ? Math.max(0, Math.min(100, item.percent)) : null;
    const unit = String(item.unit || '').toUpperCase();
    return {
      text: `${item.text}${unit ? ' ' + unit : ''}`.toUpperCase(),
      value: `${item.text}${unit === '%' ? '%' : ''}`.toUpperCase(),
      unit: unit === '%' ? '' : unit,
      active: item.level === 'ok', percent
    };
  }
  if (def.function) {
    const item = snapshot.functions.find(item => item.id === def.function);
    if (!item || typeof item.state !== 'string') return { text: 'UNKNOWN', active: false };
    const active = item.state === 'on' || item.state === 'moving-on';
    const text = item.state === 'unknown' ? 'UNKNOWN' :
      item.state === 'unavailable' ? 'N/A' :
      item.state.startsWith('moving-') ? 'MOVING' : (item.word || item.state).toUpperCase();
    return { text, active };
  }
  if (name === 'quantum') {
    const quantum = snapshot.ship.quantum;
    if (!quantum || quantum.state === 'unknown') return { text: 'UNKNOWN', active: false };
    return { text: String(quantum.label || quantum.state).toUpperCase(), active: !['off', 'unknown'].includes(quantum.state) };
  }
  return { text: 'COMMAND', active: false };
}

function icon(name, state) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 144;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000000';
  c.fillRect(0, 0, 144, 144);
  const definition = definitions[name];
  if (definition.instrument || definition.vital) {
    c.strokeStyle = state.active ? '#22C55E' : '#F59E0B';
    c.lineWidth = 2;
    c.strokeRect(5, 5, 134, 134);
    c.textAlign = 'left';
    c.fillStyle = '#ffffff';
    c.shadowColor = '#ffffff';
    c.shadowBlur = 3;
    c.font = 'bold 12px sans-serif';
    c.fillText(definition.label, 14, 28, state.unit ? 82 : 116);
    if (state.unit) {
      c.textAlign = 'right';
      c.fillStyle = '#F59E0B';
      c.shadowBlur = 0;
      c.fillText(state.unit, 130, 28, 30);
    }
    c.shadowBlur = 0;
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    const value = state.value || state.text;
    c.font = `bold ${value.length > 8 ? 24 : value.length > 6 ? 30 : value.length > 4 ? 40 : 48}px sans-serif`;
    c.fillText(value, 72, 87, 118);
    if (state.percent != null) {
      c.fillStyle = '#26302b';
      c.fillRect(14, 111, 116, 5);
      c.fillStyle = state.active ? '#22C55E' : '#F59E0B';
      c.fillRect(14, 111, 116 * state.percent / 100, 5);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }
  c.strokeStyle = state.active ? '#22C55E' : '#F59E0B';
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeRect(7.5, 7.5, 129, 129);
  c.beginPath();
  const shape = definitions[name].icon;
  if (shape === 'power') {
    c.arc(72, 55, 22, -Math.PI * .72, Math.PI * 1.72, true);
    c.moveTo(72, 25); c.lineTo(72, 55);
  } else if (shape === 'shield') {
    c.moveTo(72, 27); c.lineTo(95, 36); c.lineTo(92, 59); c.quadraticCurveTo(89, 72, 72, 80); c.quadraticCurveTo(55, 72, 52, 59); c.lineTo(49, 36); c.closePath();
  } else if (shape === 'gear') {
    c.moveTo(72, 27); c.lineTo(72, 61); c.moveTo(53, 47); c.lineTo(91, 47); c.moveTo(55, 70); c.lineTo(89, 70);
    c.moveTo(60, 59); c.arc(60, 67, 8, 0, Math.PI * 2); c.moveTo(92, 67); c.arc(84, 67, 8, 0, Math.PI * 2);
  } else if (shape === 'flight') {
    c.moveTo(72, 25); c.lineTo(80, 52); c.lineTo(99, 65); c.lineTo(99, 71); c.lineTo(76, 64); c.lineTo(72, 79); c.lineTo(68, 64); c.lineTo(45, 71); c.lineTo(45, 65); c.lineTo(64, 52); c.closePath();
  } else if (shape === 'engines') {
    c.moveTo(52, 30); c.lineTo(92, 30); c.lineTo(87, 57); c.lineTo(57, 57); c.closePath();
    c.moveTo(60, 62); c.lineTo(64, 79); c.moveTo(72, 62); c.lineTo(72, 83); c.moveTo(84, 62); c.lineTo(80, 79);
  } else if (shape === 'weapons') {
    c.arc(72, 54, 21, 0, Math.PI * 2); c.moveTo(72, 26); c.lineTo(72, 43); c.moveTo(72, 65); c.lineTo(72, 82); c.moveTo(44, 54); c.lineTo(61, 54); c.moveTo(83, 54); c.lineTo(100, 54);
  } else if (shape === 'quantum') {
    c.arc(72, 54, 22, 0, Math.PI * 2); c.moveTo(47, 68); c.lineTo(97, 40); c.moveTo(72, 42); c.lineTo(78, 54); c.lineTo(72, 66); c.lineTo(66, 54); c.closePath();
  } else if (shape === 'atc') {
    c.moveTo(72, 34); c.lineTo(72, 76); c.moveTo(60, 76); c.lineTo(84, 76); c.moveTo(63, 43); c.quadraticCurveTo(53, 53, 63, 63); c.moveTo(81, 43); c.quadraticCurveTo(91, 53, 81, 63); c.moveTo(55, 35); c.quadraticCurveTo(39, 53, 55, 71); c.moveTo(89, 35); c.quadraticCurveTo(105, 53, 89, 71);
  } else {
    c.arc(72, 54, 25, 0, Math.PI * 2);
    c.moveTo(58, 60); c.lineTo(65, 52); c.lineTo(72, 58); c.lineTo(85, 43);
  }
  c.stroke();
  c.textAlign = 'center';
  c.fillStyle = '#ffffff';
  c.shadowColor = '#ffffff';
  c.shadowBlur = 5;
  c.font = 'bold 13px sans-serif';
  c.fillText(definitions[name].label, 72, 101, 123);
  c.shadowBlur = 0;
  c.fillStyle = state.active ? '#22C55E' : '#F59E0B';
  c.font = 'bold 12px sans-serif';
  c.fillText(state.text, 72, 121, 119);
  return canvas.toDataURL('image/png').split(',')[1];
}

function render(context) {
  const entry = keys.get(context);
  if (socketReady && entry && entry.active) {
    $UD.setBaseDataIcon(context, icon(entry.name, status(entry.name)), '');
  }
}
function renderAll() { for (const context of keys.keys()) render(context); }

async function request(path, options = {}) {
  const response = await fetch(BRIDGE + path, {
    ...options,
    headers: { 'X-Bridge-Key': bridgeKey, 'X-Control-Mode': controlMode, ...(options.headers || {}) },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${response.status}`);
  }
  return response.json();
}

async function poll() {
  if (polling || !bridgeKey) return;
  polling = true;
  const version = configurationVersion;
  try {
    const result = await request('/state');
    if (!result.status || !Array.isArray(result.functions) || !result.ship || !Array.isArray(result.vitals)) throw new Error('Invalid telemetry response');
    if (version === configurationVersion) {
      snapshot = result;
      lastPollError = '';
    }
  } catch (error) {
    if (version === configurationVersion) {
      if (lastPollError !== error.message) console.warn('Telemetry unavailable:', error.message);
      lastPollError = error.message;
      snapshot = null;
    }
  } finally {
    polling = false;
    renderAll();
    if (version !== configurationVersion) poll();
  }
}

async function press(context) {
  const entry = keys.get(context);
  if (!entry || !entry.active) return;
  const action = definitions[entry.name];
  if (action.instrument || action.vital || action.warning) return;
  if (!bridgeKey || (controlMode === 'api' && (!snapshot || snapshot.status.telemetry !== 'live'))) {
    if (socketReady) $UD.showAlert(context);
    return;
  }
  try {
    await request('/press/' + entry.name, { method: 'POST' });
    await poll();
  } catch (error) {
    console.error('Ship command failed:', error.message);
    if (socketReady) $UD.showAlert(context);
  }
}

function configure(settings) {
  if (typeof settings?.bridgeKey !== 'string') return;
  configurationVersion++;
  bridgeKey = settings.bridgeKey.trim();
  controlMode = settings.controlMode === 'api' ? 'api' : 'hotkey';
  snapshot = null;
  renderAll();
  poll();
}

$UD.onConnected(() => {
  socketReady = true;
  $UD.getGlobalSettings();
  renderAll();
});
$UD.onClose(() => {
  socketReady = false;
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => $UD.connect(MAIN_UUID), 2000);
});
$UD.onAdd(remember);
$UD.onSetActive(remember);
$UD.onClear(message => {
  for (const item of message.param || []) keys.delete(item.context);
});
$UD.onDidReceiveGlobalSettings(message => configure(message.payload || message.settings || message.param || {}));
$UD.onSendToPlugin(message => configure(message.payload || message.param || {}));
$UD.onKeyDown(message => press(message.context));
$UD.onDialDown(message => press(message.context));
$UD.onDialRotate(message => { render(message.context); poll(); });
$UD.connect(MAIN_UUID);
setInterval(poll, 2000);
