const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const FILES = {
  devices: path.join(DATA_DIR, 'devices.json'),
  audit: path.join(DATA_DIR, 'audit.json'),
  metrics: path.join(DATA_DIR, 'metrics.json'),
  profiles: path.join(DATA_DIR, 'capsman_profiles.json'),
  settings: path.join(DATA_DIR, 'settings.json'),
};

function readJSON(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

const DEFAULT_DEVICES = [
  {
    id: 'gw-lab-d',
    name: 'Router Gateway Lab D',
    host: process.env.DEFAULT_GW_HOST || '192.168.100.1',
    port: Number(process.env.DEFAULT_GW_PORT || 10246),
    username: process.env.DEFAULT_GW_USER || 'riel',
    password: process.env.DEFAULT_GW_PASS || 'changeme',
    role: 'gateway',
    site: 'Lab D UKDW',
    board: 'CCR2004-16G-2S+',
    version: '7.24.7',
    mac: '',
    status: 'unknown',
    lastSeen: null,
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_SETTINGS = {
  defaultAdoptUser: process.env.DEFAULT_ADOPT_USER || 'ukdw',
  defaultAdoptPass: process.env.DEFAULT_ADOPT_PASS || 'ukdw',
  defaultAdoptPort: 22,
  pollIntervalMs: 5000,
  siteName: 'UKDW Enterprise Network',
};

let devices = readJSON(FILES.devices, null);
if (!Array.isArray(devices) || devices.length === 0) {
  devices = DEFAULT_DEVICES;
  writeJSON(FILES.devices, devices);
}

let audit = readJSON(FILES.audit, []);
let metrics = readJSON(FILES.metrics, {});
let profiles = readJSON(FILES.profiles, []);
let settings = { ...DEFAULT_SETTINGS, ...readJSON(FILES.settings, {}) };

function getDevices() {
  return devices;
}

function getDevice(id) {
  return devices.find((d) => d.id === id) || null;
}

function saveDevices() {
  writeJSON(FILES.devices, devices);
}

function addDevice(input) {
  const existing = devices.find((d) => d.host === input.host && Number(d.port || 22) === Number(input.port || 22));
  if (existing) {
    Object.assign(existing, {
      name: input.name || existing.name,
      username: input.username || existing.username,
      password: input.password !== undefined && input.password !== '' ? input.password : existing.password,
      role: input.role || existing.role,
      site: input.site || existing.site,
      board: input.board || existing.board,
      version: input.version || existing.version,
      mac: input.mac || existing.mac,
    });
    saveDevices();
    return existing;
  }
  const dev = {
    id: input.id || 'rb-' + crypto.randomBytes(4).toString('hex'),
    name: input.name || input.host,
    host: input.host,
    port: Number(input.port || 22),
    username: input.username || settings.defaultAdoptUser,
    password: input.password !== undefined ? input.password : settings.defaultAdoptPass,
    role: input.role || 'router',
    site: input.site || settings.siteName,
    board: input.board || 'MikroTik RB',
    version: input.version || '',
    mac: input.mac || '',
    status: 'unknown',
    lastSeen: null,
    createdAt: new Date().toISOString(),
  };
  devices.push(dev);
  saveDevices();
  return dev;
}

function updateDevice(id, patch) {
  const dev = getDevice(id);
  if (!dev) return null;
  const allowed = ['name', 'host', 'port', 'username', 'password', 'role', 'site', 'board', 'version', 'mac', 'status', 'lastSeen', 'uptime', 'cpuLoad', 'memUsedPct', 'capsmanMode'];
  for (const k of allowed) {
    if (patch[k] !== undefined) {
      if (k === 'password' && patch[k] === '') continue;
      dev[k] = k === 'port' ? Number(patch[k]) : patch[k];
    }
  }
  saveDevices();
  return dev;
}

function removeDevice(id) {
  const idx = devices.findIndex((d) => d.id === id);
  if (idx === -1) return false;
  devices.splice(idx, 1);
  saveDevices();
  return true;
}

function sanitizeDevice(d) {
  if (!d) return null;
  const { password, ...rest } = d;
  return { ...rest, hasPassword: Boolean(password) };
}

function addAudit(entry) {
  const rec = {
    id: crypto.randomBytes(5).toString('hex'),
    timestamp: new Date().toISOString(),
    user: entry.user || 'admin',
    deviceId: entry.deviceId || null,
    deviceName: entry.deviceName || '',
    module: entry.module || 'system',
    action: entry.action || '',
    command: entry.command || '',
    status: entry.status || 'success',
    detail: entry.detail || '',
  };
  audit.unshift(rec);
  if (audit.length > 500) audit = audit.slice(0, 500);
  writeJSON(FILES.audit, audit);
  return rec;
}

function getAudit(limit = 100) {
  return audit.slice(0, limit);
}

let metricsDirty = false;
function pushMetric(deviceId, point) {
  if (!metrics[deviceId]) metrics[deviceId] = [];
  metrics[deviceId].push(point);
  // Keep last 720 samples (~1 hour at 5s interval)
  if (metrics[deviceId].length > 720) {
    metrics[deviceId] = metrics[deviceId].slice(-720);
  }
  metricsDirty = true;
}

function getMetrics(deviceId, limit = 120) {
  const arr = metrics[deviceId] || [];
  return arr.slice(-limit);
}

setInterval(() => {
  if (metricsDirty) {
    try {
      writeJSON(FILES.metrics, metrics);
      metricsDirty = false;
    } catch {}
  }
}, 30000);

function getProfiles() {
  return profiles;
}

function saveProfile(profile) {
  const id = profile.id || 'prof-' + crypto.randomBytes(4).toString('hex');
  const idx = profiles.findIndex((p) => p.id === id);
  const rec = { ...profile, id, updatedAt: new Date().toISOString() };
  if (idx >= 0) profiles[idx] = rec;
  else profiles.unshift(rec);
  writeJSON(FILES.profiles, profiles);
  return rec;
}

function deleteProfile(id) {
  profiles = profiles.filter((p) => p.id !== id);
  writeJSON(FILES.profiles, profiles);
}

function getSettings() {
  return settings;
}

function updateSettings(patch) {
  settings = { ...settings, ...patch };
  writeJSON(FILES.settings, settings);
  return settings;
}

// ==================== MULTI-USER RBAC & PER-SITE ACCESS ====================
const USERS_FILE = path.join(DATA_DIR, 'users.json');
function hashPassword(pass, salt) {
  const s = salt || crypto.randomBytes(8).toString('hex');
  const hash = crypto.createHash('sha256').update(`${s}:${pass}`).digest('hex');
  return `${s}:${hash}`;
}
function verifyPassword(pass, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.createHash('sha256').update(`${salt}:${pass}`).digest('hex');
  return actual === expected;
}

let users = readJSON(USERS_FILE, null);
if (!Array.isArray(users) || users.length === 0) {
  const defUser = process.env.ADMIN_USER || 'ukdw';
  const defPass = process.env.ADMIN_PASS || 'ukdw';
  users = [
    {
      username: defUser,
      passwordHash: hashPassword(defPass),
      role: 'superadmin',
      sites: ['*'],
      fullName: 'Super Administrator',
      enabled: true,
      createdAt: new Date().toISOString(),
    },
  ];
  writeJSON(USERS_FILE, users);
}

function sanitizeUser(u) {
  if (!u) return null;
  const { passwordHash, ...rest } = u;
  return rest;
}

function getUsers() {
  return users.map(sanitizeUser);
}

function authenticateUser(username, password) {
  const u = users.find((x) => x.username === username && x.enabled !== false);
  if (!u) return null;
  if (!verifyPassword(password, u.passwordHash)) return null;
  return sanitizeUser(u);
}

function upsertUser({ username, password, role = 'site_admin', sites = ['*'], fullName = '', enabled = true }) {
  const cleanName = String(username || '').trim().toLowerCase();
  if (!cleanName) throw new Error('Username wajib diisi');
  const validRoles = ['superadmin', 'site_admin', 'operator', 'viewer'];
  const cleanRole = validRoles.includes(role) ? role : 'site_admin';
  const cleanSites = cleanRole === 'superadmin'
    ? ['*']
    : (Array.isArray(sites) ? sites : String(sites || '').split(',')).map((s) => s.trim()).filter(Boolean);
  if (cleanRole !== 'superadmin' && cleanSites.length === 0) {
    throw new Error('Minimal 1 Site harus dipilih untuk role non-superadmin');
  }

  const idx = users.findIndex((u) => u.username === cleanName);
  if (idx >= 0) {
    users[idx] = {
      ...users[idx],
      role: cleanRole,
      sites: cleanSites,
      fullName: fullName || users[idx].fullName,
      enabled: enabled !== false,
      ...(password ? { passwordHash: hashPassword(password) } : {}),
      updatedAt: new Date().toISOString(),
    };
  } else {
    if (!password) throw new Error('Password wajib diisi untuk user baru');
    users.push({
      username: cleanName,
      passwordHash: hashPassword(password),
      role: cleanRole,
      sites: cleanSites,
      fullName: fullName || cleanName,
      enabled: enabled !== false,
      createdAt: new Date().toISOString(),
    });
  }
  writeJSON(USERS_FILE, users);
  return sanitizeUser(users.find((u) => u.username === cleanName));
}

function deleteUser(username) {
  const superadmins = users.filter((u) => u.role === 'superadmin' && u.username !== username);
  const target = users.find((u) => u.username === username);
  if (!target) return false;
  if (target.role === 'superadmin' && superadmins.length === 0) {
    throw new Error('Tidak bisa menghapus superadmin terakhir');
  }
  users = users.filter((u) => u.username !== username);
  writeJSON(USERS_FILE, users);
  return true;
}

function canAccessSite(user, siteName) {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  const allowed = user.sites || [];
  if (allowed.includes('*')) return true;
  return allowed.includes(siteName || 'Default Site');
}

module.exports = {
  getDevices,
  getDevice,
  addDevice,
  updateDevice,
  removeDevice,
  sanitizeDevice,
  addAudit,
  getAudit,
  pushMetric,
  getMetrics,
  getProfiles,
  saveProfile,
  deleteProfile,
  getSettings,
  updateSettings,
  getUsers,
  authenticateUser,
  upsertUser,
  deleteUser,
  canAccessSite,
};
