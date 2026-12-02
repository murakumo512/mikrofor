const crypto = require('crypto');
const mt = require('./mikrotik');

function randomCode(len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function parseDurationSec(str) {
  if (!str) return 0;
  const s = String(str).trim().toLowerCase();
  let total = 0;
  const w = s.match(/(\d+)w/);
  const d = s.match(/(\d+)d/);
  const h = s.match(/(\d+)h/);
  const m = s.match(/(\d+)m/);
  const sec = s.match(/(\d+)s/);
  if (w) total += Number(w[1]) * 604800;
  if (d) total += Number(d[1]) * 86400;
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  if (sec) total += Number(sec[1]);
  if (!w && !d && !h && !m && !sec && /^\d+$/.test(s)) total = Number(s);
  return total;
}

function formatDuration(totalSec) {
  let s = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  let out = '';
  if (d) out += `${d}d`;
  if (h) out += `${h}h`;
  if (m) out += `${m}m`;
  if (s || !out) out += `${s}s`;
  return out;
}

async function getHotspotState(device) {
  const cmd = [
    '/ip hotspot print terse',
    ':put "---PROF---"',
    '/ip hotspot user profile print terse',
    ':put "---USER---"',
    '/ip hotspot user print terse',
    ':put "---ACT---"',
    '/ip hotspot active print terse',
    ':put "---IF---"',
    '/interface print terse',
    ':put "---POOL---"',
    '/ip pool print terse',
  ].join('; ');

  const { stdout } = await mt.exec(device, cmd);
  const splitPart = (str, marker) => {
    const idx = str.indexOf(marker);
    if (idx === -1) return [str, ''];
    return [str.slice(0, idx), str.slice(idx + marker.length)];
  };

  const [srvPart, r1] = splitPart(stdout, '---PROF---');
  const [profPart, r2] = splitPart(r1, '---USER---');
  const [userPart, r3] = splitPart(r2, '---ACT---');
  const [actPart, r4] = splitPart(r3, '---IF---');
  const [ifPart, poolPart] = splitPart(r4, '---POOL---');

  return {
    servers: mt.parseTerse(srvPart),
    profiles: mt.parseTerse(profPart),
    users: mt.parseTerse(userPart).filter((u) => u.name !== 'default-trial'),
    active: mt.parseTerse(actPart),
    interfaces: mt.parseTerse(ifPart).map((i) => ({ name: i.name, type: i.type, running: i.running })),
    pools: mt.parseTerse(poolPart),
  };
}

async function setupServer(device, { name = 'hotspot1', interface: iface, addressPool = '', dnsName = 'hotspot.local' }) {
  if (!iface) throw new Error('Interface Hotspot wajib dipilih');
  const profName = `hsprof-${name}`;
  const cmds = [
    `:do { /ip hotspot profile add name=${mt.rosStr(profName)} dns-name=${mt.rosStr(dnsName || 'hotspot.local')} login-by=http-chap,http-pap } on-error={}`,
    `/ip hotspot add name=${mt.rosStr(name)} interface=${mt.rosStr(iface)} ${addressPool ? `address-pool=${mt.rosStr(addressPool)} ` : ''}profile=${mt.rosStr(profName)} disabled=no`,
  ];
  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
      throw new Error(`RouterOS error: ${out.stdout}`);
    }
  }
  return { ok: true, cmds };
}

async function saveProfile(device, { originalName, name, rateLimit = '', sharedUsers = 1, sessionTimeout = '', idleTimeout = '15m', price = '' }) {
  if (!name) throw new Error('Nama paket/profile wajib diisi');
  const comment = price ? `Rp ${price}` : '';
  const attrs = [
    `name=${mt.rosStr(name)}`,
    `rate-limit=${mt.rosStr(rateLimit || '')}`,
    `shared-users=${Math.max(1, Number(sharedUsers) || 1)}`,
    sessionTimeout ? `session-timeout=${mt.rosStr(sessionTimeout)}` : 'session-timeout=none',
    idleTimeout ? `idle-timeout=${mt.rosStr(idleTimeout)}` : 'idle-timeout=none',
    comment ? `comment=${mt.rosStr(comment)}` : '',
  ].filter(Boolean).join(' ');

  const cmd = originalName
    ? `/ip hotspot user profile set [find name=${mt.rosStr(originalName)}] ${attrs}`
    : `/ip hotspot user profile add ${attrs}`;

  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
    throw new Error(`RouterOS error: ${out.stdout}`);
  }
  return { ok: true, cmd };
}

async function deleteProfile(device, name) {
  const cmd = `/ip hotspot user profile remove [find name=${mt.rosStr(name)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function createUsers(device, { mode = 'single', username, password = '', prefix = 'WRN-', count = 5, profile = 'default', limitUptime = '', limitBytes = '', comment = '' }) {
  const created = [];
  if (mode === 'batch') {
    const total = Math.max(1, Math.min(50, Number(count) || 5));
    for (let i = 0; i < total; i++) {
      const code = `${prefix || ''}${randomCode(5)}`;
      const parts = [
        '/ip hotspot user add',
        `name=${mt.rosStr(code)}`,
        `password=${mt.rosStr(code)}`,
        `profile=${mt.rosStr(profile || 'default')}`,
        limitUptime ? `limit-uptime=${mt.rosStr(limitUptime)}` : '',
        limitBytes ? `limit-bytes-total=${mt.rosStr(limitBytes)}` : '',
        comment ? `comment=${mt.rosStr(comment)}` : '',
      ].filter(Boolean);
      const out = await mt.exec(device, parts.join(' '));
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
        throw new Error(`RouterOS error: ${out.stdout}`);
      }
      created.push({ username: code, password: code, profile, limitUptime, limitBytes });
    }
  } else {
    if (!username) throw new Error('Username wajib diisi');
    const parts = [
      '/ip hotspot user add',
      `name=${mt.rosStr(username)}`,
      `password=${mt.rosStr(password || '')}`,
      `profile=${mt.rosStr(profile || 'default')}`,
      limitUptime ? `limit-uptime=${mt.rosStr(limitUptime)}` : '',
      limitBytes ? `limit-bytes-total=${mt.rosStr(limitBytes)}` : '',
      comment ? `comment=${mt.rosStr(comment)}` : '',
    ].filter(Boolean);
    const out = await mt.exec(device, parts.join(' '));
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
      throw new Error(`RouterOS error: ${out.stdout}`);
    }
    created.push({ username, password, profile, limitUptime, limitBytes });
  }
  return { ok: true, created };
}

async function topupUser(device, { name, currentLimitUptime = '', addUptime = '1h', resetCounters = false }) {
  if (!name) throw new Error('Username wajib diisi');
  const cmds = [];
  if (resetCounters) {
    cmds.push(`/ip hotspot user reset-counters [find name=${mt.rosStr(name)}]`);
  }
  if (addUptime) {
    const newSec = parseDurationSec(currentLimitUptime) + parseDurationSec(addUptime);
    if (newSec > 0) {
      cmds.push(`/ip hotspot user set [find name=${mt.rosStr(name)}] limit-uptime=${mt.rosStr(formatDuration(newSec))}`);
    }
  }
  for (const cmd of cmds) {
    await mt.exec(device, cmd);
  }
  return { ok: true };
}

async function editUser(device, { originalName, name, password = '', profile = 'default', limitUptime = '', limitBytes = '', comment = '', disabled = false }) {
  if (!originalName) throw new Error('originalName wajib diisi');
  const parts = [
    `name=${mt.rosStr(name || originalName)}`,
    password !== undefined ? `password=${mt.rosStr(password)}` : '',
    `profile=${mt.rosStr(profile || 'default')}`,
    limitUptime ? `limit-uptime=${mt.rosStr(limitUptime)}` : 'limit-uptime=0s',
    limitBytes ? `limit-bytes-total=${mt.rosStr(limitBytes)}` : 'limit-bytes-total=0',
    `comment=${mt.rosStr(comment)}`,
    `disabled=${disabled ? 'yes' : 'no'}`,
  ].filter(Boolean);
  const cmd = `/ip hotspot user set [find name=${mt.rosStr(originalName)}] ${parts.join(' ')}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function toggleUser(device, name, disabled) {
  const cmd = `/ip hotspot user set [find name=${mt.rosStr(name)}] disabled=${disabled ? 'yes' : 'no'}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function deleteUser(device, name) {
  const cmd = `/ip hotspot user remove [find name=${mt.rosStr(name)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function kickActive(device, { user, address }) {
  const findExpr = address
    ? `[find address=${mt.rosStr(address)}]`
    : `[find user=${mt.rosStr(user)}]`;
  const cmd = `/ip hotspot active remove ${findExpr}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

module.exports = {
  getHotspotState,
  setupServer,
  saveProfile,
  deleteProfile,
  createUsers,
  editUser,
  topupUser,
  toggleUser,
  deleteUser,
  kickActive,
};
