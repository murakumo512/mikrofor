const express = require('express');
const QRCode = require('qrcode');
const crypto = require('crypto');
const store = require('./store');
const mt = require('./mikrotik');
const capsman = require('./capsman');
const firewall = require('./firewall');
const forti = require('./forti');
const ids = require('./ids');
const syslog = require('./syslog');
const pbr = require('./pbr');
const hotspot = require('./hotspot');
const fortiExtras = require('./forti_extras');
const bridge = require('./bridge');
const sdwan = require('./sdwan');
const security = require('./security');

const ADMIN_USER = process.env.ADMIN_USER || 'ukdw';
const ADMIN_PASS = process.env.ADMIN_PASS || 'ukdw';

const sensitiveRateLimiter = security.createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Terlalu banyak aksi sensitif. Tunggu sebentar sebelum mencoba lagi.',
});

function authMiddleware(req, res, next) {
  if (req.path === '/auth/login' || req.path === '/auth/logout' || req.path === '/health' || req.path === '/brand') return next();
  const token = security.extractToken(req);
  const user = security.verifyToken(token);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  req.user = user;
  return next();
}

function getDevOr404(req, res) {
  const dev = store.getDevice(req.params.id);
  if (!dev) {
    res.status(404).json({ error: 'Device not found' });
    return null;
  }
  if (req.user && !store.canAccessSite(req.user, dev.site)) {
    res.status(403).json({ error: `Akses ditolak: akun Anda tidak memiliki izin untuk site "${dev.site || 'Default Site'}"` });
    return null;
  }
  return dev;
}

function routerErr(res, err) {
  const msg = err && err.message ? err.message : String(err);
  res.status(502).json({ error: msg });
}

function createRouter() {
  const router = express.Router();

  // Healthcheck (unauthenticated)
  router.get('/health', (req, res) => {
    res.json({ ok: true, service: 'mikrofi-enterprise-controller', time: new Date().toISOString() });
  });

  // Public branding info (for login page & browser title)
  router.get('/brand', (req, res) => {
    const s = store.getSettings() || {};
    res.json({
      brandName: s.brandName || 'Network Console',
      brandSub: s.brandSub !== undefined ? s.brandSub : 'MikroTik Controller',
    });
  });

  // Login (Multi-User RBAC + Per-Site Access + Brute-Force Lockout + HttpOnly Cookie)
  router.post('/auth/login', (req, res) => {
    const lock = security.checkLoginLockout(req);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retrySec));
      const mins = Math.max(1, Math.ceil(lock.retrySec / 60));
      return res.status(429).json({ error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.` });
    }

    const { username, password } = req.body || {};
    const normUser = String(username || '').trim().toLowerCase();
    const passStr = String(password || '');
    let user = store.authenticateUser(normUser, passStr);
    if (!user && normUser === ADMIN_USER.toLowerCase() && passStr === ADMIN_PASS) {
      user = { username: normUser, role: 'superadmin', sites: ['*'], fullName: 'Super Administrator' };
    }
    if (user) {
      security.clearLoginFailures(req);
      const payload = { username: user.username, role: user.role, sites: user.sites || ['*'], fullName: user.fullName || user.username };
      const token = security.signToken(payload, '7d');
      security.setSessionCookie(req, res, token);
      store.addAudit({ user: user.username, module: 'auth', action: 'login', detail: `IP: ${security.getClientIp(req)} | Role: ${user.role} | Sites: ${(user.sites || ['*']).join(',')}` });
      return res.json({ ok: true, user: payload });
    }

    const fail = security.recordLoginFailure(req);
    store.addAudit({ user: normUser || 'unknown', module: 'auth', action: 'login_failed', detail: `IP: ${security.getClientIp(req)} | Remaining: ${fail.remaining}` });
    return res.status(401).json({
      error: fail.locked
        ? 'Username atau password salah. Akun/IP dikunci sementara selama 15 menit.'
        : `Username atau password salah (${fail.remaining} percobaan tersisa)`,
    });
  });

  // Logout (clears HttpOnly session cookie)
  router.post('/auth/logout', (req, res) => {
    security.clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.use(authMiddleware);

  // Read-only enforcement for Viewer role
  router.use((req, res, next) => {
    if (req.user?.role === 'viewer' && req.method !== 'GET') {
      return res.status(403).json({ error: 'Role Viewer (Read-Only) tidak diizinkan mengubah konfigurasi' });
    }
    return next();
  });

  router.get('/auth/me', (req, res) => {
    res.json({ user: req.user, settings: store.getSettings() });
  });

  router.put('/settings', security.requireRole('superadmin'), (req, res) => {
    const updated = store.updateSettings(req.body || {});
    res.json(updated);
  });

  // ==================== ADMIN USERS & ROLES (SUPERADMIN ONLY) ====================
  router.get('/users', (req, res) => {
    if (req.user?.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat mengelola users' });
    const allSites = Array.from(new Set(store.getDevices().map((d) => d.site || 'Default Site')));
    res.json({ users: store.getUsers(), sites: allSites });
  });

  router.post('/users', (req, res) => {
    if (req.user?.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat mengelola users' });
    try {
      const u = store.upsertUser(req.body || {});
      store.addAudit({ user: req.user.username, module: 'users', action: 'upsert_user', detail: `${u.username} (${u.role}) -> ${(u.sites || []).join(',')}` });
      res.json({ ok: true, user: u });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/users/:username', (req, res) => {
    if (req.user?.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat menghapus users' });
    try {
      store.deleteUser(req.params.username);
      store.addAudit({ user: req.user.username, module: 'users', action: 'delete_user', detail: req.params.username });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ==================== DEVICES & ADOPTION ====================
  router.get('/devices', (req, res) => {
    const filtered = store.getDevices().filter((d) => store.canAccessSite(req.user, d.site));
    res.json(filtered.map(store.sanitizeDevice));
  });

  router.post('/devices', security.requireRole('superadmin', 'site_admin'), async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.host) return res.status(400).json({ error: 'Host/IP wajib diisi' });
      if (!store.canAccessSite(req.user, body.site)) {
        return res.status(403).json({ error: `Akses ditolak: Anda tidak memiliki izin menambah device ke site "${body.site || 'Default Site'}"` });
      }
      const dev = store.addDevice(body);
      let probe = null;
      try {
        probe = await mt.probeDevice(dev);
        store.updateDevice(dev.id, {
          name: body.name || probe.identity,
          board: probe.board,
          version: probe.version,
          uptime: probe.uptime,
          cpuLoad: probe.cpuLoad,
          memUsedPct: probe.memUsedPct,
          capsmanMode: probe.capsmanMode,
          status: 'online',
          lastSeen: new Date().toISOString(),
        });
      } catch (e) {
        store.updateDevice(dev.id, { status: 'offline' });
      }
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'devices',
        action: 'add_device',
        detail: `${dev.host}:${dev.port}`,
      });
      res.json({ device: store.sanitizeDevice(store.getDevice(dev.id)), probe });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id', security.requireRole('superadmin', 'site_admin'), (req, res) => {
    const existing = getDevOr404(req, res);
    if (!existing) return;
    const body = req.body || {};
    if (body.site && !store.canAccessSite(req.user, body.site)) {
      return res.status(403).json({ error: `Akses ditolak untuk site "${body.site}"` });
    }
    const dev = store.updateDevice(existing.id, body);
    mt.closePool(dev);
    res.json(store.sanitizeDevice(dev));
  });

  router.delete('/devices/:id', security.requireRole('superadmin', 'site_admin'), (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    mt.closePool(dev);
    store.removeDevice(dev.id);
    store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'devices', action: 'delete_device' });
    res.json({ ok: true });
  });

  router.post('/devices/:id/probe', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const probe = await mt.probeDevice(dev);
      store.updateDevice(dev.id, {
        board: probe.board,
        version: probe.version,
        uptime: probe.uptime,
        cpuLoad: probe.cpuLoad,
        memUsedPct: probe.memUsedPct,
        capsmanMode: probe.capsmanMode,
        status: 'online',
        lastSeen: new Date().toISOString(),
      });
      res.json({ ok: true, probe, device: store.sanitizeDevice(store.getDevice(dev.id)) });
    } catch (err) {
      store.updateDevice(dev.id, { status: 'offline' });
      routerErr(res, err);
    }
  });

  // MNDP / Neighbor Discovery (UniFi-style pending adoption list)
  router.get('/devices/:id/discover', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const { stdout } = await mt.exec(dev, '/ip neighbor print terse');
      const neighbors = mt.parseTerse(stdout);
      const existingHosts = new Set(store.getDevices().map((d) => d.host));
      const discovered = neighbors
        .filter((n) => (n.platform || '').toLowerCase().includes('mikrotik') || n.board)
        .map((n) => ({
          identity: n.identity || n.address4 || n.address || 'MikroTik',
          ip: n.address4 || n.address || '',
          mac: n['mac-address'] || '',
          board: n.board || 'MikroTik RB',
          version: n.version || '',
          interface: n.interface || '',
          uptime: n.uptime || '',
          running: n.running || '',
          adopted: existingHosts.has(n.address4 || n.address || ''),
        }));
      res.json({ discovered, defaults: store.getSettings() });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // Bulk or Single Adopt from Discovery
  router.post('/devices/adopt', async (req, res) => {
    const { items = [], username, password, port = 22, role = 'router' } = req.body || {};
    const settings = store.getSettings();
    const u = username || settings.defaultAdoptUser;
    const p = password !== undefined ? password : settings.defaultAdoptPass;
    const results = [];

    for (const item of items) {
      if (!item.ip) continue;
      const dev = store.addDevice({
        name: item.identity || item.ip,
        host: item.ip,
        port: Number(port || 22),
        username: u,
        password: p,
        role: item.role || role,
        board: item.board || 'MikroTik RB',
        version: item.version || '',
        mac: item.mac || '',
      });
      try {
        const probe = await mt.probeDevice(dev);
        store.updateDevice(dev.id, {
          name: probe.identity || dev.name,
          board: probe.board,
          version: probe.version,
          uptime: probe.uptime,
          cpuLoad: probe.cpuLoad,
          memUsedPct: probe.memUsedPct,
          capsmanMode: probe.capsmanMode,
          status: 'online',
          lastSeen: new Date().toISOString(),
        });
        results.push({ ip: item.ip, ok: true, device: store.sanitizeDevice(store.getDevice(dev.id)) });
      } catch (e) {
        store.updateDevice(dev.id, { status: 'offline' });
        results.push({ ip: item.ip, ok: false, error: e.message, device: store.sanitizeDevice(store.getDevice(dev.id)) });
      }
    }
    store.addAudit({
      user: req.user.username,
      module: 'devices',
      action: 'adopt_devices',
      detail: `Adopted ${results.length} device(s)`,
    });
    res.json({ results });
  });

  // ==================== OVERVIEW, INTERFACES, METRICS & TOPOLOGY ====================
  router.get('/devices/:id/overview', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const probe = await mt.probeDevice(dev);
      const [interfaces, { stdout }] = await Promise.all([
        mt.getInterfacesWithStats(dev),
        mt.exec(
          dev,
          [
            '/ip address print terse',
            ':put "---LEASE---"; /ip dhcp-server lease print terse',
            ':put "---NEIGH---"; /ip neighbor print terse',
            ':put "---CLOCK---"; /system clock print',
          ].join('; ')
        ),
      ]);
      const [addrPart, rest2 = ''] = stdout.split('---LEASE---');
      const [leasePart, rest3 = ''] = rest2.split('---NEIGH---');
      const [neighPart, clockPart = ''] = rest3.split('---CLOCK---');

      const addresses = mt.parseTerse(addrPart);
      const leases = mt.parseTerse(leasePart);
      const neighbors = mt.parseTerse(neighPart);
      const clock = mt.parseKeyValue(clockPart);

      store.updateDevice(dev.id, {
        board: probe.board,
        version: probe.version,
        uptime: probe.uptime,
        cpuLoad: probe.cpuLoad,
        memUsedPct: probe.memUsedPct,
        capsmanMode: probe.capsmanMode,
        status: 'online',
        lastSeen: new Date().toISOString(),
      });

      res.json({
        probe,
        clock,
        interfaces,
        addresses,
        leaseCount: leases.length,
        boundLeaseCount: leases.filter((l) => l.status === 'bound').length,
        neighborCount: neighbors.length,
        metrics: store.getMetrics(dev.id, 120),
      });
    } catch (err) {
      store.updateDevice(dev.id, { status: 'offline' });
      routerErr(res, err);
    }
  });

  router.get('/devices/:id/metrics', (req, res) => {
    const limit = Number(req.query.limit || 120);
    res.json(store.getMetrics(req.params.id, limit));
  });

  router.get('/devices/:id/interfaces', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const [interfaces, { stdout }] = await Promise.all([
        mt.getInterfacesWithStats(dev),
        mt.exec(dev, '/interface bridge print terse; :put "---ETH---"; /interface ethernet print terse'),
      ]);
      const [brPart, ethPart = ''] = stdout.split('---ETH---');
      res.json({
        interfaces,
        bridges: mt.parseTerse(brPart),
        ethernet: mt.parseTerse(ethPart),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/interfaces/:name', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { comment, mtu, disabled } = req.body || {};
    const parts = [];
    if (comment !== undefined) parts.push(`comment=${mt.rosStr(comment)}`);
    if (mtu !== undefined && String(mtu).trim() !== '') parts.push(`mtu=${mt.rosStr(String(mtu).trim())}`);
    if (disabled !== undefined) parts.push(`disabled=${disabled ? 'yes' : 'no'}`);
    if (parts.length === 0) return res.status(400).json({ error: 'Tidak ada field yang diubah' });
    const cmd = `/interface set [find name=${mt.rosStr(req.params.name)}] ${parts.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'interface', action: 'edit', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/interfaces/:name/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { disabled } = req.body || {};
    const cmd = `/interface set [find name=${mt.rosStr(req.params.name)}] disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'interface', action: disabled ? 'disable' : 'enable', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.get('/devices/:id/topology', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const probe = await mt.probeDevice(dev);
      const { stdout } = await mt.exec(
        dev,
        [
          '/ip neighbor print terse',
          ':put "---LEASE---"; /ip dhcp-server lease print terse',
          ':put "---CAP---"; /caps-man remote-cap print terse',
          ':put "---WCAP---"; /interface/wifi/capsman/remote-cap print terse',
        ].join('; ')
      );
      const parts = stdout.split(/---(?:LEASE|CAP|WCAP)---/);
      const neighbors = mt.parseTerse(parts[0]);
      const leases = mt.parseTerse(parts[1]).filter((l) => l.status === 'bound');
      const legacyCaps = mt.parseTerse(parts[2]);
      const wifiCaps = mt.parseTerse(parts[3]);

      res.json({
        root: {
          id: dev.id,
          name: probe.identity || dev.name,
          board: probe.board,
          version: probe.version,
          host: dev.host,
          role: dev.role,
          cpuLoad: probe.cpuLoad,
          memUsedPct: probe.memUsedPct,
        },
        neighbors,
        remoteCaps: [...legacyCaps, ...wifiCaps],
        leases: leases.slice(0, 60),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== BRIDGE & CISCO-STYLE SWITCHPORT VLAN ====================
  router.get('/devices/:id/bridge', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.getBridgeState(dev)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/bridge', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await bridge.createBridge(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'bridge', action: 'add_bridge', command: out.cmd });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/bridge/vlan-filtering', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await bridge.toggleBridgeVlanFiltering(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'bridge', action: 'toggle_vlan_filtering', command: out.cmd });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/bridge', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.deleteBridge(dev, req.body?.name)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/bridge/vlan-svi', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await bridge.createVlanSvi(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'bridge', action: 'add_vlan_svi', command: (out.cmds || []).join('; ') });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/bridge/vlan-svi', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.deleteVlanSvi(dev, req.body?.name)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/bridge/switchport', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await bridge.configureSwitchport(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'bridge', action: 'switchport', command: (out.cmds || []).join('; ') });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/bridge/port', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.deleteBridgePort(dev, req.body?.interface)); } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/bridge/vlan', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.deleteBridgeVlan(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/bridge', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.editBridge(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/bridge/vlan-svi', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.editVlanSvi(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/bridge/vlan', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await bridge.editBridgeVlan(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  // ==================== SD-WAN (WIREGUARD OVERLAY & HUB-AND-SPOKE) ====================
  router.get('/devices/:id/sdwan', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await sdwan.getSdwanState(dev)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/sdwan/hub-spoke', async (req, res) => {
    const hub = getDevOr404(req, res);
    if (!hub) return;
    const { spokeDeviceId, ...opts } = req.body || {};
    let spoke = null;
    if (spokeDeviceId && spokeDeviceId !== 'manual') {
      spoke = store.getDevice(spokeDeviceId);
      if (!spoke) return res.status(404).json({ error: 'Spoke device not found' });
      if (!store.canAccessSite(req.user, spoke.site)) return res.status(403).json({ error: 'Akses ditolak ke Spoke device' });
    }
    try {
      const result = await sdwan.deployHubSpoke(hub, spoke, opts);
      store.addAudit({ user: req.user.username, deviceId: hub.id, deviceName: hub.name, module: 'sdwan', action: 'hub_spoke', detail: `${result.tunnelName} (${spoke ? spoke.name : 'manual'})` });
      res.json(result);
    } catch (err) { routerErr(res, err); }
  });

  // ==================== PORT / BRIDGE / VLAN CONFIG ====================
  router.get('/devices/:id/network-config', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const cmd = [
        '/interface print terse',
        ':put "---ETH---"',
        '/interface ethernet print terse',
        ':put "---BR---"',
        '/interface bridge print terse',
        ':put "---BRP---"',
        '/interface bridge port print terse',
        ':put "---BRV---"',
        '/interface bridge vlan print terse',
        ':put "---VLAN---"',
        '/interface vlan print terse',
        ':put "---ADDR---"',
        '/ip address print terse',
        ':put "---DHCP---"',
        '/ip dhcp-server print terse',
      ].join('; ');
      const { stdout } = await mt.exec(dev, cmd);
      const splitPart = (str, marker) => {
        const idx = str.indexOf(marker);
        if (idx === -1) return [str, ''];
        return [str.slice(0, idx), str.slice(idx + marker.length)];
      };
      const [ifPart, r1] = splitPart(stdout, '---ETH---');
      const [ethPart, r2] = splitPart(r1, '---BR---');
      const [brPart, r3] = splitPart(r2, '---BRP---');
      const [brpPart, r4] = splitPart(r3, '---BRV---');
      const [brvPart, r5] = splitPart(r4, '---VLAN---');
      const [vlanPart, r6] = splitPart(r5, '---ADDR---');
      const [addrPart, dhcpPart] = splitPart(r6, '---DHCP---');

      res.json({
        interfaces: mt.parseTerse(ifPart),
        ethernet: mt.parseTerse(ethPart),
        bridges: mt.parseTerse(brPart),
        bridgePorts: mt.parseTerse(brpPart),
        bridgeVlans: mt.parseTerse(brvPart),
        vlans: mt.parseTerse(vlanPart),
        addresses: mt.parseTerse(addrPart),
        dhcpServers: mt.parseTerse(dhcpPart),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== IP ADDRESSES & ROUTES ====================
  router.get('/devices/:id/ip/addresses', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const { stdout } = await mt.exec(
        dev,
        '/ip address print terse; :put "---IF---"; /interface print terse; :put "---RT---"; /ip route print terse'
      );
      const [addrPart, rest1 = ''] = stdout.split('---IF---');
      const [ifPart, rtPart = ''] = rest1.split('---RT---');
      res.json({
        addresses: mt.parseTerse(addrPart),
        interfaces: mt.parseTerse(ifPart).map((i) => ({ name: i.name, type: i.type, running: i.running, disabled: i.disabled })),
        routes: mt.parseTerse(rtPart),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ip/addresses', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address, interface: iface, comment = '', disabled = false } = req.body || {};
    if (!address || !iface) return res.status(400).json({ error: 'address dan interface wajib diisi' });
    const cmd = `/ip address add address=${mt.rosStr(address)} interface=${mt.rosStr(iface)} comment=${mt.rosStr(comment)} disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'add_address', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/ip/addresses/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address, interface: iface, disabled } = req.body || {};
    const cmd = `/ip address set [find where address=${mt.rosStr(address)} interface=${mt.rosStr(iface)}] disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: disabled ? 'disable_address' : 'enable_address', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/ip/addresses', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalAddress, address, interface: iface, comment = '', disabled = false } = req.body || {};
    if (!originalAddress || !address || !iface) return res.status(400).json({ error: 'originalAddress, address, dan interface wajib diisi' });
    const cmd = `/ip address set [find address=${mt.rosStr(originalAddress)}] address=${mt.rosStr(address)} interface=${mt.rosStr(iface)} comment=${mt.rosStr(comment)} disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'edit_address', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/ip/addresses', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address, interface: iface } = req.body || {};
    const cmd = `/ip address remove [find where address=${mt.rosStr(address)} interface=${mt.rosStr(iface)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'delete_address', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ip/routes', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { dstAddress = '0.0.0.0/0', gateway, distance = 1, comment = '' } = req.body || {};
    if (!gateway) return res.status(400).json({ error: 'gateway wajib diisi' });
    const cmd = `/ip route add dst-address=${mt.rosStr(dstAddress)} gateway=${mt.rosStr(gateway)} distance=${Number(distance)} comment=${mt.rosStr(comment)}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'add_route', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/ip/routes', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalDst, originalGateway, dstAddress = '0.0.0.0/0', gateway, distance = 1, comment = '', disabled = false } = req.body || {};
    if (!originalDst || !gateway) return res.status(400).json({ error: 'originalDst dan gateway wajib diisi' });
    const findExpr = originalGateway
      ? `[find dst-address=${mt.rosStr(originalDst)} gateway=${mt.rosStr(originalGateway)}]`
      : `[find dst-address=${mt.rosStr(originalDst)}]`;
    const cmd = `/ip route set ${findExpr} dst-address=${mt.rosStr(dstAddress)} gateway=${mt.rosStr(gateway)} distance=${Number(distance)} comment=${mt.rosStr(comment)} disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'edit_route', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/ip/routes', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { dstAddress, gateway } = req.body || {};
    if (!dstAddress) return res.status(400).json({ error: 'dstAddress wajib diisi' });
    const findExpr = gateway
      ? `[find dst-address=${mt.rosStr(dstAddress)} gateway=${mt.rosStr(gateway)}]`
      : `[find dst-address=${mt.rosStr(dstAddress)}]`;
    const cmd = `/ip route remove ${findExpr}`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'ip', action: 'delete_route', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== VIRTUAL IPs (VIP) & TRAFFIC SHAPERS (QoS) ====================
  router.get('/devices/:id/vip', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await fortiExtras.getVips(dev)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/vip', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await fortiExtras.addVip(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'vip', action: 'add_vip', command: out.cmd });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/vip', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await fortiExtras.editVip(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/vip/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await fortiExtras.toggleVip(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/vip', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await fortiExtras.deleteVip(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.get('/devices/:id/shapers', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await fortiExtras.getShapers(dev)); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/shapers', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const out = await fortiExtras.saveShaper(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'qos', action: 'save_shaper', command: out.cmd });
      res.json(out);
    } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/shapers/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, disabled } = req.body || {};
    try { res.json(await fortiExtras.toggleShaper(dev, name, !!disabled)); } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/shapers', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    try { res.json(await fortiExtras.deleteShaper(dev, name)); } catch (err) { routerErr(res, err); }
  });

  // ==================== HOTSPOT, BILLING & SESSIONS ====================
  router.get('/devices/:id/hotspot', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      res.json(await hotspot.getHotspotState(dev));
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/hotspot/server', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await hotspot.setupServer(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'hotspot', action: 'setup_server', command: (result.cmds || []).join('; ') });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/hotspot/profile', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await hotspot.saveProfile(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'hotspot', action: 'save_profile', command: result.cmd });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/hotspot/profile', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name wajib diisi' });
    try {
      res.json(await hotspot.deleteProfile(dev, name));
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/hotspot/users', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await hotspot.createUsers(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'hotspot', action: 'create_users', detail: `${result.created.length} user/voucher` });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/hotspot/users', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await hotspot.editUser(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.post('/devices/:id/hotspot/users/topup', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await hotspot.topupUser(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'hotspot', action: 'topup_user', detail: req.body?.name });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/hotspot/users/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, disabled } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name wajib diisi' });
    try {
      res.json(await hotspot.toggleUser(dev, name, !!disabled));
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/hotspot/users', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name wajib diisi' });
    try {
      res.json(await hotspot.deleteUser(dev, name));
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/hotspot/kick', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      res.json(await hotspot.kickActive(dev, req.body || {}));
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== PBR, FAILOVER & LOAD BALANCING ====================
  router.get('/devices/:id/pbr', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      res.json(await pbr.getPbrState(dev));
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/pbr/steer', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await pbr.addSteeringRule(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'steer', command: (result.cmds || []).join('; ') });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/pbr/failover', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await pbr.setupFailover(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'failover', command: (result.cmds || []).join('; ') });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/pbr/loadbalance', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await pbr.setupLoadBalance(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'loadbalance', command: (result.cmds || []).join('; ') });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/pbr/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { id, disabled } = req.body || {};
    if (!id) return res.status(400).json({ error: 'id wajib diisi' });
    try {
      const result = await pbr.togglePbrGroup(dev, id, !!disabled);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: disabled ? 'disable' : 'enable', detail: id });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/pbr', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'id wajib diisi' });
    try {
      const result = await pbr.deletePbrGroup(dev, id);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'delete', detail: id });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/pbr/netwatch', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await pbr.addNetwatch(dev, req.body || {});
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'add_netwatch', command: result.cmd });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/pbr/netwatch', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try { res.json(await pbr.editNetwatch(dev, req.body || {})); } catch (err) { routerErr(res, err); }
  });

  router.put('/devices/:id/pbr/netwatch/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { host, disabled } = req.body || {};
    if (!host) return res.status(400).json({ error: 'host wajib diisi' });
    try {
      const result = await pbr.toggleNetwatch(dev, host, !!disabled);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: disabled ? 'disable_netwatch' : 'enable_netwatch', detail: host });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/pbr/netwatch', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { host } = req.body || {};
    if (!host) return res.status(400).json({ error: 'host wajib diisi' });
    try {
      const result = await pbr.deleteNetwatch(dev, host);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'pbr', action: 'delete_netwatch', detail: host });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== DHCP SERVER, POOLS, NETWORKS & LEASES ====================
  router.get('/devices/:id/dhcp', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const { stdout } = await mt.exec(
        dev,
        [
          '/ip dhcp-server print terse',
          ':put "---NET---"; /ip dhcp-server network print terse',
          ':put "---POOL---"; /ip pool print terse',
          ':put "---LEASE---"; /ip dhcp-server lease print terse',
          ':put "---IF---"; /interface print terse',
        ].join('; ')
      );
      const parts = stdout.split(/---(?:NET|POOL|LEASE|IF)---/);
      res.json({
        servers: mt.parseTerse(parts[0]),
        networks: mt.parseTerse(parts[1]),
        pools: mt.parseTerse(parts[2]),
        leases: mt.parseTerse(parts[3]),
        interfaces: mt.parseTerse(parts[4]).map((i) => ({ name: i.name, type: i.type })),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // One-Click UniFi-style DHCP Network Wizard (Creates Pool + Network + DHCP Server)
  router.post('/devices/:id/dhcp/wizard', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, interface: iface, network, gateway, poolRange, dnsServer = '8.8.8.8,1.1.1.1', leaseTime = '1d' } = req.body || {};
    if (!name || !iface || !network || !gateway || !poolRange) {
      return res.status(400).json({ error: 'Semua field DHCP Wizard wajib diisi' });
    }
    const poolName = `pool-${name}`;
    const cmds = [
      `/ip pool add name=${mt.rosStr(poolName)} ranges=${mt.rosStr(poolRange)}`,
      `/ip dhcp-server network add address=${mt.rosStr(network)} gateway=${mt.rosStr(gateway)} dns-server=${mt.rosStr(dnsServer)} comment=${mt.rosStr(name)}`,
      `/ip dhcp-server add name=${mt.rosStr(name)} interface=${mt.rosStr(iface)} address-pool=${mt.rosStr(poolName)} lease-time=${mt.rosStr(leaseTime)} disabled=no`,
    ];
    try {
      const results = [];
      for (const cmd of cmds) {
        const out = await mt.exec(dev, cmd);
        results.push({ cmd, out });
      }
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'dhcp_wizard', command: cmds.join('; ') });
      res.json({ ok: true, results });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dhcp/server', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalName, name, interface: iface, addressPool, leaseTime = '10m', disabled = false } = req.body || {};
    if (!originalName || !iface || !addressPool) return res.status(400).json({ error: 'originalName, interface, dan addressPool wajib diisi' });
    const cmd = `/ip dhcp-server set [find name=${mt.rosStr(originalName)}] name=${mt.rosStr(name || originalName)} interface=${mt.rosStr(iface)} address-pool=${mt.rosStr(addressPool)} lease-time=${mt.rosStr(leaseTime)} disabled=${disabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'edit_server', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dhcp/network', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalAddress, address, gateway = '', dnsServer = '', domain = '', comment = '' } = req.body || {};
    if (!originalAddress || !address) return res.status(400).json({ error: 'originalAddress dan address wajib diisi' });
    const parts = [
      `address=${mt.rosStr(address)}`,
      gateway ? `gateway=${mt.rosStr(gateway)}` : 'gateway=""',
      dnsServer ? `dns-server=${mt.rosStr(dnsServer)}` : 'dns-server=""',
      domain ? `domain=${mt.rosStr(domain)}` : 'domain=""',
      `comment=${mt.rosStr(comment)}`,
    ];
    const cmd = `/ip dhcp-server network set [find address=${mt.rosStr(originalAddress)}] ${parts.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'edit_network', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/dhcp/network', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address } = req.body || {};
    if (!address) return res.status(400).json({ error: 'address wajib diisi' });
    const cmd = `/ip dhcp-server network remove [find address=${mt.rosStr(address)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'delete_network', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dhcp/pool', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalName, name, ranges } = req.body || {};
    if (!originalName || !ranges) return res.status(400).json({ error: 'originalName dan ranges wajib diisi' });
    const cmd = `/ip pool set [find name=${mt.rosStr(originalName)}] name=${mt.rosStr(name || originalName)} ranges=${mt.rosStr(ranges)}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'edit_pool', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/dhcp/pool', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name wajib diisi' });
    const cmd = `/ip pool remove [find name=${mt.rosStr(name)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'delete_pool', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/dhcp/server', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    const cmd = `/ip dhcp-server remove [find name=${mt.rosStr(name)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'delete_server', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/dhcp/lease/make-static', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address, macAddress } = req.body || {};
    const cmd = macAddress
      ? `/ip dhcp-server lease make-static [find mac-address=${mt.rosStr(macAddress)}]`
      : `/ip dhcp-server lease make-static [find address=${mt.rosStr(address)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'make_static', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/dhcp/lease', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { address, macAddress } = req.body || {};
    const cmd = macAddress
      ? `/ip dhcp-server lease remove [find mac-address=${mt.rosStr(macAddress)}]`
      : `/ip dhcp-server lease remove [find address=${mt.rosStr(address)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dhcp', action: 'delete_lease', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== DNS ====================
  router.get('/devices/:id/dns', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const { stdout } = await mt.exec(
        dev,
        '/ip dns print; :put "---STATIC---"; /ip dns static print terse; :put "---CACHE---"; /ip dns cache print count-only; :put "---GUARD---"; /ip firewall filter print terse where comment~"\\\\[DNS-GUARD:"'
      );
      const [dnsPart, rest1 = ''] = stdout.split('---STATIC---');
      const [staticPart, rest2 = ''] = rest1.split('---CACHE---');
      const [cachePart, guardPart = ''] = rest2.split('---GUARD---');

      // Group [DNS-GUARD:<gid>] rules into structured policies
      const guardRules = mt.parseTerse(guardPart);
      const guardMap = new Map();
      for (const r of guardRules) {
        const m = (r.comment || '').match(/\[DNS-GUARD:([a-z0-9_-]+)\]\s+([^\s]+)\s*->\s*([^\s(]+)/i);
        if (!m) continue;
        const gid = m[1];
        if (!guardMap.has(gid)) {
          guardMap.set(gid, {
            id: gid,
            srcAddress: m[2],
            allowedDns: m[3],
            enabled: !r.disabled,
            strictInternet: false,
            blockDoh: false,
            ruleCount: 0,
          });
        }
        const g = guardMap.get(gid);
        g.ruleCount += 1;
        if (!r.disabled) g.enabled = true;
        if ((r.comment || '').includes('[STRICT-INET]')) g.strictInternet = true;
        if ((r.comment || '').includes('[DOH-DROP]')) g.blockDoh = true;
      }

      res.json({
        settings: mt.parseKeyValue(dnsPart),
        staticRecords: mt.parseTerse(staticPart),
        cacheCount: parseInt(cachePart.trim(), 10) || 0,
        guards: Array.from(guardMap.values()),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dns/settings', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { servers, allowRemoteRequests, cacheSize, useDohServer } = req.body || {};
    const args = [];
    if (servers !== undefined) args.push(`servers=${mt.rosStr(servers)}`);
    if (allowRemoteRequests !== undefined) args.push(`allow-remote-requests=${allowRemoteRequests ? 'yes' : 'no'}`);
    if (cacheSize) args.push(`cache-size=${mt.rosStr(cacheSize)}`);
    if (useDohServer !== undefined) args.push(`use-doh-server=${mt.rosStr(useDohServer)}`);
    const cmd = `/ip dns set ${args.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'update_settings', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/dns/static', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, address, cname, type = 'A', ttl = '1d', comment = '' } = req.body || {};
    if (!name || (!address && !cname)) return res.status(400).json({ error: 'name dan address/cname wajib diisi' });
    let cmd = `/ip dns static add name=${mt.rosStr(name)} ttl=${mt.rosStr(ttl)} comment=${mt.rosStr(comment)}`;
    if (type === 'CNAME' && cname) cmd += ` type=CNAME cname=${mt.rosStr(cname)}`;
    else cmd += ` address=${mt.rosStr(address)}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'add_static', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dns/static', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalName, name, address = '', cname = '', ttl = '1d', comment = '', disabled = false } = req.body || {};
    if (!originalName) return res.status(400).json({ error: 'originalName wajib diisi' });
    const parts = [
      `name=${mt.rosStr(name || originalName)}`,
      address ? `address=${mt.rosStr(address)}` : '',
      cname ? `cname=${mt.rosStr(cname)}` : '',
      `ttl=${mt.rosStr(ttl || '1d')}`,
      `comment=${mt.rosStr(comment)}`,
      `disabled=${disabled ? 'yes' : 'no'}`,
    ].filter(Boolean);
    const cmd = `/ip dns static set [find name=${mt.rosStr(originalName)}] ${parts.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      res.json({ ok: true, out });
    } catch (err) { routerErr(res, err); }
  });

  router.delete('/devices/:id/dns/static', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, address } = req.body || {};
    const cmd = address
      ? `/ip dns static remove [find where name=${mt.rosStr(name)} address=${mt.rosStr(address)}]`
      : `/ip dns static remove [find where name=${mt.rosStr(name)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'delete_static', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/dns/flush', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await mt.exec(dev, '/ip dns cache flush');
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'flush_cache' });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // Toggle Static DNS Record(s) (e.g. disable all during piloting/testing)
  router.put('/devices/:id/dns/static/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, all = false, disabled } = req.body || {};
    const cmd = all
      ? `/ip dns static set [find] disabled=${disabled ? 'yes' : 'no'}`
      : `/ip dns static set [find where name=${mt.rosStr(name)}] disabled=${disabled ? 'yes' : 'no'}`;
    try {
      await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: disabled ? 'disable_static' : 'enable_static', command: cmd });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // Strict Per-Subnet / Per-IP DNS Guard (Only allow DNS x.x.x.x; drop all other DNS/DoH/DoT & optional internet gate)
  router.post('/devices/:id/dns/guard', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { srcAddress, allowedDns, strictInternet = true, blockDoh = true } = req.body || {};
    if (!srcAddress || !allowedDns) {
      return res.status(400).json({ error: 'Source IP/Subnet dan Allowed DNS wajib diisi' });
    }
    const gid = crypto.randomBytes(3).toString('hex');
    const tag = `[DNS-GUARD:${gid}] ${srcAddress} -> ${allowedDns}`;
    const okList = `dns-ok-${gid}`;
    const addTop = (args) =>
      `:if ([:len [/ip firewall filter find]] > 0) do={ /ip firewall filter add ${args} place-before=[:pick [/ip firewall filter find] 0] } else={ /ip firewall filter add ${args} }`;

    // Build rules in reverse so first rule ends up at top
    const rules = [];
    if (strictInternet) {
      rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} dst-address=!192.168.0.0/16 src-address-list=!${okList} action=drop log=yes log-prefix="DNS-BYPASS-DROP:" comment=${mt.rosStr(`${tag} [STRICT-INET]`)}`);
    }
    if (blockDoh) {
      rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=tcp dst-port=443,853 dst-address-list=forti-doh-servers action=drop comment=${mt.rosStr(`${tag} [DOH-DROP]`)}`);
      rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=udp dst-port=443,853 dst-address-list=forti-doh-servers action=drop comment=${mt.rosStr(`${tag} [DOH-DROP]`)}`);
    }
    rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=tcp dst-port=853 action=drop comment=${mt.rosStr(`${tag} (Block DoT)`)}`);
    rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=udp dst-port=53 dst-address=!${mt.rosStr(allowedDns)} action=drop log=yes log-prefix="DNS-UNAUTHORIZED:" comment=${mt.rosStr(`${tag} (Block Other DNS UDP)`)}`);
    rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=tcp dst-port=53 dst-address=!${mt.rosStr(allowedDns)} action=drop log=yes log-prefix="DNS-UNAUTHORIZED:" comment=${mt.rosStr(`${tag} (Block Other DNS TCP)`)}`);
    rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=udp dst-port=53 dst-address=${mt.rosStr(allowedDns)} action=accept comment=${mt.rosStr(`${tag} (Allow DNS UDP)`)}`);
    rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=tcp dst-port=53 dst-address=${mt.rosStr(allowedDns)} action=accept comment=${mt.rosStr(`${tag} (Allow DNS TCP)`)}`);
    if (strictInternet) {
      // Mark source IP as DNS-verified when it queries allowedDns (covers both router-hosted DNS on input & external DNS on forward)
      rules.push(`chain=forward src-address=${mt.rosStr(srcAddress)} protocol=udp dst-port=53 dst-address=${mt.rosStr(allowedDns)} action=add-src-to-address-list address-list=${okList} address-list-timeout=15m comment=${mt.rosStr(`${tag} (Verify Fwd)`)}`);
      rules.push(`chain=input src-address=${mt.rosStr(srcAddress)} protocol=udp dst-port=53 dst-address=${mt.rosStr(allowedDns)} action=add-src-to-address-list address-list=${okList} address-list-timeout=15m comment=${mt.rosStr(`${tag} (Verify Input)`)}`);
    }

    try {
      if (blockDoh) {
        for (const ip of ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9', '149.112.112.112']) {
          await mt.exec(dev, `:if ([:len [/ip firewall address-list find list="forti-doh-servers" address=${mt.rosStr(ip)}]] = 0) do={ /ip firewall address-list add list="forti-doh-servers" address=${mt.rosStr(ip)} comment="Public DoH" }`);
        }
      }
      for (const r of rules) {
        await mt.exec(dev, addTop(r));
      }
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'add_dns_guard', detail: `${srcAddress} -> ${allowedDns}` });
      res.json({ ok: true, id: gid });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/dns/guard/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { id, disabled } = req.body || {};
    try {
      await mt.exec(dev, `/ip firewall filter set [find comment~${mt.rosStr(`\\[DNS-GUARD:${id}\\]`)}] disabled=${disabled ? 'yes' : 'no'}`);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: disabled ? 'disable_dns_guard' : 'enable_dns_guard', detail: id });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/dns/guard', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { id } = req.body || {};
    try {
      await mt.exec(dev, `/ip firewall filter remove [find comment~${mt.rosStr(`\\[DNS-GUARD:${id}\\]`)}]`);
      await mt.exec(dev, `/ip firewall address-list remove [find list=${mt.rosStr(`dns-ok-${id}`)}]`);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'dns', action: 'delete_dns_guard', detail: id });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== WIREGUARD VPN ====================
  router.get('/devices/:id/wireguard', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const probe = await mt.probeDevice(dev);
      if (!probe.wireguardSupported) {
        return res.json({ supported: false, version: probe.version, interfaces: [], peers: [] });
      }
      const { stdout } = await mt.exec(
        dev,
        '/interface/wireguard print terse; :put "---PEERS---"; /interface/wireguard/peers print terse; :put "---ADDR---"; /ip address print terse'
      );
      const [wgPart, rest1 = ''] = stdout.split('---PEERS---');
      const [peerPart, addrPart = ''] = rest1.split('---ADDR---');
      const addresses = mt.parseTerse(addrPart);
      const interfaces = mt.parseTerse(wgPart).map((w) => ({
        ...w,
        ipAddresses: addresses.filter((a) => a.interface === w.name).map((a) => a.address),
      }));
      res.json({
        supported: true,
        version: probe.version,
        interfaces,
        peers: mt.parseTerse(peerPart),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/wireguard/interface', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, listenPort = 51820, mtu = 1420, ipAddress = '', comment = '' } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Nama interface WireGuard wajib diisi' });
    const cmd = `/interface/wireguard add name=${mt.rosStr(name)} listen-port=${Number(listenPort)} mtu=${Number(mtu)} comment=${mt.rosStr(comment)}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      if (ipAddress) {
        await mt.exec(dev, `/ip address add address=${mt.rosStr(ipAddress)} interface=${mt.rosStr(name)} comment=${mt.rosStr(`WireGuard ${name}`)}`);
      }
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'add_interface', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/wireguard/interface', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalName, name, listenPort, mtu, comment = '', disabled = false } = req.body || {};
    if (!originalName) return res.status(400).json({ error: 'originalName wajib diisi' });
    const parts = [
      name ? `name=${mt.rosStr(name)}` : '',
      listenPort ? `listen-port=${Number(listenPort)}` : '',
      mtu ? `mtu=${Number(mtu)}` : '',
      `comment=${mt.rosStr(comment)}`,
      `disabled=${disabled ? 'yes' : 'no'}`,
    ].filter(Boolean);
    const cmd = `/interface/wireguard set [find name=${mt.rosStr(originalName)}] ${parts.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'edit_interface', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/wireguard/interface', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name } = req.body || {};
    const cmd = `/interface/wireguard remove [find name=${mt.rosStr(name)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'delete_interface', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // Add WireGuard Peer (Auto-generates client Curve25519 keypair if publicKey omitted & returns ready .conf + QR!)
  router.post('/devices/:id/wireguard/peer', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const {
      interface: iface,
      publicKey,
      allowedAddress,
      endpointHost,
      endpointPort = 51820,
      serverPublicKey = '',
      dns = '1.1.1.1',
      clientAllowedIps = '0.0.0.0/0, ::/0',
      persistentKeepalive = '25s',
      comment = '',
    } = req.body || {};
    if (!iface || !allowedAddress) return res.status(400).json({ error: 'interface dan allowedAddress wajib diisi' });

    let clientPrivKey = null;
    let peerPubKey = publicKey;
    if (!peerPubKey) {
      // Generate Curve25519 keypair natively with Node crypto!
      const { publicKey: pubObj, privateKey: privObj } = crypto.generateKeyPairSync('x25519');
      const rawPub = pubObj.export({ type: 'spki', format: 'der' }).slice(-32);
      const rawPriv = privObj.export({ type: 'pkcs8', format: 'der' }).slice(-32);
      peerPubKey = rawPub.toString('base64');
      clientPrivKey = rawPriv.toString('base64');
    }

    const cmd = `/interface/wireguard/peers add interface=${mt.rosStr(iface)} public-key=${mt.rosStr(peerPubKey)} allowed-address=${mt.rosStr(allowedAddress)} persistent-keepalive=${mt.rosStr(persistentKeepalive)} comment=${mt.rosStr(comment)}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });

      let clientConfig = null;
      let qrDataUrl = null;
      if (clientPrivKey) {
        const ep = endpointHost || dev.host;
        clientConfig = [
          `[Interface]`,
          `PrivateKey = ${clientPrivKey}`,
          `Address = ${allowedAddress}`,
          `DNS = ${dns}`,
          ``,
          `[Peer]`,
          `PublicKey = ${serverPublicKey || '<ROUTER_PUBLIC_KEY>'}`,
          `Endpoint = ${ep}:${endpointPort}`,
          `AllowedIPs = ${clientAllowedIps}`,
          `PersistentKeepalive = 25`,
        ].join('\n');
        qrDataUrl = await QRCode.toDataURL(clientConfig, { width: 240, margin: 1 });
      }

      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'add_peer', command: cmd });
      res.json({ ok: true, publicKey: peerPubKey, clientConfig, qrDataUrl });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/wireguard/peer', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { originalPublicKey, interface: iface, allowedAddress, endpointAddress = '', endpointPort = '', persistentKeepalive = '', comment = '', disabled = false } = req.body || {};
    if (!originalPublicKey) return res.status(400).json({ error: 'originalPublicKey wajib diisi' });
    const parts = [
      iface ? `interface=${mt.rosStr(iface)}` : '',
      allowedAddress ? `allowed-address=${mt.rosStr(allowedAddress)}` : '',
      `endpoint-address=${mt.rosStr(endpointAddress)}`,
      endpointPort ? `endpoint-port=${Number(endpointPort)}` : 'endpoint-port=0',
      `persistent-keepalive=${mt.rosStr(persistentKeepalive || '0s')}`,
      `comment=${mt.rosStr(comment)}`,
      `disabled=${disabled ? 'yes' : 'no'}`,
    ].filter(Boolean);
    const cmd = `/interface/wireguard/peers set [find public-key=${mt.rosStr(originalPublicKey)}] ${parts.join(' ')}`;
    try {
      const out = await mt.exec(dev, cmd);
      if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) return res.status(400).json({ error: out.stdout });
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'edit_peer', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/wireguard/peer', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { publicKey } = req.body || {};
    const cmd = `/interface/wireguard/peers remove [find public-key=${mt.rosStr(publicKey)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'wireguard', action: 'delete_peer', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== CAPSMAN ENTERPRISE ====================
  router.get('/devices/:id/capsman', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const probe = await mt.probeDevice(dev);
      const requestedMode = req.query.mode || (probe.capsmanMode === 'wifi' ? 'wifi' : 'legacy');
      const state = await capsman.getCapsmanState(dev, requestedMode);
      const { stdout: brOut } = await mt.exec(dev, '/interface bridge print terse');
      res.json({
        ...state,
        detectedMode: probe.capsmanMode,
        bridges: mt.parseTerse(brOut).map((b) => b.name).filter(Boolean),
        profiles: store.getProfiles(),
      });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/capsman/toggle-manager', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { enabled, mode = 'legacy' } = req.body || {};
    const cmd =
      mode === 'wifi'
        ? `/interface/wifi/capsman set enabled=${enabled ? 'yes' : 'no'}`
        : `/caps-man manager set enabled=${enabled ? 'yes' : 'no'}`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'capsman', action: enabled ? 'enable_manager' : 'disable_manager', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/capsman/generate-script', (req, res) => {
    const scripts = capsman.generateCapsmanScripts(req.body || {});
    res.json(scripts);
  });

  router.post('/devices/:id/capsman/deploy-controller', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const cfg = req.body || {};
      const result = await capsman.deployController(dev, cfg);
      if (cfg.saveProfile !== false) {
        store.saveProfile({ ...cfg, controllerId: dev.id, controllerName: dev.name });
      }
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'capsman',
        action: 'deploy_controller',
        detail: `SSID: ${cfg.ssid} (${cfg.mode || 'legacy'})`,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // Auto-deploy CAP config directly to one or more MikroTik APs over SSH
  router.post('/devices/:id/capsman/deploy-ap', async (req, res) => {
    const { apDeviceIds = [], adHocAp = null, controllerIp, apBridge = 'bridge' } = req.body || {};
    const targets = [];
    for (const apId of apDeviceIds) {
      const d = store.getDevice(apId);
      if (d) targets.push(d);
    }
    if (adHocAp && adHocAp.host) {
      targets.push({
        id: 'adhoc',
        name: adHocAp.name || adHocAp.host,
        host: adHocAp.host,
        port: Number(adHocAp.port || 22),
        username: adHocAp.username || store.getSettings().defaultAdoptUser,
        password: adHocAp.password !== undefined ? adHocAp.password : store.getSettings().defaultAdoptPass,
      });
    }
    if (targets.length === 0) return res.status(400).json({ error: 'Pilih minimal 1 AP target' });

    const results = [];
    for (const ap of targets) {
      try {
        const r = await capsman.deployToAp(ap, { controllerIp, apBridge });
        results.push({ id: ap.id, name: ap.name, host: ap.host, ok: true, ...r });
      } catch (e) {
        results.push({ id: ap.id, name: ap.name, host: ap.host, ok: false, error: e.message });
      }
    }
    store.addAudit({
      user: req.user.username,
      deviceId: req.params.id,
      module: 'capsman',
      action: 'deploy_ap',
      detail: `Deployed CAP config to ${results.filter((r) => r.ok).length}/${results.length} AP(s)`,
    });
    res.json({ ok: true, results });
  });

  router.delete('/devices/:id/capsman/config', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { name, mode = 'legacy' } = req.body || {};
    const cmd =
      mode === 'wifi'
        ? `/interface/wifi/provisioning remove [find master-configuration=${mt.rosStr(name)}]; /interface/wifi/configuration remove [find name=${mt.rosStr(name)}]`
        : `/caps-man provisioning remove [find master-configuration=${mt.rosStr(name)}]; /caps-man configuration remove [find name=${mt.rosStr(name)}]`;
    try {
      const out = await mt.exec(dev, cmd);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'capsman', action: 'delete_config', command: cmd });
      res.json({ ok: true, out });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== CLIENTS (UNIFIED DHCP + ARP + WIRELESS) ====================
  router.get('/devices/:id/clients', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const { stdout } = await mt.exec(
        dev,
        [
          '/ip dhcp-server lease print terse',
          ':put "---ARP---"; /ip arp print terse',
          ':put "---WREG---"; /caps-man registration-table print terse',
        ].join('; ')
      );
      const [leasePart, rest1 = ''] = stdout.split('---ARP---');
      const [arpPart, wregPart = ''] = rest1.split('---WREG---');

      const leases = mt.parseTerse(leasePart);
      const arps = mt.parseTerse(arpPart);
      const wregs = mt.parseTerse(wregPart);

      const byMac = new Map();
      for (const l of leases) {
        const mac = (l['mac-address'] || l['active-mac-address'] || '').toUpperCase();
        if (!mac) continue;
        byMac.set(mac, {
          mac,
          ip: l['active-address'] || l.address || '',
          hostname: l['host-name'] || l.comment || 'Unknown Client',
          server: l.server || '',
          status: l.status || 'waiting',
          dynamic: l.dynamic,
          expiresAfter: l['expires-after'] || '',
          interface: '',
          connectionType: 'wired',
          signal: null,
        });
      }
      for (const a of arps) {
        const mac = (a['mac-address'] || '').toUpperCase();
        if (!mac) continue;
        const existing = byMac.get(mac);
        if (existing) {
          existing.interface = a.interface || existing.interface;
          if (!existing.ip) existing.ip = a.address || '';
        } else {
          byMac.set(mac, {
            mac,
            ip: a.address || '',
            hostname: a.comment || a.address || 'ARP Host',
            server: '',
            status: a.complete === 'true' || !a.invalid ? 'active' : 'incomplete',
            dynamic: a.dynamic,
            expiresAfter: '',
            interface: a.interface || '',
            connectionType: 'wired',
            signal: null,
          });
        }
      }
      for (const w of wregs) {
        const mac = (w['mac-address'] || '').toUpperCase();
        if (!mac) continue;
        const existing = byMac.get(mac) || {
          mac,
          ip: '',
          hostname: w.comment || mac,
          server: '',
          status: 'connected',
          dynamic: true,
        };
        existing.connectionType = 'wifi';
        existing.interface = w.interface || existing.interface;
        existing.ssid = w.ssid || '';
        existing.signal = w['rx-signal'] || w.signal || '';
        existing.txRate = w['tx-rate'] || '';
        existing.rxRate = w['rx-rate'] || '';
        existing.uptime = w.uptime || '';
        byMac.set(mac, existing);
      }

      res.json({ clients: Array.from(byMac.values()) });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== TERMINAL, BACKUP EXPORT & REBOOT ====================
  router.post('/devices/:id/terminal', sensitiveRateLimiter, security.requireRole('superadmin', 'site_admin'), async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { command } = req.body || {};
    if (!command || typeof command !== 'string' || !command.trim()) return res.status(400).json({ error: 'Command kosong' });
    if (command.length > 2000) return res.status(400).json({ error: 'Command terlalu panjang (maks 2000 karakter)' });
    try {
      const out = await mt.exec(dev, command, 25000);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'terminal', action: 'exec', command });
      res.json(out);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.get('/devices/:id/export', sensitiveRateLimiter, security.requireRole('superadmin', 'site_admin'), async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      // Redacted by default; show-sensitive only allowed explicitly for superadmin
      const includeSensitive = req.user.role === 'superadmin' && req.query.sensitive === '1';
      const cmd = includeSensitive ? '/export terse show-sensitive' : '/export terse';
      const { stdout } = await mt.exec(dev, cmd, 30000);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'system', action: includeSensitive ? 'export_rsc_sensitive' : 'export_rsc' });
      res.json({ filename: `${(dev.name || dev.host).replace(/\s+/g, '_')}.rsc`, content: stdout });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/reboot', sensitiveRateLimiter, security.requireRole('superadmin', 'site_admin'), async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await mt.exec(dev, '/system reboot');
      mt.closePool(dev);
      store.addAudit({ user: req.user.username, deviceId: dev.id, deviceName: dev.name, module: 'system', action: 'reboot' });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== NGFW FIREWALL (APP & SERVICE CONTROL) ====================
  router.get('/devices/:id/firewall', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const state = await firewall.getFirewallState(dev);
      res.json(state);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/firewall/app', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await firewall.deployAppPolicy(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: 'deploy_app_policy',
        detail: `${result.app.name} (${req.body?.action || 'drop'})`,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/firewall/app/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { appId, disabled } = req.body || {};
    try {
      await firewall.toggleAppPolicy(dev, appId, disabled);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: disabled ? 'disable_app_policy' : 'enable_app_policy',
        detail: appId,
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/firewall/app', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    const { appId } = req.body || {};
    try {
      await firewall.removeAppPolicy(dev, appId);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: 'remove_app_policy',
        detail: appId,
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/firewall/service', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await firewall.deployServicePolicy(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: 'deploy_service_policy',
        command: result.cmd,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/firewall/rule/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await firewall.toggleRule(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: req.body?.disabled ? 'disable_rule' : 'enable_rule',
        detail: req.body?.comment || '',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/firewall/rule', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await firewall.deleteRule(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'firewall',
        action: 'delete_rule',
        detail: req.body?.comment || '',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== FORTIGATE POLICY & OBJECTS ====================
  router.get('/forti/objects', (req, res) => {
    res.json(forti.getAllObjects(req.query.deviceId || ''));
  });

  router.post('/forti/objects/:collection', (req, res) => {
    try {
      const saved = forti.upsertObject(req.params.collection, req.body || {});
      store.addAudit({
        user: req.user.username,
        module: 'policy-objects',
        action: `save_${req.params.collection}`,
        detail: saved.name || saved.id,
      });
      res.json(saved);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/forti/objects/:collection/:objId', (req, res) => {
    try {
      forti.deleteObject(req.params.collection, req.params.objId);
      store.addAudit({
        user: req.user.username,
        module: 'policy-objects',
        action: `delete_${req.params.collection}`,
        detail: req.params.objId,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/devices/:id/forti/policies', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const data = await forti.getDevicePolicies(dev);
      res.json(data);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/forti/policies', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await forti.deployPolicy(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'forti-policy',
        action: 'deploy_policy',
        detail: `${result.policy.name} (${result.policy.action.toUpperCase()})`,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/forti/policies/reorder', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await forti.reorderPolicies(dev, req.body?.orderedIds || []);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'forti-policy',
        action: 'reorder_policies',
        detail: `Synced ${result.count} policies top-down`,
      });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.put('/devices/:id/forti/policies/:polId/toggle', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const pol = await forti.togglePolicy(dev, req.params.polId, req.body?.enabled);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'forti-policy',
        action: pol.enabled ? 'enable_policy' : 'disable_policy',
        detail: pol.name,
      });
      res.json({ ok: true, policy: pol });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/forti/policies/:polId', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await forti.deletePolicy(dev, req.params.polId);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'forti-policy',
        action: 'delete_policy',
        detail: req.params.polId,
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== IDS / IPS THREAT PREVENTION ====================
  router.get('/devices/:id/ids', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const state = await ids.getIdsState(dev);
      res.json(state);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ids/signature', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await ids.deploySignature(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'enable_signature',
        detail: `${result.sig.name} (${result.mode.toUpperCase()})`,
      });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/ids/signature', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await ids.removeSignature(dev, req.body?.sigId);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'disable_signature',
        detail: req.body?.sigId || '',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ids/ban', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await ids.banIp(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'ban_ip',
        detail: `${req.body?.address} (${req.body?.timeout || '1d'})`,
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.delete('/devices/:id/ids/ban', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await ids.unbanIp(dev, req.body?.address);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'unban_ip',
        detail: req.body?.address || '',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ids/whitelist', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await ids.addWhitelist(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'add_whitelist',
        detail: req.body?.address || '',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.post('/devices/:id/ids/reset', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      await ids.resetAllIps(dev);
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'ids-ips',
        action: 'reset_all_ips',
      });
      res.json({ ok: true });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== SYSLOG COLLECTOR & DETAILED LOGS ====================
  router.get('/syslog', (req, res) => {
    const data = syslog.queryLogs({
      q: req.query.q || '',
      severity: req.query.severity || 'all',
      category: req.query.category || 'all',
      sourceIp: req.query.sourceIp || '',
      date: req.query.date || '',
      limit: Number(req.query.limit || 250),
    });
    res.json(data);
  });

  router.post('/devices/:id/syslog/configure', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const result = await syslog.configureRouterSyslog(dev, req.body || {});
      store.addAudit({
        user: req.user.username,
        deviceId: dev.id,
        deviceName: dev.name,
        module: 'syslog',
        action: 'configure_remote_syslog',
        detail: `${result.syslogHost}:${result.syslogPort}`,
      });
      res.json(result);
    } catch (err) {
      routerErr(res, err);
    }
  });

  router.get('/devices/:id/logs/live', async (req, res) => {
    const dev = getDevOr404(req, res);
    if (!dev) return;
    try {
      const logs = await syslog.getRouterLiveLogs(dev, {
        q: req.query.q || '',
        limit: Number(req.query.limit || 200),
      });
      res.json({ logs });
    } catch (err) {
      routerErr(res, err);
    }
  });

  // ==================== AUDIT LOG ====================
  router.get('/audit', (req, res) => {
    res.json(store.getAudit(Number(req.query.limit || 100)));
  });

  return router;
}

module.exports = { createRouter };
