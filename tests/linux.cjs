'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const app = path.resolve(process.env.MERIDIAN_TEST_APP || path.join(__dirname, '../app'));
const {resolveGpuPath, readLinuxHwmonCpuTemp, computeRaplPowerW} = require(path.join(app, 'src/hardware.cjs'));
const {telemetryRoots, discoverPassphrase} = require(path.join(app, 'src/telemetry/flight-model.cjs'));

test('Hardware | resolveGpuPath keeps Windows default and resolves PATH on Linux', () => {
  const win = resolveGpuPath('win32', {WINDIR: 'D:\\Windows'}, () => false);
  assert.equal(win, path.join('D:\\Windows', 'System32', 'nvidia-smi.exe'));

  const linPath = resolveGpuPath('linux', {PATH: '/opt/bin:/usr/bin'}, p => p === '/opt/bin/nvidia-smi');
  assert.equal(linPath, '/opt/bin/nvidia-smi');

  const linFallback = resolveGpuPath('linux', {PATH: ''}, p => p === '/usr/bin/nvidia-smi');
  assert.equal(linFallback, '/usr/bin/nvidia-smi');

  const linMissing = resolveGpuPath('linux', {PATH: '/nope'}, () => false);
  assert.equal(linMissing, null);
});

test('Hardware | readLinuxHwmonCpuTemp picks prioritized CPU driver and label', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-hwmon-'));
  try {
    const h0 = path.join(tmp, 'hwmon0');
    const h1 = path.join(tmp, 'hwmon1');
    fs.mkdirSync(h0); fs.mkdirSync(h1);
    fs.writeFileSync(path.join(h0, 'name'), 'nvme\n');
    fs.writeFileSync(path.join(h0, 'temp1_input'), '35000\n');
    fs.writeFileSync(path.join(h1, 'name'), 'k10temp\n');
    fs.writeFileSync(path.join(h1, 'temp1_label'), 'Tctl\n');
    fs.writeFileSync(path.join(h1, 'temp1_input'), '56250\n');
    fs.writeFileSync(path.join(h1, 'temp2_label'), 'Tccd1\n');
    fs.writeFileSync(path.join(h1, 'temp2_input'), '48000\n');
    assert.equal(readLinuxHwmonCpuTemp(tmp), 56.25);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});

test('Hardware | computeRaplPowerW handles normal delta, wrap-around and short intervals', () => {
  assert.equal(computeRaplPowerW({energyUj: 10_000_000}, {energyUj: 75_000_000, maxUj: 1_000_000_000}, 1000), 65);
  assert.equal(computeRaplPowerW({energyUj: 990_000_000}, {energyUj: 10_000_000, maxUj: 1_000_000_000}, 1000), 20);
  assert.equal(computeRaplPowerW({energyUj: 10_000_000}, {energyUj: 20_000_000, maxUj: 1_000_000_000}, 50), null);
});

test('Telemetry | telemetryRoots preserves Windows roots and adds Linux Wine/Proton prefixes', () => {
  const winRoots = telemetryRoots({platform: 'win32', env: {ProgramFiles: 'C:/Program Files'}});
  assert.ok(winRoots.some(r => r.endsWith(path.join('Roberts Space Industries', 'StarCitizen', 'LIVE'))));
  assert.ok(!winRoots.some(r => r.includes('drive_c')));

  const fakeReaddir = dir => {
    if (dir.endsWith('compatdata')) return [{name: '12345', isDirectory: () => true}];
    if (dir.endsWith('bottles')) return [{name: 'StarCitizen', isDirectory: () => true}];
    return [];
  };
  const linRoots = telemetryRoots({
    platform: 'linux',
    env: {WINEPREFIX: '/custom/prefix'},
    home: '/home/pilot',
    readdir: fakeReaddir,
  });
  assert.ok(linRoots.includes(path.join('/custom/prefix', 'drive_c', 'Program Files', 'Roberts Space Industries', 'StarCitizen', 'LIVE')));
  assert.ok(linRoots.includes(path.join('/home/pilot', 'Games', 'star-citizen', 'drive_c', 'Program Files', 'Roberts Space Industries', 'StarCitizen', 'LIVE')));
  assert.ok(linRoots.includes(path.join('/home/pilot', '.local', 'share', 'bottles', 'bottles', 'StarCitizen', 'drive_c', 'Program Files', 'Roberts Space Industries', 'StarCitizen', 'LIVE')));
  assert.ok(linRoots.includes(path.join('/home/pilot', '.local', 'share', 'Steam', 'steamapps', 'compatdata', '12345', 'pfx', 'drive_c', 'Program Files', 'Roberts Space Industries', 'StarCitizen', 'LIVE')));
});

test('Telemetry | discoverPassphrase finds lowercase user/client directory on case-sensitive filesystems', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-sc-'));
  const live = path.join(tmp, 'LIVE');
  const prevRoot = process.env.SC_TELEMETRY_PROFILE_ROOT;
  try {
    const profileDir = path.join(live, 'user', 'client', '0', 'Profiles', 'default');
    fs.mkdirSync(profileDir, {recursive: true});
    fs.writeFileSync(path.join(profileDir, 'attributes.xml'), '<Attributes><Attr name="GameTelemetryPassphrase" value="test-pass-42"/></Attributes>');
    process.env.SC_TELEMETRY_PROFILE_ROOT = live;
    const found = discoverPassphrase();
    assert.ok(found);
    assert.equal(found.pass, 'test-pass-42');
    assert.equal(found.channel, 'LIVE');
  } finally {
    if (prevRoot === undefined) delete process.env.SC_TELEMETRY_PROFILE_ROOT;
    else process.env.SC_TELEMETRY_PROFILE_ROOT = prevRoot;
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});
