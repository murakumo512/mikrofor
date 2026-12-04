const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const { WebSocketServer } = require('ws');
const store = require('./store');
const mt = require('./mikrotik');
const syslog = require('./syslog');
const security = require('./security');
const { createRouter } = require('./routes');

const PORT = Number(process.env.PORT || 8080);
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(security.securityHeaders);
app.use(security.strictCors);
app.use(express.json({ limit: '1mb' }));

// Global API rate limit (300 req/min per IP)
const apiRateLimiter = security.createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Terlalu banyak request API. Coba lagi sebentar.',
});
app.use('/api', apiRateLimiter, createRouter());

// Serve built React frontend
const distDir = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
    const indexPath = path.join(distDir, 'index.html');
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const s = store.getSettings() || {};
      const name = String(s.brandName || 'Network Console').replace(/[<>&]/g, '');
      const sub = s.brandSub !== undefined ? String(s.brandSub).replace(/[<>&]/g, '') : 'MikroTik Controller';
      const title = sub ? `${name} — ${sub}` : name;
      const html = fs.readFileSync(indexPath, 'utf8').replace(/<title>.*?<\/title>/i, `<title>${title}</title>`);
      res.type('html').send(html);
    } catch {
      res.sendFile(indexPath);
    }
  });
} else {
  app.get('/', (req, res) => {
    res.send('MikroFi Enterprise Controller API is running. Build client/dist to serve the UI.');
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Track which deviceId & authenticated user each WS client is watching
const clientSubs = new Map();

wss.on('connection', (ws, req) => {
  // Block Cross-Site WebSocket Hijacking (CSWSH)
  if (!security.isOriginAllowed(req.headers.origin, req)) {
    ws.close(4003, 'Forbidden origin');
    return;
  }
  // Require valid JWT session cookie or Bearer token
  const user = security.verifyToken(security.extractToken(req));
  if (!user) {
    ws.close(4001, 'Unauthorized');
    return;
  }

  clientSubs.set(ws, { deviceId: null, user });
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'subscribe' && typeof msg.deviceId === 'string') {
        const dev = store.getDevice(msg.deviceId);
        if (!dev || !store.canAccessSite(user, dev.site)) {
          ws.send(JSON.stringify({ type: 'error', error: 'Access denied to requested device' }));
          return;
        }
        clientSubs.set(ws, { deviceId: dev.id, user });
      }
    } catch {}
  });
  ws.on('close', () => clientSubs.delete(ws));
});

// Previous byte counters per device+interface for accurate delta bps calculation
const prevCounters = new Map();

async function pollDeviceTelemetry(deviceId) {
  const dev = store.getDevice(deviceId);
  if (!dev) return null;
  try {
    const [{ stdout: resOut }, ifaces] = await Promise.all([
      mt.exec(dev, '/system resource print', 10000),
      mt.getInterfacesWithStats(dev),
    ]);
    const resKv = mt.parseKeyValue(resOut);

    const now = Date.now();
    const totalMem = mt.parseSizeToMB(resKv['total-memory']);
    const freeMem = mt.parseSizeToMB(resKv['free-memory']);
    const memUsedPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;
    const cpuLoad = parseInt(resKv['cpu-load'] || '0', 10) || 0;

    let totalRxBps = 0;
    let totalTxBps = 0;
    const ifaceRates = {};

    for (const iface of ifaces) {
      if (!iface.name || iface.disabled) continue;
      const rxBytes = parseInt(iface['rx-byte'] || '0', 10) || 0;
      const txBytes = parseInt(iface['tx-byte'] || '0', 10) || 0;
      const key = `${deviceId}::${iface.name}`;
      const prev = prevCounters.get(key);
      let rxBps = 0;
      let txBps = 0;
      if (prev && now > prev.ts) {
        const dtSec = (now - prev.ts) / 1000;
        const dRx = rxBytes >= prev.rxBytes ? rxBytes - prev.rxBytes : 0;
        const dTx = txBytes >= prev.txBytes ? txBytes - prev.txBytes : 0;
        rxBps = Math.round((dRx * 8) / dtSec);
        txBps = Math.round((dTx * 8) / dtSec);
      }
      prevCounters.set(key, { ts: now, rxBytes, txBytes });
      ifaceRates[iface.name] = { rxBps, txBps, running: iface.running, type: iface.type };

      // Count physical ether/sfp ports for aggregate throughput (avoid double counting bridges/vlans)
      if (iface.type === 'ether' || iface.type === 'wg') {
        totalRxBps += rxBps;
        totalTxBps += txBps;
      }
    }

    const point = {
      ts: now,
      time: new Date(now).toLocaleTimeString('id-ID', { hour12: false }),
      cpuLoad,
      memUsedPct,
      uptime: resKv.uptime || '',
      totalRxBps,
      totalTxBps,
      ifaceRates,
    };

    store.pushMetric(deviceId, point);
    store.updateDevice(deviceId, {
      status: 'online',
      cpuLoad,
      memUsedPct,
      uptime: resKv.uptime || dev.uptime,
      lastSeen: new Date(now).toISOString(),
    });
    return point;
  } catch {
    return null;
  }
}

// Background telemetry loop (polls subscribed devices + default gateway every 5s)
let polling = false;
setInterval(async () => {
  if (polling) return;
  polling = true;
  try {
    const activeIds = new Set();
    for (const sub of clientSubs.values()) {
      if (sub.deviceId) activeIds.add(sub.deviceId);
    }
    const allDevs = store.getDevices();
    if (activeIds.size === 0 && allDevs.length > 0) {
      activeIds.add(allDevs[0].id);
    }
    for (const deviceId of activeIds) {
      const point = await pollDeviceTelemetry(deviceId);
      if (!point) continue;
      const payload = JSON.stringify({ type: 'telemetry', deviceId, point });
      for (const [ws, sub] of clientSubs.entries()) {
        if (ws.readyState === 1 && sub.deviceId === deviceId) {
          ws.send(payload);
        }
      }
    }
  } finally {
    polling = false;
  }
}, 5000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[MikroFi] Enterprise MikroTik Controller running on http://0.0.0.0:${PORT}`);
});

// Start built-in UDP Syslog Collector -> persisted to NFS /app/data/syslog & streamed over authenticated WebSocket
syslog.startSyslogServer((ev) => {
  const payload = JSON.stringify({ type: 'syslog', event: ev });
  const srcDev = ev?.sourceIp ? store.getDevices().find((d) => d.host === ev.sourceIp) : null;
  for (const [ws, sub] of clientSubs.entries()) {
    if (ws.readyState !== 1 || !sub?.user) continue;
    if (srcDev && !store.canAccessSite(sub.user, srcDev.site)) continue;
    try { ws.send(payload); } catch {}
  }
});
