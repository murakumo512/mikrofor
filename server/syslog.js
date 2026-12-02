const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mt = require('./mikrotik');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const SYSLOG_DIR = process.env.SYSLOG_DIR || path.join(DATA_DIR, 'syslog');
const SYSLOG_PORT = Number(process.env.SYSLOG_PORT || 5140);
const SYSLOG_PUBLIC_PORT = Number(process.env.SYSLOG_PUBLIC_PORT || 514);

if (!fs.existsSync(SYSLOG_DIR)) fs.mkdirSync(SYSLOG_DIR, { recursive: true });

// In-memory ring buffer for ultra-fast search & live feed
const MAX_MEM_EVENTS = 5000;
let events = [];
let onEventCallback = null;
let serverRunning = false;
let totalReceived = 0;

function todayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function logFileForDate(dateStr) {
  return path.join(SYSLOG_DIR, `syslog-${dateStr}.jsonl`);
}

// Load today's events from NFS on startup so history survives container restart
function hydrateToday() {
  try {
    const file = logFileForDate(todayKey());
    if (!fs.existsSync(file)) return;
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
    const tail = lines.slice(-MAX_MEM_EVENTS);
    events = tail.map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    }).filter(Boolean).reverse();
    totalReceived = events.length;
  } catch {}
}
hydrateToday();

/**
 * Parse a MikroTik Syslog message into rich structured SOC fields
 */
function parseSyslogPacket(rawMsg, rinfo) {
  const raw = String(rawMsg || '').replace(/\r?\n/g, ' ').trim();
  const now = new Date();

  // Strip PRI <nnn>
  let pri = 14;
  let body = raw;
  const priMatch = raw.match(/^<(\d+)>(.*)$/);
  if (priMatch) {
    pri = Number(priMatch[1]);
    body = priMatch[2].trim();
  }
  const sevCode = pri % 8;
  let severity = sevCode <= 2 ? 'critical' : sevCode === 3 ? 'error' : sevCode === 4 ? 'warning' : 'info';

  // Detect category & action
  const lower = body.toLowerCase();
  let category = 'system';
  if (lower.includes('ips-') || lower.includes('portscan') || lower.includes('brute') || lower.includes('flood') || lower.includes('exploit')) {
    category = 'ips';
    if (severity === 'info') severity = 'critical';
  } else if (lower.includes('firewall') || lower.includes('forti-') || lower.includes('ngfw-') || lower.includes('forward:') || lower.includes('input:')) {
    category = 'firewall';
  } else if (lower.includes('login') || lower.includes('logged in') || lower.includes('logged out') || lower.includes('account') || lower.includes('auth')) {
    category = 'auth';
    if (lower.includes('failure') || lower.includes('failed')) severity = 'warning';
  } else if (lower.includes('dhcp')) {
    category = 'dhcp';
  } else if (lower.includes('caps') || lower.includes('wireless') || lower.includes('wifi')) {
    category = 'wireless';
  } else if (lower.includes('wireguard') || lower.includes('wg')) {
    category = 'wireguard';
  }

  // Extract MikroTik firewall flow details:
  // e.g. "IPS-PORTSCAN: input: in:ether1 out:(unknown 0), proto TCP (SYN), 1.2.3.4:54321->222.124.22.44:22, len 60"
  let srcIp = '';
  let srcPort = '';
  let dstIp = '';
  let dstPort = '';
  let protocol = '';
  let inIface = '';
  let outIface = '';
  let prefix = '';
  let action = '';

  const prefixM = body.match(/((?:IPS|FORTI|NGFW)-[A-Z0-9_-]+):/i);
  if (prefixM) prefix = prefixM[1];

  const inM = body.match(/\bin:([^\s,]+)/);
  if (inM) inIface = inM[1];
  const outM = body.match(/\bout:([^\s,]+)/);
  if (outM) outIface = outM[1];

  const protoM = body.match(/\bproto\s+([A-Z0-9-]+)/i);
  if (protoM) protocol = protoM[1].toUpperCase();

  const flowM = body.match(/(\d+\.\d+\.\d+\.\d+)(?::(\d+))?\s*->\s*(\d+\.\d+\.\d+\.\d+)(?::(\d+))?/);
  if (flowM) {
    srcIp = flowM[1];
    srcPort = flowM[2] || '';
    dstIp = flowM[3];
    dstPort = flowM[4] || '';
  } else {
    const anyIp = body.match(/from\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (anyIp) srcIp = anyIp[1];
  }

  if (lower.includes('drop') || lower.includes('deny') || lower.includes('ips-') || lower.includes('block') || lower.includes('reject')) {
    action = 'BLOCKED';
  } else if (lower.includes('accept') || lower.includes('logged in')) {
    action = 'ALLOW';
  } else if (lower.includes('fail') || lower.includes('error')) {
    action = 'ALERT';
  } else {
    action = 'INFO';
  }

  return {
    id: crypto.randomBytes(5).toString('hex'),
    timestamp: now.toISOString(),
    sourceIp: rinfo?.address || 'local',
    severity,
    category,
    prefix,
    action,
    protocol,
    srcIp,
    srcPort,
    dstIp,
    dstPort,
    inIface,
    outIface,
    message: body,
  };
}

function recordEvent(ev) {
  totalReceived += 1;
  events.unshift(ev);
  if (events.length > MAX_MEM_EVENTS) events.length = MAX_MEM_EVENTS;

  // Persist to NFS daily JSONL
  try {
    fs.appendFile(logFileForDate(todayKey()), JSON.stringify(ev) + '\n', () => {});
  } catch {}

  if (onEventCallback) {
    try { onEventCallback(ev); } catch {}
  }
}

function startSyslogServer(onEvent) {
  onEventCallback = onEvent;
  const sock = dgram.createSocket('udp4');

  sock.on('error', (err) => {
    console.error(`[MikroFi Syslog] UDP Error: ${err.message}`);
    serverRunning = false;
  });

  sock.on('message', (msg, rinfo) => {
    const ev = parseSyslogPacket(msg.toString('utf8'), rinfo);
    recordEvent(ev);
  });

  sock.on('listening', () => {
    serverRunning = true;
    const addr = sock.address();
    console.log(`[MikroFi Syslog] UDP Collector listening on ${addr.address}:${addr.port} -> NFS ${SYSLOG_DIR}`);
  });

  sock.bind(SYSLOG_PORT, '0.0.0.0');
  return sock;
}

function listAvailableDates() {
  try {
    return fs.readdirSync(SYSLOG_DIR)
      .filter((f) => f.startsWith('syslog-') && f.endsWith('.jsonl'))
      .map((f) => f.slice(7, -6))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function queryLogs({ q = '', severity = 'all', category = 'all', sourceIp = '', date = '', limit = 250 }) {
  let pool = events;
  if (date && date !== todayKey()) {
    try {
      const file = logFileForDate(date);
      if (fs.existsSync(file)) {
        pool = fs.readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map((l) => { try { return JSON.parse(l); } catch { return null; } })
          .filter(Boolean)
          .reverse();
      } else {
        pool = [];
      }
    } catch {
      pool = [];
    }
  }

  const query = String(q || '').trim().toLowerCase();
  const filtered = [];
  for (const ev of pool) {
    if (severity !== 'all' && ev.severity !== severity) continue;
    if (category !== 'all' && ev.category !== category) continue;
    if (sourceIp && ev.sourceIp !== sourceIp) continue;
    if (query) {
      const hay = `${ev.message} ${ev.srcIp} ${ev.dstIp} ${ev.prefix} ${ev.sourceIp} ${ev.category} ${ev.protocol}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    filtered.push(ev);
    if (filtered.length >= limit) break;
  }

  return {
    running: serverRunning,
    listenPort: SYSLOG_PORT,
    publicPort: SYSLOG_PUBLIC_PORT,
    storageDir: SYSLOG_DIR,
    totalReceived,
    availableDates: listAvailableDates(),
    logs: filtered,
  };
}

/**
 * 1-Click Auto-Configure MikroTik to stream logs to this Syslog Collector
 */
async function configureRouterSyslog(dev, { syslogHost = '192.168.100.100', syslogPort = SYSLOG_PUBLIC_PORT, topics = ['firewall', 'warning', 'error', 'critical', 'account', 'system', 'caps', 'dhcp'] } = {}) {
  const actionName = 'mikrofiSyslog';
  const cmds = [
    `/system logging remove [find action=${mt.rosStr(actionName)}]`,
    `/system logging action remove [find name=${mt.rosStr(actionName)}]`,
    `/system logging action add name=${mt.rosStr(actionName)} target=remote remote=${mt.rosStr(syslogHost)} remote-port=${Number(syslogPort)}`,
  ];
  for (const t of topics) {
    cmds.push(`/system logging add topics=${t} action=${mt.rosStr(actionName)}`);
  }
  const results = [];
  for (const cmd of cmds) {
    const out = await mt.exec(dev, cmd);
    if (out.stdout && /failure|error|bad parameter|invalid|expected|does not match/i.test(out.stdout)) {
      throw new Error(out.stdout);
    }
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return { ok: true, actionName, syslogHost, syslogPort, results };
}

/**
 * Fetch live direct logs from MikroTik /log print terse (works even without remote syslog)
 */
async function getRouterLiveLogs(dev, { q = '', limit = 200 } = {}) {
  const { stdout } = await mt.exec(dev, '/log print terse without-paging', 15000);
  const lines = stdout.split('\n').filter(Boolean).reverse();
  const parsed = [];
  const query = String(q || '').trim().toLowerCase();

  for (const raw of lines) {
    // Example: " 123 time=23:40:12 topics=firewall,info message=FORTI-pol: ..."
    // Or standard: "23:40:12 firewall,info ..."
    let time = '';
    let topics = '';
    let message = raw.trim();
    const mTerse = raw.match(/time=(\S+)\s+topics=(\S+)\s+message=(.*)$/);
    if (mTerse) {
      time = mTerse[1];
      topics = mTerse[2];
      message = mTerse[3];
    } else {
      const mStd = raw.trim().match(/^(\S+(?:\s+\d+:\d+:\d+)?)\s+([a-z0-9,_-]+)\s+(.*)$/i);
      if (mStd) {
        time = mStd[1];
        topics = mStd[2];
        message = mStd[3];
      }
    }
    if (query && !(`${topics} ${message}`.toLowerCase().includes(query))) continue;

    const lower = `${topics} ${message}`.toLowerCase();
    const severity = lower.includes('critical') || lower.includes('ips-') ? 'critical'
      : lower.includes('error') || lower.includes('failed') ? 'error'
      : lower.includes('warning') ? 'warning' : 'info';
    const category = lower.includes('ips-') ? 'ips'
      : lower.includes('firewall') || lower.includes('forti-') || lower.includes('ngfw-') ? 'firewall'
      : lower.includes('account') || lower.includes('login') ? 'auth'
      : lower.includes('dhcp') ? 'dhcp'
      : lower.includes('caps') || lower.includes('wireless') ? 'wireless' : 'system';

    const flowM = message.match(/(\d+\.\d+\.\d+\.\d+)(?::(\d+))?\s*->\s*(\d+\.\d+\.\d+\.\d+)(?::(\d+))?/);
    parsed.push({
      id: crypto.randomBytes(4).toString('hex'),
      timestamp: time,
      sourceIp: dev.host,
      topics,
      severity,
      category,
      srcIp: flowM ? flowM[1] : '',
      srcPort: flowM ? (flowM[2] || '') : '',
      dstIp: flowM ? flowM[3] : '',
      dstPort: flowM ? (flowM[4] || '') : '',
      message,
    });
    if (parsed.length >= limit) break;
  }
  return parsed;
}

module.exports = {
  startSyslogServer,
  queryLogs,
  configureRouterSyslog,
  getRouterLiveLogs,
  recordEvent,
};
