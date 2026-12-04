'use strict';

(function (root) {
  const entries = {
    atc:         { label: 'ATC', icon: 'atc', command: 'v_atc_request', hotkey: 'atc' },
    gear:        { label: 'LANDING GEAR', icon: 'gear', function: 'gear', hotkey: 'gear' },
    flightready: { label: 'FLIGHT READY', icon: 'flight', command: 'v_flightready', hotkey: 'flightready' },
    power:       { label: 'POWER', icon: 'power', function: 'power_main', hotkey: 'power' },
    engines:     { label: 'ENGINES', icon: 'engines', function: 'power_engines', hotkey: 'engines' },
    shields:     { label: 'SHIELDS', icon: 'shield', function: 'power_shields', hotkey: 'shields' },
    weapons:     { label: 'WEAPONS', icon: 'weapons', function: 'power_weapons', hotkey: 'weapons' },
    quantum:     { label: 'QUANTUM DRIVE', icon: 'quantum', command: 'v_toggle_qdrive_engagement' },
    mobiglas:    { label: 'MOBIGLAS', icon: 'atc', command: 'mobiglas', hotkey: 'mobiglas' },
    powerenginesup:    { label: 'ENGINES +', icon: 'plus', hotkey: 'powerenginesup', hotkeyOnly: true },
    powerenginesdown:  { label: 'ENGINES -', icon: 'minus', hotkey: 'powerenginesdown', hotkeyOnly: true },
    powershieldsup:    { label: 'SHIELDS +', icon: 'plus', hotkey: 'powershieldsup', hotkeyOnly: true },
    powershieldsdown:  { label: 'SHIELDS -', icon: 'minus', hotkey: 'powershieldsdown', hotkeyOnly: true },
    powerweaponsup:    { label: 'WEAPONS +', icon: 'plus', hotkey: 'powerweaponsup', hotkeyOnly: true },
    powerweaponsdown:  { label: 'WEAPONS -', icon: 'minus', hotkey: 'powerweaponsdown', hotkeyOnly: true }
  };
  const functions = {
    lights: ['LIGHTS', 'lights'], vtol: ['VTOL', 'vtol'], transform: ['TRANSFORM'],
    decoupled: ['DECOUPLED', 'decoupled'], gsafe: ['G-SAFE'], cruise: ['CRUISE', 'cruise'],
    proximity: ['PROXIMITY'], esp: ['ESP'], advanced_hud: ['ADVANCED HUD'],
    night_vision: ['NIGHT VISION'], master_nav: ['NAV / SCM', 'masternav'], doors_closed: ['DOORS'],
    doors_locked: ['DOOR LOCKS']
  };
  const instruments = {
    shields: 'SHIELD LEVEL', hull: 'HULL', decoys: 'DECOYS', noise: 'NOISE',
    weapons_ready: 'WEAPONS READY', weapon_group: 'WEAPON GROUP', gimbals: 'GIMBALS',
    hydrogen: 'HYDROGEN FUEL', quantum: 'QUANTUM FUEL', speed: 'SPEED',
    vertical_speed: 'VERTICAL SPEED', radar_altitude: 'RADAR ALTITUDE', heading: 'HEADING',
    g_force: 'G-FORCE', boost: 'BOOST'
  };
  const vitals = {
    health: 'HEALTH', oxygen: 'OXYGEN', hunger: 'HUNGER', thirst: 'THIRST',
    body_temperature: 'BODY TEMP', external_temperature: 'OUTSIDE TEMP',
    heart_rate: 'HEART RATE', gravity: 'GRAVITY', pressure: 'PRESSURE',
    radiation: 'RADIATION', intoxication: 'INTOXICATION', breathable: 'BREATHABLE',
    balance: 'BALANCE'
  };
  const warnings = {
    pwr: 'POWER WARNING', wpn: 'WEAPON WARNING', thr: 'THRUSTER WARNING',
    shld: 'SHIELD WARNING', cool: 'COOLING WARNING', qdrv: 'QUANTUM WARNING',
    radr: 'RADAR WARNING', prox: 'PROXIMITY WARNING', hit: 'HIT WARNING', misl: 'MISSILE WARNING'
  };
  for (const [id, [label, hotkey]] of Object.entries(functions)) {
    entries['function' + id.replaceAll('_', '')] = { label, function: id, hotkey };
  }
  for (const [id, label] of Object.entries(instruments)) {
    entries['instrument' + id.replaceAll('_', '')] = { label, instrument: id };
  }
  for (const [id, label] of Object.entries(vitals)) {
    entries['vital' + id.replaceAll('_', '')] = { label, vital: id };
  }
  for (const [id, label] of Object.entries(warnings)) {
    entries['warning' + id] = { label, warning: id };
  }
  if (typeof module !== 'undefined') module.exports = entries;
  else root.SC_ACTIONS = entries;
})(typeof window !== 'undefined' ? window : globalThis);
