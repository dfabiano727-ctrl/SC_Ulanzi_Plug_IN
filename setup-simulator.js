'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = __dirname;
const refs = path.join(root, '_refs');
const repositories = [
  ['UlanziDeckPlugin-SDK', 'https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK.git', '550ab80c69285ecf259bd494a7fff767c14f0c0f'],
  ['ha-hub-ulanzi', 'https://github.com/weemaba999/ha-hub-ulanzi.git', 'f1d52fe70dbd1ac8e3a85825f1e3b08648874a0e'],
  ['sc-telemetry-deck', 'https://github.com/Sokren/sc-telemetry-deck.git', '6c368513b751c2a2a1a779c9b256dd7648db85a4']
];

function run(command, args) {
  execFileSync(command, args, { cwd: root, stdio: 'inherit' });
}
function gitOutput(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

fs.mkdirSync(refs, { recursive: true });
for (const [name, url, commit] of repositories) {
  const dir = path.join(refs, name);
  if (!fs.existsSync(dir)) {
    run('git', ['clone', url, dir]);
    run('git', ['-C', dir, 'checkout', '--detach', commit]);
  } else if (gitOutput(['-C', dir, 'rev-parse', 'HEAD']) !== commit) {
    throw new Error(`${dir} already exists at a different revision; it was not changed.`);
  }
}

const sdk = path.join(refs, 'UlanziDeckPlugin-SDK');
run('git', ['-C', sdk, '-c', 'submodule.plugin-common-html.url=https://github.com/UlanziTechnology/plugin-common-html.git', 'submodule', 'update', '--init', 'common-html']);
for (const name of ['simulator.patch', 'simulator-image.patch']) {
  const patch = path.join(root, name);
  const reverse = spawnSync('git', ['-C', sdk, 'apply', '--reverse', '--check', patch], { stdio: 'ignore' });
  if (reverse.status !== 0) {
    run('git', ['-C', sdk, 'apply', '--check', patch]);
    run('git', ['-C', sdk, 'apply', patch]);
  }
}
const simulator = path.join(sdk, 'UlanziDeckSimulator');
const link = path.join(simulator, 'plugins', 'com.ulanzi.starcitizen.ulanziPlugin');
const plugin = path.join(root, 'com.ulanzi.starcitizen.ulanziPlugin');
if (!fs.existsSync(link)) {
  fs.symlinkSync(plugin, link, process.platform === 'win32' ? 'junction' : 'dir');
} else if (fs.realpathSync(link) !== fs.realpathSync(plugin)) {
  throw new Error(`${link} already exists and does not point to this workspace's plugin; it was not changed.`);
}
try {
  require.resolve('express', { paths: [simulator] });
  require.resolve('ws', { paths: [simulator] });
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  const result = spawnSync('npm', ['install', '--no-package-lock', '--registry=https://registry.npmjs.org', '--no-audit', '--no-fund'], {
    cwd: simulator, stdio: 'inherit', shell: process.platform === 'win32'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm install failed with exit code ${result.status}`);
}
console.log(`Setup complete. Start the simulator with: node "${path.join(simulator, 'app.js')}"`);
