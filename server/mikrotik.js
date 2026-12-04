const { Client } = require('ssh2');

// Legacy + Modern SSH algorithms so both RouterOS v6 (RB941/RB951) and v7 (CCR2004/RB5009) connect cleanly
const SSH_ALGORITHMS = {
  kex: [
    'curve25519-sha256',
    'curve25519-sha256@libssh.org',
    'ecdh-sha2-nistp256',
    'ecdh-sha2-nistp384',
    'ecdh-sha2-nistp521',
    'diffie-hellman-group-exchange-sha256',
    'diffie-hellman-group14-sha256',
    'diffie-hellman-group14-sha1',
    'diffie-hellman-group-exchange-sha1',
    'diffie-hellman-group1-sha1',
  ],
  serverHostKey: [
    'ssh-ed25519',
    'ecdsa-sha2-nistp256',
    'ecdsa-sha2-nistp384',
    'ecdsa-sha2-nistp521',
    'rsa-sha2-512',
    'rsa-sha2-256',
    'ssh-rsa',
  ],
  cipher: [
    'aes128-gcm',
    'aes128-gcm@openssh.com',
    'aes256-gcm',
    'aes256-gcm@openssh.com',
    'aes128-ctr',
    'aes192-ctr',
    'aes256-ctr',
    'aes256-cbc',
    'aes128-cbc',
    '3des-cbc',
  ],
  hmac: [
    'hmac-sha2-256',
    'hmac-sha2-512',
    'hmac-sha1',
  ],
};

// Connection pool per device key (host:port:user)
const pool = new Map();

function poolKey(dev) {
  return `${dev.host}:${dev.port || 22}:${dev.username}`;
}

function closePool(dev) {
  const key = poolKey(dev);
  const entry = pool.get(key);
  if (entry) {
    try { entry.conn.end(); } catch {}
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    pool.delete(key);
  }
}

function getConnection(dev, timeoutMs = 12000) {
  const key = poolKey(dev);
  const existing = pool.get(key);
  if (existing && existing.ready && existing.password === dev.password) {
    resetIdle(key, existing);
    return Promise.resolve(existing);
  }
  if (existing) {
    if (existing.connecting && existing.password === dev.password) {
      return existing.connecting;
    }
    closePool(dev);
  }

  const conn = new Client();
  const entry = {
    conn,
    ready: false,
    password: dev.password,
    idleTimer: null,
    queue: Promise.resolve(),
    connecting: null,
  };

  entry.connecting = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { conn.end(); } catch {}
        pool.delete(key);
        reject(new Error(`SSH connection timeout to ${dev.host}:${dev.port || 22}`));
      }
    }, timeoutMs);

    conn.on('ready', () => {
      clearTimeout(timer);
      entry.ready = true;
      entry.connecting = null;
      resetIdle(key, entry);
      if (!settled) {
        settled = true;
        resolve(entry);
      }
    });

    conn.on('error', (err) => {
      clearTimeout(timer);
      entry.ready = false;
      pool.delete(key);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    conn.on('close', () => {
      clearTimeout(timer);
      entry.ready = false;
      if (pool.get(key) === entry) pool.delete(key);
    });

    conn.connect({
      host: dev.host,
      port: Number(dev.port || 22),
      username: dev.username,
      password: dev.password,
      readyTimeout: timeoutMs,
      keepaliveInterval: 15000,
      algorithms: SSH_ALGORITHMS,
    });
  });

  pool.set(key, entry);
  return entry.connecting;
}

function resetIdle(key, entry) {
  if (entry.idleTimer) clearTimeout(entry.idleTimer);
  entry.idleTimer = setTimeout(() => {
    try { entry.conn.end(); } catch {}
    if (pool.get(key) === entry) pool.delete(key);
  }, 90000);
}

/**
 * Execute a RouterOS command over SSH.
 * Uses a per-connection serialized queue to prevent overwhelming low-end RB941/RB951 devices.
 */
async function exec(dev, command, timeoutMs = 15000) {
  const entry = await getConnection(dev, timeoutMs);
  const run = async () => {
    resetIdle(poolKey(dev), entry);
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error(`Command timeout: ${command.slice(0, 80)}`));
        }
      }, timeoutMs);

      entry.conn.exec(command, (err, stream) => {
        if (err) {
          clearTimeout(timer);
          if (!done) {
            done = true;
            closePool(dev);
            reject(err);
          }
          return;
        }
        let stdout = '';
        let stderr = '';
        stream.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
        stream.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
        stream.on('close', () => {
          clearTimeout(timer);
          if (!done) {
            done = true;
            const cleanOut = stripAnsi(stdout).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
            const cleanErr = stripAnsi(stderr).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
            resolve({ stdout: cleanOut, stderr: cleanErr });
          }
        });
      });
    });
  };

  // Serialize commands per device so MikroTik SSH channels never collide
  const prev = entry.queue;
  let result;
  entry.queue = prev.then(
    () => run().then((r) => { result = r; }),
    () => run().then((r) => { result = r; })
  );
  await entry.queue;
  return result;
}

function stripAnsi(str) {
  return String(str || '').replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '');
}

/**
 * Safely quote a string value for RouterOS CLI
 */
function rosStr(val) {
  if (val === undefined || val === null) return '""';
  const s = String(val)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\$/g, '\\$');
  return `"${s}"`;
}

/**
 * Parse RouterOS key: value output (e.g. /system resource print, /ip dns print)
 */
function parseKeyValue(output) {
  const res = {};
  const lines = String(output || '').split('\n');
  let lastKey = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('Flags:') || line.startsWith('Columns:')) continue;
    const m = line.match(/^([a-zA-Z0-9._-]+):\s*(.*)$/);
    if (m) {
      lastKey = m[1].toLowerCase();
      res[lastKey] = m[2].trim();
    } else if (lastKey && raw.startsWith('  ')) {
      res[lastKey] = (res[lastKey] ? res[lastKey] + ',' : '') + line;
    }
  }
  return res;
}

/**
 * Parse RouterOS `print terse` output into array of structured objects.
 * Handles flags (X=disabled, D=dynamic, R=running, S=slave, I=invalid, B=bound, etc.)
 * and unquoted values with spaces!
 */
function parseTerse(output) {
  const rows = [];
  const lines = String(output || '').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('Flags:') || line.startsWith('Columns:') || line.startsWith('#')) continue;
    if (line.startsWith('bad command') || line.startsWith('expected') || line.startsWith('syntax error')) continue;

    // Match leading index + optional flags (v6 uppercase or v7 mixed-case like DAc/As+/DAo):
    // e.g. "0 X D address=..." or "1 DAc dst-address=..." or "2   As+ dst-address=..."
    const m = line.match(/^(\d+)\s+((?:[^\s=]+\s+)*?)(?=[a-z][a-z0-9._-]*=)(.*)$/);
    if (!m) continue;

    const index = Number(m[1]);
    const flagsRaw = m[2].replace(/\s+/g, '');
    const body = m[3];

    const item = {
      _index: index,
      _flags: flagsRaw,
      disabled: flagsRaw.includes('X'),
      dynamic: flagsRaw.includes('D'),
      running: flagsRaw.includes('R'),
      invalid: flagsRaw.includes('I'),
      slave: flagsRaw.includes('S'),
    };

    // Find all key= positions where key starts after start-of-string or whitespace
    const keyRegex = /(?:^|\s)([a-z][a-z0-9._-]*)=/g;
    const matches = [];
    let km;
    while ((km = keyRegex.exec(body)) !== null) {
      matches.push({
        key: km[1],
        keyStart: km.index,
        valStart: km.index + km[0].length,
      });
    }

    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const end = i + 1 < matches.length ? matches[i + 1].keyStart : body.length;
      let val = body.slice(cur.valStart, end).trim();
      if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
        val = val.slice(1, -1);
      }
      // RouterOS sometimes puts comment as first field or duplicates keys; keep latest or preserve
      item[cur.key] = val;
    }

    rows.push(item);
  }
  return rows;
}

/**
 * Parse memory/size strings like "3742.9MiB", "128.0MiB", "844.1KiB" to MB
 */
function parseSizeToMB(str) {
  if (!str) return 0;
  const m = String(str).match(/([\d.]+)\s*(GiB|MiB|KiB|GB|MB|KB|B)?/i);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  const unit = (m[2] || 'B').toLowerCase();
  if (unit === 'gib' || unit === 'gb') return num * 1024;
  if (unit === 'mib' || unit === 'mb') return num;
  if (unit === 'kib' || unit === 'kb') return num / 1024;
  return num / (1024 * 1024);
}

/**
 * Parse RouterOS rate strings like "12.4Mbps", "450.2kbps", "1200bps" to bps
 */
function parseRateToBps(str) {
  if (!str) return 0;
  const m = String(str).match(/([\d.]+)\s*(Gbps|Mbps|kbps|bps)/i);
  if (!m) return Number(str) || 0;
  const num = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 'gbps') return Math.round(num * 1e9);
  if (unit === 'mbps') return Math.round(num * 1e6);
  if (unit === 'kbps') return Math.round(num * 1e3);
  return Math.round(num);
}

/**
 * Detect device identity, RouterOS version, board, packages, CAPsMAN capability
 */
async function probeDevice(dev) {
  const { stdout } = await exec(
    dev,
    '/system identity print; :put "---RES---"; /system resource print; :put "---PKG---"; /system package print terse'
  );
  const [idPart, rest1 = ''] = stdout.split('---RES---');
  const [resPart, pkgPart = ''] = rest1.split('---PKG---');

  const idKv = parseKeyValue(idPart);
  const resKv = parseKeyValue(resPart);
  const pkgs = parseTerse(pkgPart);

  const versionStr = resKv.version || '';
  const majorMatch = versionStr.match(/^(\d+)\.(\d+)/);
  const majorVersion = majorMatch ? Number(majorMatch[1]) : 7;
  const minorVersion = majorMatch ? Number(majorMatch[2]) : 0;

  const activePkgs = pkgs.filter((p) => !p.disabled && !p._flags.includes('A')).map((p) => p.name);
  const hasWifiQcom = activePkgs.some((n) => n && (n.startsWith('wifi-qcom') || n === 'wifiwave2'));
  const hasLegacyWireless = activePkgs.includes('wireless');

  let capsmanMode = 'legacy';
  if (majorVersion >= 7 && (hasWifiQcom || (minorVersion >= 13 && !hasLegacyWireless))) {
    capsmanMode = 'wifi';
  } else if (majorVersion >= 7 && minorVersion >= 13 && hasLegacyWireless) {
    capsmanMode = 'both';
  }

  const totalMem = parseSizeToMB(resKv['total-memory']);
  const freeMem = parseSizeToMB(resKv['free-memory']);
  const memUsedPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;
  const totalHdd = parseSizeToMB(resKv['total-hdd-space']);
  const freeHdd = parseSizeToMB(resKv['free-hdd-space']);
  const hddUsedPct = totalHdd > 0 ? Math.round(((totalHdd - freeHdd) / totalHdd) * 100) : 0;

  return {
    identity: idKv.name || dev.name,
    version: versionStr,
    majorVersion,
    minorVersion,
    board: resKv['board-name'] || 'MikroTik',
    platform: resKv.platform || 'MikroTik',
    architecture: resKv['architecture-name'] || '',
    cpu: resKv.cpu || '',
    cpuCount: Number(resKv['cpu-count'] || 1),
    cpuFrequency: resKv['cpu-frequency'] || '',
    cpuLoad: parseInt(resKv['cpu-load'] || '0', 10) || 0,
    uptime: resKv.uptime || '',
    totalMemMB: Math.round(totalMem),
    freeMemMB: Math.round(freeMem),
    memUsedPct,
    totalHddMB: Math.round(totalHdd),
    freeHddMB: Math.round(freeHdd),
    hddUsedPct,
    packages: activePkgs,
    capsmanMode,
    wireguardSupported: majorVersion >= 7,
  };
}

/**
 * Sample live traffic on all running interfaces (1-second monitor-traffic once)
 */
async function sampleTraffic(dev, ifaceNames) {
  if (!ifaceNames || ifaceNames.length === 0) return {};
  const list = ifaceNames.slice(0, 24).map((n) => rosStr(n)).join(',');
  try {
    const { stdout } = await exec(
      dev,
      `/interface monitor-traffic ${list} once without-paging`,
      10000
    );
    // RouterOS monitor-traffic columns: name:, rx-bits-per-second:, tx-bits-per-second:, rx-packets-per-second:, tx-packets-per-second:
    const kv = parseKeyValue(stdout);
    const names = (kv.name || '').split(/\s{2,}|,(?=\S)/).map((s) => s.trim()).filter(Boolean);
    // Better: parse row-by-row for exact alignment
    const result = {};
    const lines = stdout.split('\n');
    const fields = {};
    for (const raw of lines) {
      const m = raw.trim().match(/^([a-z0-9-]+):\s+(.+)$/i);
      if (m) fields[m[1].toLowerCase()] = m[2].trim();
    }
    if (ifaceNames.length === 1) {
      result[ifaceNames[0]] = {
        rxBps: parseRateToBps(fields['rx-bits-per-second']),
        txBps: parseRateToBps(fields['tx-bits-per-second']),
        rxPps: parseInt(fields['rx-packets-per-second'] || '0', 10) || 0,
        txPps: parseInt(fields['tx-packets-per-second'] || '0', 10) || 0,
      };
      return result;
    }
    // For multiple interfaces, query bytes delta or per-interface; monitor-traffic with multiple interfaces puts space-separated values
    const rxArr = (fields['rx-bits-per-second'] || '').split(/\s+/);
    const txArr = (fields['tx-bits-per-second'] || '').split(/\s+/);
    ifaceNames.slice(0, rxArr.length).forEach((name, idx) => {
      result[name] = {
        rxBps: parseRateToBps(rxArr[idx]),
        txBps: parseRateToBps(txArr[idx]),
      };
    });
    return result;
  } catch {
    return {};
  }
}

/**
 * Get all interfaces with accurate rx-byte / tx-byte counters (works on BOTH RouterOS v6 & v7!)
 */
async function getInterfacesWithStats(dev) {
  const { stdout } = await exec(
    dev,
    '/interface print terse; :put "---IFSTATS---"; /interface print stats without-paging',
    12000
  );
  const [tersePart, statsPart = ''] = stdout.split('---IFSTATS---');
  const ifaces = parseTerse(tersePart);

  // Parse columnar stats: " 0  R  ether1 - TELKOM(Lab Jaringan)  424 677 176 200   67 277 203 946"
  const statsByIdx = {};
  for (const raw of statsPart.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('Flags:') || line.startsWith('Columns:') || line.startsWith('#') || line.startsWith(';;;')) continue;
    const m = line.match(/^(\d+)\s+.*?\s{2,}([\d ]+?)\s{2,}([\d ]+)$/);
    if (m) {
      statsByIdx[Number(m[1])] = {
        rxByte: parseInt(m[2].replace(/\s+/g, ''), 10) || 0,
        txByte: parseInt(m[3].replace(/\s+/g, ''), 10) || 0,
      };
    }
  }

  for (const iface of ifaces) {
    const st = statsByIdx[iface._index];
    if (st) {
      iface['rx-byte'] = st.rxByte;
      iface['tx-byte'] = st.txByte;
    } else {
      iface['rx-byte'] = parseInt(iface['rx-byte'] || '0', 10) || 0;
      iface['tx-byte'] = parseInt(iface['tx-byte'] || '0', 10) || 0;
    }
  }
  return ifaces;
}

module.exports = {
  exec,
  closePool,
  rosStr,
  parseKeyValue,
  parseTerse,
  parseSizeToMB,
  parseRateToBps,
  probeDevice,
  sampleTraffic,
  getInterfacesWithStats,
};
