const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mt = require('./mikrotik');
const fw = require('./firewall');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const FORTI_FILE = path.join(DATA_DIR, 'forti_ngfw.json');

const DEFAULT_DATA = {
  zones: [
    { id: 'zone-lan', deviceId: 'gw-lab-d', name: 'ZONE-LAN', interfaces: ['Router Mikrotik', 'Proxmox'], comment: 'Internal LAN & Lab Zone' },
    { id: 'zone-wan', deviceId: 'gw-lab-d', name: 'ZONE-WAN', interfaces: ['ether1 - TELKOM(Lab Jaringan)'], comment: 'External WAN Uplink' },
    { id: 'zone-wifi', deviceId: 'gw-lab-d', name: 'ZONE-WIFI', interfaces: ['AP Lab Hacking', 'AP LAB JARINGAN'], comment: 'Wireless AP Zone' },
  ],
  addresses: [
    { id: 'addr-all', deviceId: 'global', name: 'all', type: 'subnet', value: '0.0.0.0/0', zone: 'any', comment: 'All IPv4 Addresses', builtin: true },
    { id: 'addr-lab-rb', deviceId: 'gw-lab-d', name: 'LAN-Lab-MikroTik', type: 'subnet', value: '192.168.10.0/24', zone: 'ZONE-LAN', comment: 'Subnet Router Lab UKDW' },
    { id: 'addr-proxmox', deviceId: 'gw-lab-d', name: 'LAN-Proxmox-Swarm', type: 'subnet', value: '192.168.100.0/24', zone: 'ZONE-LAN', comment: 'Server Proxmox & Docker Swarm' },
    { id: 'addr-ap-hack', deviceId: 'gw-lab-d', name: 'WIFI-Lab-Hacking', type: 'subnet', value: '192.168.13.0/24', zone: 'ZONE-WIFI', comment: 'Network AP Lab Hacking' },
    { id: 'addr-vpn', deviceId: 'gw-lab-d', name: 'VPN-WireGuard', type: 'subnet', value: '192.168.222.0/24', zone: 'any', comment: 'WireGuard VPN Clients' },
    // FortiGate-style Built-in FQDN Objects (Global across all sites)
    { id: 'fqdn-youtube', deviceId: 'global', name: 'FQDN-YouTube', type: 'fqdn', value: 'youtube.com', zone: 'any', comment: 'YouTube Main FQDN' },
    { id: 'fqdn-tiktok', deviceId: 'global', name: 'FQDN-TikTok', type: 'fqdn', value: 'tiktok.com', zone: 'any', comment: 'TikTok FQDN' },
    { id: 'fqdn-instagram', deviceId: 'global', name: 'FQDN-Instagram', type: 'fqdn', value: 'instagram.com', zone: 'any', comment: 'Instagram FQDN' },
    { id: 'fqdn-facebook', deviceId: 'global', name: 'FQDN-Facebook', type: 'fqdn', value: 'facebook.com', zone: 'any', comment: 'Facebook FQDN' },
    { id: 'fqdn-netflix', deviceId: 'global', name: 'FQDN-Netflix', type: 'fqdn', value: 'netflix.com', zone: 'any', comment: 'Netflix FQDN' },
    { id: 'fqdn-whatsapp', deviceId: 'global', name: 'FQDN-WhatsApp', type: 'fqdn', value: 'whatsapp.com', zone: 'any', comment: 'WhatsApp FQDN' },
    { id: 'fqdn-shopee', deviceId: 'global', name: 'FQDN-Shopee', type: 'fqdn', value: 'shopee.co.id', zone: 'any', comment: 'Shopee Indonesia FQDN' },
    { id: 'fqdn-tokopedia', deviceId: 'global', name: 'FQDN-Tokopedia', type: 'fqdn', value: 'tokopedia.com', zone: 'any', comment: 'Tokopedia FQDN' },
    { id: 'fqdn-roblox', deviceId: 'global', name: 'FQDN-Roblox', type: 'fqdn', value: 'roblox.com', zone: 'any', comment: 'Roblox FQDN' },
    { id: 'fqdn-openai', deviceId: 'global', name: 'FQDN-OpenAI', type: 'fqdn', value: 'openai.com', zone: 'any', comment: 'ChatGPT / OpenAI FQDN' },
    { id: 'fqdn-github', deviceId: 'global', name: 'FQDN-GitHub', type: 'fqdn', value: 'github.com', zone: 'any', comment: 'GitHub FQDN' },
    // Additional Streaming, Gaming & Social Media Web Apps
    { id: 'fqdn-disneyplus', deviceId: 'global', name: 'FQDN-DisneyPlus', type: 'fqdn', value: 'disneyplus.com', zone: 'any', comment: 'Streaming: Disney+ Hotstar' },
    { id: 'fqdn-vidio', deviceId: 'global', name: 'FQDN-Vidio', type: 'fqdn', value: 'vidio.com', zone: 'any', comment: 'Streaming: Vidio' },
    { id: 'fqdn-viu', deviceId: 'global', name: 'FQDN-Viu', type: 'fqdn', value: 'viu.com', zone: 'any', comment: 'Streaming: Viu' },
    { id: 'fqdn-bilibili', deviceId: 'global', name: 'FQDN-Bilibili', type: 'fqdn', value: 'bilibili.tv', zone: 'any', comment: 'Streaming: Bilibili / Bstation' },
    { id: 'fqdn-primevideo', deviceId: 'global', name: 'FQDN-PrimeVideo', type: 'fqdn', value: 'primevideo.com', zone: 'any', comment: 'Streaming: Amazon Prime Video' },
    { id: 'fqdn-spotify', deviceId: 'global', name: 'FQDN-Spotify', type: 'fqdn', value: 'spotify.com', zone: 'any', comment: 'Streaming: Spotify' },
    { id: 'fqdn-twitch', deviceId: 'global', name: 'FQDN-Twitch', type: 'fqdn', value: 'twitch.tv', zone: 'any', comment: 'Streaming: Twitch' },
    { id: 'fqdn-steam', deviceId: 'global', name: 'FQDN-Steam', type: 'fqdn', value: 'steampowered.com', zone: 'any', comment: 'Gaming: Steam' },
    { id: 'fqdn-epicgames', deviceId: 'global', name: 'FQDN-EpicGames', type: 'fqdn', value: 'epicgames.com', zone: 'any', comment: 'Gaming: Epic Games' },
    { id: 'fqdn-genshin', deviceId: 'global', name: 'FQDN-GenshinImpact', type: 'fqdn', value: 'genshin.hoyoverse.com', zone: 'any', comment: 'Gaming: Genshin Impact' },
    { id: 'fqdn-freefire', deviceId: 'global', name: 'FQDN-FreeFire', type: 'fqdn', value: 'ff.garena.com', zone: 'any', comment: 'Gaming: Free Fire / Garena' },
    { id: 'fqdn-pubg', deviceId: 'global', name: 'FQDN-PUBGMobile', type: 'fqdn', value: 'pubgmobile.com', zone: 'any', comment: 'Gaming: PUBG Mobile' },
    { id: 'fqdn-twitter', deviceId: 'global', name: 'FQDN-X-Twitter', type: 'fqdn', value: 'x.com', zone: 'any', comment: 'Social Media: X / Twitter' },
    { id: 'fqdn-threads', deviceId: 'global', name: 'FQDN-Threads', type: 'fqdn', value: 'threads.net', zone: 'any', comment: 'Social Media: Threads' },
    { id: 'fqdn-discord', deviceId: 'global', name: 'FQDN-Discord', type: 'fqdn', value: 'discord.com', zone: 'any', comment: 'Messaging / Gaming: Discord' },
  ],
  services: [
    { id: 'svc-all', name: 'ALL', category: 'General', protocol: 'any', dstPort: '', comment: 'All Traffic', builtin: true },
    { id: 'svc-http', name: 'HTTP', category: 'Web Access', protocol: 'tcp', dstPort: '80', comment: 'Web HTTP', builtin: true },
    { id: 'svc-https', name: 'HTTPS', category: 'Web Access', protocol: 'tcp', dstPort: '443', comment: 'Web HTTPS', builtin: true },
    { id: 'svc-quic', name: 'QUIC', category: 'Web Access', protocol: 'udp', dstPort: '443', comment: 'HTTP/3 QUIC', builtin: true },
    { id: 'svc-dns-udp', name: 'DNS', category: 'Network Services', protocol: 'udp', dstPort: '53', comment: 'DNS UDP/53', builtin: true },
    { id: 'svc-dns-tcp', name: 'DNS-TCP', category: 'Network Services', protocol: 'tcp', dstPort: '53', comment: 'DNS TCP/53', builtin: true },
    { id: 'svc-ping', name: 'PING', category: 'Network Services', protocol: 'icmp', dstPort: '', comment: 'ICMP Echo', builtin: true },
    { id: 'svc-ntp', name: 'NTP', category: 'Network Services', protocol: 'udp', dstPort: '123', comment: 'Time Sync', builtin: true },
    { id: 'svc-snmp', name: 'SNMP', category: 'Network Services', protocol: 'udp', dstPort: '161-162', comment: 'SNMP Monitor', builtin: true },
    { id: 'svc-ssh', name: 'SSH', category: 'Remote Admin', protocol: 'tcp', dstPort: '22', comment: 'Secure Shell', builtin: true },
    { id: 'svc-telnet', name: 'TELNET', category: 'Remote Admin', protocol: 'tcp', dstPort: '23', comment: 'Telnet Insecure', builtin: true },
    { id: 'svc-rdp', name: 'RDP', category: 'Remote Admin', protocol: 'tcp', dstPort: '3389', comment: 'Remote Desktop', builtin: true },
    { id: 'svc-winbox', name: 'WINBOX', category: 'Remote Admin', protocol: 'tcp', dstPort: '8291', comment: 'MikroTik Winbox', builtin: true },
    { id: 'svc-ftp', name: 'FTP', category: 'File Access', protocol: 'tcp', dstPort: '20-21', comment: 'File Transfer', builtin: true },
    { id: 'svc-smb', name: 'SMB', category: 'File Access', protocol: 'tcp', dstPort: '139,445', comment: 'Windows Share', builtin: true },
    { id: 'svc-smtp', name: 'SMTP', category: 'Email', protocol: 'tcp', dstPort: '25,465,587', comment: 'Mail Send', builtin: true },
    { id: 'svc-imap', name: 'IMAPS', category: 'Email', protocol: 'tcp', dstPort: '993', comment: 'Mail IMAP SSL', builtin: true },
    { id: 'svc-mysql', name: 'MYSQL', category: 'Database', protocol: 'tcp', dstPort: '3306', comment: 'MySQL/MariaDB', builtin: true },
    { id: 'svc-bt', name: 'BITTORRENT', category: 'P2P', protocol: 'tcp', dstPort: '6881-6889', comment: 'P2P BitTorrent', builtin: true },
  ],
  schedules: [
    { id: 'sched-always', name: 'always', startTime: '00:00:00', endTime: '23:59:59', days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], comment: 'Active 24/7', builtin: true },
    { id: 'sched-work', name: 'Jam-Kerja', startTime: '08:00:00', endTime: '17:00:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], comment: 'Senin–Jumat 08:00–17:00' },
    { id: 'sched-kuliah', name: 'Jam-Kuliah-Lab', startTime: '07:30:00', endTime: '16:30:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], comment: 'Jam praktikum Lab UKDW' },
    { id: 'sched-malam', name: 'Jam-Malam', startTime: '18:00:00', endTime: '23:59:59', days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], comment: 'Malam hari 18:00–23:59' },
  ],
  profiles: [
    {
      id: 'prof-app-social',
      name: 'Block-Social-Media',
      type: 'app',
      apps: ['tiktok', 'instagram', 'facebook', 'twitter', 'reddit'],
      customDomains: [],
      comment: 'Blokir semua media sosial (TikTok, IG, FB, X)',
    },
    {
      id: 'prof-app-gaming',
      name: 'Block-Gaming-Stream',
      type: 'app',
      apps: ['mobile-legends', 'roblox', 'steam', 'valorant', 'youtube', 'netflix', 'twitch'],
      customDomains: [],
      comment: 'Blokir game online & streaming video saat jam kerja/kuliah',
    },
    {
      id: 'prof-app-all-vpn',
      name: 'Block-All-VPN',
      type: 'app',
      apps: ['cloudflare-warp', 'exitlag', 'vpn-protocols', 'vpn-proxy', 'dns-bypass-doh'],
      customDomains: [],
      comment: 'Blokir semua VPN: Cloudflare WARP, ExitLag, WireGuard/OpenVPN/L2TP/IPSec, Nord/Proton/Psiphon/Tor, & DoH bypass',
    },
    {
      id: 'prof-app-risk',
      name: 'Block-P2P-VPN',
      type: 'app',
      apps: ['bittorrent', 'vpn-proxy'],
      customDomains: [],
      comment: 'Blokir BitTorrent & Public VPN/Tor',
    },
    {
      id: 'prof-web-strict',
      name: 'Web-Filter-Strict',
      type: 'web',
      apps: [],
      customDomains: ['shopee.co.id', 'tokopedia.com', 'lazada.co.id'],
      comment: 'Filter website belanja & distraksi',
    },
  ],
  policies: {}, // keyed by deviceId -> array of FortiGate-style policies
};

function loadStore() {
  try {
    if (!fs.existsSync(FORTI_FILE)) {
      fs.writeFileSync(FORTI_FILE, JSON.stringify(DEFAULT_DATA, null, 2));
      return JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
    const parsed = JSON.parse(fs.readFileSync(FORTI_FILE, 'utf8'));
    // Merge any new default FQDN objects if missing from older saved file
    const savedAddrs = parsed.addresses || DEFAULT_DATA.addresses;
    const existingIds = new Set(savedAddrs.map((a) => a.id));
    for (const def of DEFAULT_DATA.addresses) {
      if (def.type === 'fqdn' && !existingIds.has(def.id)) {
        savedAddrs.push(def);
      }
    }
    const savedProfiles = parsed.profiles || DEFAULT_DATA.profiles;
    const existingProfIds = new Set(savedProfiles.map((p) => p.id));
    for (const def of DEFAULT_DATA.profiles) {
      if (!existingProfIds.has(def.id)) {
        savedProfiles.push(def);
      }
    }
    return {
      zones: parsed.zones || DEFAULT_DATA.zones,
      addresses: savedAddrs,
      services: parsed.services || DEFAULT_DATA.services,
      schedules: parsed.schedules || DEFAULT_DATA.schedules,
      profiles: savedProfiles,
      policies: parsed.policies || {},
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }
}

let db = loadStore();

function saveStore() {
  fs.writeFileSync(FORTI_FILE, JSON.stringify(db, null, 2));
}

function getAllObjects(deviceId = '') {
  // Tag legacy saved objects without deviceId so CCR defaults stay scoped to gw-lab-d
  const zones = db.zones.filter((z) => {
    const owner = z.deviceId || 'gw-lab-d';
    return !deviceId || owner === 'global' || owner === deviceId;
  });
  const addresses = db.addresses.filter((a) => {
    const owner = a.deviceId || (a.id === 'addr-all' || a.type === 'fqdn' ? 'global' : 'gw-lab-d');
    return !deviceId || owner === 'global' || owner === deviceId;
  });
  return {
    zones,
    addresses,
    services: db.services,
    schedules: db.schedules,
    profiles: db.profiles,
    appCatalog: fw.APP_CATALOG,
  };
}

// Generic CRUD for objects (zones, addresses, services, schedules, profiles)
function upsertObject(collection, item) {
  if (!db[collection]) throw new Error(`Unknown collection: ${collection}`);
  const id = item.id || `${collection.slice(0, 4)}-${crypto.randomBytes(4).toString('hex')}`;
  const rec = { ...item, id, updatedAt: new Date().toISOString() };
  const idx = db[collection].findIndex((x) => x.id === id);
  if (idx >= 0) db[collection][idx] = rec;
  else db[collection].push(rec);
  saveStore();
  return rec;
}

function deleteObject(collection, id) {
  if (!db[collection]) throw new Error(`Unknown collection: ${collection}`);
  db[collection] = db[collection].filter((x) => x.id !== id || x.builtin);
  saveStore();
  return { ok: true };
}

/**
 * Format schedule object into MikroTik `time=` string (e.g. "08:00:00-17:00:00,mon,tue,wed,thu,fri")
 */
function scheduleToRosTime(sched) {
  if (!sched || sched.id === 'sched-always' || sched.name === 'always') return '';
  const start = sched.startTime || '00:00:00';
  const end = sched.endTime || '23:59:59';
  const days = (sched.days && sched.days.length > 0 ? sched.days : ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']).join(',');
  return `${start}-${end},${days}`;
}

/**
 * Sync a Zone to MikroTik /interface list
 */
async function syncZoneToRouter(dev, zone) {
  const cmds = [
    `:if ([:len [/interface list find name=${mt.rosStr(zone.name)}]] = 0) do={ /interface list add name=${mt.rosStr(zone.name)} comment=${mt.rosStr(`FortiZone: ${zone.comment || ''}`)} }`,
    `/interface list member remove [find list=${mt.rosStr(zone.name)}]`,
  ];
  for (const iface of zone.interfaces || []) {
    cmds.push(`/interface list member add list=${mt.rosStr(zone.name)} interface=${mt.rosStr(iface)}`);
  }
  for (const cmd of cmds) {
    await mt.exec(dev, cmd);
  }
}

/**
 * Sync Address Objects to MikroTik /ip firewall address-list for a policy
 */
async function syncAddressListToRouter(dev, listName, addrIds, manualValues = []) {
  await mt.exec(dev, `/ip firewall address-list remove [find list=${mt.rosStr(listName)} dynamic=no]`);
  const fqdns = [];
  for (const aid of addrIds) {
    const obj = db.addresses.find((a) => a.id === aid);
    if (!obj || obj.value === '0.0.0.0/0') continue;
    const cleanVal = obj.value.replace(/^\*\./, '');
    await mt.exec(
      dev,
      `:if ([:len [/ip firewall address-list find list=${mt.rosStr(listName)} address=${mt.rosStr(cleanVal)}]] = 0) do={ /ip firewall address-list add list=${mt.rosStr(listName)} address=${mt.rosStr(cleanVal)} comment=${mt.rosStr(`FortiObj: ${obj.name}`)} }`
    );
    if (obj.type === 'fqdn') fqdns.push(cleanVal);
  }
  for (const val of manualValues || []) {
    const v = String(val || '').trim();
    if (!v || v === '0.0.0.0/0') continue;
    const cleanVal = v.replace(/^\*\./, '');
    await mt.exec(
      dev,
      `:if ([:len [/ip firewall address-list find list=${mt.rosStr(listName)} address=${mt.rosStr(cleanVal)}]] = 0) do={ /ip firewall address-list add list=${mt.rosStr(listName)} address=${mt.rosStr(cleanVal)} comment=${mt.rosStr(`FortiManual: ${v}`)} }`
    );
    if (/[a-zA-Z]/.test(cleanVal)) fqdns.push(cleanVal);
  }
  return fqdns;
}

/**
 * Get all FortiGate-style policies for a device, enriched with live MikroTik hit counters
 */
async function getDevicePolicies(dev) {
  const list = db.policies[dev.id] || [];
  let fwState = { rules: [], interfaces: [] };
  try {
    fwState = await fw.getFirewallState(dev);
  } catch {}

  // Aggregate hit counters per [FORTI:POL:<id>] (filter + raw DPI rules!)
  let rawRules = [];
  try {
    const rawOut = await mt.exec(dev, '/ip firewall raw print terse; :put "---RSTATS---"; /ip firewall raw print stats without-paging', 12000);
    const [rTerse, rStats = ''] = rawOut.stdout.split('---RSTATS---');
    rawRules = mt.parseTerse(rTerse);
    const rStatsByIdx = {};
    for (const raw of rStats.split('\n')) {
      const m = raw.trim().match(/^(\d+)\s+(?:[A-Z]+\s+)*\S+\s+\S+\s+([\d\s]+?)\s{2,}([\d\s]+)$/);
      if (m) {
        rStatsByIdx[Number(m[1])] = {
          bytes: parseInt(m[2].replace(/\s+/g, ''), 10) || 0,
          packets: parseInt(m[3].replace(/\s+/g, ''), 10) || 0,
        };
      }
    }
    for (const r of rawRules) {
      const st = rStatsByIdx[r._index];
      if (st) { r.bytes = st.bytes; r.packets = st.packets; }
    }
  } catch {}

  const hitsByPol = {};
  for (const r of [...(fwState.rules || []), ...rawRules]) {
    const m = (r.comment || '').match(/\[FORTI:POL:([a-z0-9_-]+)\]/i);
    if (m) {
      const pid = m[1];
      if (!hitsByPol[pid]) hitsByPol[pid] = { packets: 0, bytes: 0, ruleCount: 0 };
      hitsByPol[pid].packets += Number(r.packets || 0);
      hitsByPol[pid].bytes += Number(r.bytes || 0);
      hitsByPol[pid].ruleCount += 1;
    }
  }

  const enriched = list.map((p, idx) => ({
    ...p,
    seq: idx + 1,
    hits: hitsByPol[p.id] || { packets: 0, bytes: 0, ruleCount: 0 },
  }));

  return {
    policies: enriched,
    interfaces: fwState.interfaces || [],
    rawRules: fwState.rules || [],
    objects: getAllObjects(dev.id),
  };
}

/**
 * Compile a single FortiGate policy into MikroTik RouterOS commands (placed at top when called in reverse order)
 */
async function compileAndPushSinglePolicy(dev, policy) {
  const id = policy.id;
  const tag = `[FORTI:POL:${id}] ${policy.name}`;
  const cmds = [];

  // 1. Resolve Incoming / Outgoing interface or zone
  const matchArgs = [];
  if (policy.incoming && policy.incoming !== 'any') {
    if (policy.incoming.startsWith('zone:')) {
      const z = db.zones.find((x) => x.id === policy.incoming.slice(5));
      if (z) {
        await syncZoneToRouter(dev, z);
        matchArgs.push(`in-interface-list=${mt.rosStr(z.name)}`);
      }
    } else {
      matchArgs.push(`in-interface=${mt.rosStr(policy.incoming)}`);
    }
  }

  if (policy.outgoing && policy.outgoing !== 'any') {
    if (policy.outgoing.startsWith('zone:')) {
      const z = db.zones.find((x) => x.id === policy.outgoing.slice(5));
      if (z) {
        await syncZoneToRouter(dev, z);
        matchArgs.push(`out-interface-list=${mt.rosStr(z.name)}`);
      }
    } else {
      matchArgs.push(`out-interface=${mt.rosStr(policy.outgoing)}`);
    }
  }

  // 2. Resolve Source & Destination Address Objects + Manual IPs/Subnets/FQDNs
  const hasSpecificSrc = (policy.sourceIds || []).some((sid) => sid !== 'addr-all') || (policy.manualSources || []).length > 0;
  if (hasSpecificSrc) {
    const srcList = `forti-${id}-src`;
    await syncAddressListToRouter(dev, srcList, policy.sourceIds || [], policy.manualSources || []);
    matchArgs.push(`src-address-list=${mt.rosStr(srcList)}`);
  }

  const hasSpecificDst = (policy.destIds || []).some((did) => did !== 'addr-all') || (policy.manualDests || []).length > 0;
  let dstFqdns = [];
  if (hasSpecificDst) {
    const dstList = `forti-${id}-dst`;
    dstFqdns = await syncAddressListToRouter(dev, dstList, policy.destIds || [], policy.manualDests || []);
    matchArgs.push(`dst-address-list=${mt.rosStr(dstList)}`);
  }

  // 3. Schedule (Time Template)
  const sched = db.schedules.find((s) => s.id === policy.scheduleId);
  const rosTime = scheduleToRosTime(sched);
  if (rosTime) matchArgs.push(`time=${mt.rosStr(rosTime)}`);

  const disabledFlag = policy.enabled ? 'disabled=no' : 'disabled=yes';
  const logFlag = policy.log ? `log=yes log-prefix=${mt.rosStr(`FORTI-${id}:`)}` : 'log=no';
  const baseScope = [...matchArgs, disabledFlag, logFlag].join(' ');

  // 4. Security Profiles + 1-by-1 Selected Apps + Custom FQDNs
  const appDomains = [];
  const tlsPatterns = [];
  const dpiKeywords = [];
  const extraPorts = [];

  for (const appId of policy.selectedApps || []) {
    const cat = fw.APP_CATALOG.find((a) => a.id === appId);
    if (cat) {
      appDomains.push(...cat.domains);
      tlsPatterns.push(...(cat.tlsPatterns || []));
      dpiKeywords.push(...(cat.dpiKeywords || cat.domains.slice(0, 4)));
      if (cat.extraPorts) extraPorts.push(...cat.extraPorts);
    }
  }
  for (const fqdn of policy.customFqdns || []) {
    const clean = fqdn.trim().toLowerCase().replace(/^\*\./, '');
    if (clean) {
      appDomains.push(clean);
      tlsPatterns.push(`*${clean}*`);
      dpiKeywords.push(clean);
    }
  }
  const profileIds = [policy.appProfileId, policy.webProfileId].filter(Boolean);
  for (const pid of profileIds) {
    const prof = db.profiles.find((p) => p.id === pid);
    if (!prof) continue;
    for (const appId of prof.apps || []) {
      const cat = fw.APP_CATALOG.find((a) => a.id === appId);
      if (cat) {
        appDomains.push(...cat.domains);
        tlsPatterns.push(...(cat.tlsPatterns || []));
        dpiKeywords.push(...(cat.dpiKeywords || cat.domains.slice(0, 4)));
        if (cat.extraPorts) extraPorts.push(...cat.extraPorts);
      }
    }
    for (const dom of prof.customDomains || []) {
      const clean = dom.trim().toLowerCase().replace(/^\*\./, '');
      if (clean) {
        appDomains.push(clean);
        tlsPatterns.push(`*${clean}*`);
        dpiKeywords.push(clean);
      }
    }
  }

  const hasAppOrWebFilter = appDomains.length > 0 || tlsPatterns.length > 0 || extraPorts.length > 0;

  const addTopFilter = (ruleArgs) =>
    `:if ([:len [/ip firewall filter find]] > 0) do={ /ip firewall filter add ${ruleArgs} place-before=[:pick [/ip firewall filter find] 0] } else={ /ip firewall filter add ${ruleArgs} }`;
  const addTopRaw = (ruleArgs) =>
    `:if ([:len [/ip firewall raw find]] > 0) do={ /ip firewall raw add ${ruleArgs} place-before=[:pick [/ip firewall raw find] 0] } else={ /ip firewall raw add ${ruleArgs} }`;

  // Note: /ip firewall raw prerouting does NOT allow out-interface or out-interface-list!
  const rawMatchArgs = matchArgs.filter((a) => !a.startsWith('out-interface'));
  const rawScope = [...rawMatchArgs, disabledFlag, logFlag].join(' ');
  const useDpi = policy.dpi !== false;

  // Build this policy's filter rules in intended top-down order, then push in reverse via place-before=[:pick [find] 0]
  const policyFilterRules = [];
  const policyRawRules = [];

  if (hasAppOrWebFilter) {
    const uniqDoms = Array.from(new Set(appDomains));
    if (uniqDoms.length > 0) {
      const profList = `forti-${id}-app`;
      cmds.push(`/ip firewall address-list remove [find list=${mt.rosStr(profList)} dynamic=no]`);
      for (const d of uniqDoms) {
        cmds.push(`:if ([:len [/ip firewall address-list find list=${mt.rosStr(profList)} address=${mt.rosStr(d)}]] = 0) do={ /ip firewall address-list add list=${mt.rosStr(profList)} address=${mt.rosStr(d)} comment=${mt.rosStr(tag)} }`);
      }
      policyFilterRules.push(`chain=forward dst-address-list=${mt.rosStr(profList)} action=drop ${baseScope} comment=${mt.rosStr(`${tag} [APP-LIST]`)}`);
      if (useDpi) {
        policyRawRules.push(`chain=prerouting dst-address-list=${mt.rosStr(profList)} action=drop ${rawScope} comment=${mt.rosStr(`${tag} [RAW-LIST]`)}`);
      }
    }
    const uniqTls = Array.from(new Set(tlsPatterns)).slice(0, 16);
    if (uniqTls.length > 0) {
      policyFilterRules.push(`chain=forward protocol=udp dst-port=443 action=drop ${baseScope} comment=${mt.rosStr(`${tag} [QUIC-FALLBACK]`)}`);
      if (useDpi) {
        policyRawRules.push(`chain=prerouting protocol=udp dst-port=443 action=drop ${rawScope} comment=${mt.rosStr(`${tag} [RAW-QUIC]`)}`);
      }
    }
    for (const pat of uniqTls) {
      policyFilterRules.push(`chain=forward protocol=tcp dst-port=443,5222,5228,8883 tls-host=${mt.rosStr(pat)} action=drop ${baseScope} comment=${mt.rosStr(`${tag} [TLS-SNI]`)}`);
      if (useDpi) {
        policyRawRules.push(`chain=prerouting protocol=tcp dst-port=443,5222,5228,8883 tls-host=${mt.rosStr(pat)} action=drop ${rawScope} comment=${mt.rosStr(`${tag} [RAW-TLS]`)}`);
      }
    }

    // Deep Packet Inspection (L7 Regex + Raw Content Payload Matching for Mobile Apps & Web!)
    const uniqKw = Array.from(new Set(dpiKeywords));
    if (useDpi && uniqKw.length > 0) {
      const escapedDoms = uniqKw.slice(0, 20).map((d) => d.replace(/\./g, '\\\\.')).join('|');
      const l7Name = `forti-dpi-${id}`;
      cmds.push(`/ip firewall layer7-protocol remove [find name=${mt.rosStr(l7Name)}]`);
      cmds.push(`/ip firewall layer7-protocol add name=${mt.rosStr(l7Name)} regexp="^.+(\\\\b|\\\\.)(${escapedDoms}).*\\$" comment=${mt.rosStr(tag)}`);
      policyFilterRules.push(`chain=forward layer7-protocol=${mt.rosStr(l7Name)} action=drop ${baseScope} comment=${mt.rosStr(`${tag} [L7-DPI]`)}`);

      // Raw payload content inspection across web + mobile app ports (80,443,5222,5228,8883)
      for (const kw of uniqKw.slice(0, 10)) {
        policyRawRules.push(`chain=prerouting protocol=tcp dst-port=80,443,5222,5228,8883 content=${mt.rosStr(kw)} action=drop ${rawScope} comment=${mt.rosStr(`${tag} [RAW-DPI:${kw}]`)}`);
      }
    }

    // Block DoH (DNS-over-HTTPS) so browsers/phones cannot bypass DNS inspection
    if (policy.blockDoh) {
      const dohList = `forti-doh-servers`;
      const dohIps = ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9', '149.112.112.112'];
      for (const ip of dohIps) {
        cmds.push(`:if ([:len [/ip firewall address-list find list=${mt.rosStr(dohList)} address=${mt.rosStr(ip)}]] = 0) do={ /ip firewall address-list add list=${mt.rosStr(dohList)} address=${mt.rosStr(ip)} comment="Public DoH" }`);
      }
      policyRawRules.push(`chain=prerouting protocol=tcp dst-port=443,853 dst-address-list=${mt.rosStr(dohList)} action=drop ${rawScope} comment=${mt.rosStr(`${tag} [DOH-SHIELD]`)}`);
      policyRawRules.push(`chain=prerouting protocol=udp dst-port=443,853 dst-address-list=${mt.rosStr(dohList)} action=drop ${rawScope} comment=${mt.rosStr(`${tag} [DOH-SHIELD]`)}`);
    }

    for (const ep of extraPorts) {
      policyFilterRules.push(`chain=forward protocol=${ep.protocol} dst-port=${mt.rosStr(ep.dstPort)} action=drop ${baseScope} comment=${mt.rosStr(`${tag} [APP-PORT]`)}`);
    }
  }

  if (policy.action === 'deny' && dstFqdns.length > 0) {
    const scopeWithoutDst = matchArgs.filter((a) => !a.startsWith('dst-address-list=')).concat([disabledFlag, logFlag]).join(' ');
    policyFilterRules.push(`chain=forward protocol=udp dst-port=443 action=drop ${scopeWithoutDst} comment=${mt.rosStr(`${tag} [FQDN-QUIC]`)}`);
    for (const fq of Array.from(new Set(dstFqdns)).slice(0, 8)) {
      policyFilterRules.push(`chain=forward protocol=tcp dst-port=443 tls-host=${mt.rosStr(`*${fq}`)} action=drop ${scopeWithoutDst} comment=${mt.rosStr(`${tag} [FQDN-SNI:${fq}]`)}`);
    }
  }

  // Main L3/L4 Policy Action Rules (placed AFTER any App/Web drops attached to this policy)
  const rosAction = policy.action === 'accept' ? 'accept' : 'drop';
  const hasAllSvc = (policy.serviceIds || ['svc-all']).includes('svc-all');
  const skipBlanketDrop = policy.action === 'deny' && hasAppOrWebFilter && !hasSpecificDst && hasAllSvc;

  if (!skipBlanketDrop) {
    if (hasAllSvc) {
      policyFilterRules.push(`chain=forward action=${rosAction} ${baseScope} comment=${mt.rosStr(`${tag} (ALL)`)}`);
    } else {
      for (const sid of policy.serviceIds || []) {
        const svc = db.services.find((s) => s.id === sid);
        if (!svc) continue;
        const svcArgs = [];
        if (svc.protocol && svc.protocol !== 'any') svcArgs.push(`protocol=${svc.protocol}`);
        if (svc.dstPort && (svc.protocol === 'tcp' || svc.protocol === 'udp')) svcArgs.push(`dst-port=${mt.rosStr(svc.dstPort)}`);
        policyFilterRules.push(`chain=forward ${svcArgs.join(' ')} action=${rosAction} ${baseScope} comment=${mt.rosStr(`${tag} (${svc.name})`)}`);
      }
    }
  }

  // Push raw DPI rules in reverse so first ends up at top
  for (let i = policyRawRules.length - 1; i >= 0; i--) {
    cmds.push(addTopRaw(policyRawRules[i]));
  }

  // Push filter rules in reverse so the first rule in policyFilterRules ends up at the very top!
  for (let i = policyFilterRules.length - 1; i >= 0; i--) {
    cmds.push(addTopFilter(policyFilterRules[i]));
  }

  // NAT Option
  if (policy.nat && policy.action === 'accept') {
    const natArgs = [];
    if (policy.outgoing && policy.outgoing !== 'any') {
      if (policy.outgoing.startsWith('zone:')) {
        const z = db.zones.find((x) => x.id === policy.outgoing.slice(5));
        if (z) natArgs.push(`out-interface-list=${mt.rosStr(z.name)}`);
      } else {
        natArgs.push(`out-interface=${mt.rosStr(policy.outgoing)}`);
      }
    }
    if (hasSpecificSrc) natArgs.push(`src-address-list=${mt.rosStr(`forti-${id}-src`)}`);
    cmds.push(
      `/ip firewall nat add chain=srcnat ${natArgs.join(' ')} action=masquerade ${disabledFlag} comment=${mt.rosStr(`${tag} (NAT)`)}`
    );
  }

  const results = [];
  for (const cmd of cmds) {
    const out = await mt.exec(dev, cmd);
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return results;
}

/**
 * Re-sync ALL FortiGate policies for this device in EXACT top-to-bottom sequence!
 * Guarantees Policy #1 in UI is ALWAYS Rule #0 on MikroTik, Policy #2 is below it, ..., Policy #N at the bottom!
 */
async function syncAllPoliciesToRouter(dev) {
  const list = db.policies[dev.id] || [];
  // Clean all existing [FORTI:POL:...] rules & old IPS forward whitelist bypass
  await mt.exec(dev, `/ip firewall filter remove [find comment~${mt.rosStr('\\[FORTI:POL:')}]`);
  await mt.exec(dev, `/ip firewall raw remove [find comment~${mt.rosStr('\\[FORTI:POL:')}]`);
  await mt.exec(dev, `/ip firewall layer7-protocol remove [find name~${mt.rosStr('^forti-dpi-')}]`);
  await mt.exec(dev, `/ip firewall filter remove [find comment="[IPS:BASE] Whitelist Bypass (Forward)"]`);
  await mt.exec(dev, `/ip firewall nat remove [find comment~${mt.rosStr('\\[FORTI:POL:')}]`);
  await mt.exec(dev, `/ip firewall address-list remove [find list~${mt.rosStr('^forti-pol-')}]`);

  // Push from BOTTOM (#N) up to TOP (#1) using place-before=0 so #1 ends up at index 0!
  const allResults = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const res = await compileAndPushSinglePolicy(dev, list[i]);
    allResults.push(...res);
  }
  return allResults;
}

/**
 * Compile and Deploy a FortiGate Firewall Policy onto MikroTik RouterOS (with insert above/below support!)
 */
async function deployPolicy(dev, input) {
  if (!db.policies[dev.id]) db.policies[dev.id] = [];

  const id = input.id || 'pol-' + crypto.randomBytes(3).toString('hex');
  const policy = {
    id,
    name: input.name || 'New Security Policy',
    incoming: input.incoming || 'any',
    outgoing: input.outgoing || 'any',
    sourceIds: input.sourceIds?.length ? input.sourceIds : ['addr-all'],
    manualSources: Array.isArray(input.manualSources) ? input.manualSources.filter(Boolean) : [],
    destIds: input.destIds?.length ? input.destIds : ['addr-all'],
    manualDests: Array.isArray(input.manualDests) ? input.manualDests.filter(Boolean) : [],
    scheduleId: input.scheduleId || 'sched-always',
    serviceIds: input.serviceIds?.length ? input.serviceIds : ['svc-all'],
    action: input.action === 'accept' ? 'accept' : 'deny',
    nat: Boolean(input.nat),
    selectedApps: Array.isArray(input.selectedApps) ? input.selectedApps.filter(Boolean) : [],
    customFqdns: Array.isArray(input.customFqdns) ? input.customFqdns.filter(Boolean) : [],
    appProfileId: input.appProfileId || '',
    webProfileId: input.webProfileId || '',
    dpi: input.dpi !== false,
    blockDoh: Boolean(input.blockDoh),
    dnsFilter: Boolean(input.dnsFilter),
    log: input.log !== false,
    logMode: input.logMode || 'all',
    comment: input.comment || '',
    enabled: input.enabled !== false,
    updatedAt: new Date().toISOString(),
  };

  const list = db.policies[dev.id];
  const existingIdx = list.findIndex((p) => p.id === id);
  if (existingIdx >= 0) {
    list[existingIdx] = policy;
  } else {
    const pos = input.insertPosition || 'top';
    const anchorIdx = input.anchorId ? list.findIndex((p) => p.id === input.anchorId) : -1;
    if (pos === 'above' && anchorIdx >= 0) {
      list.splice(anchorIdx, 0, policy);
    } else if (pos === 'below' && anchorIdx >= 0) {
      list.splice(anchorIdx + 1, 0, policy);
    } else if (pos === 'bottom') {
      list.push(policy);
    } else {
      list.unshift(policy);
    }
  }
  saveStore();

  // Sync full top-down order onto MikroTik so #1 is ALWAYS above #2!
  const results = await syncAllPoliciesToRouter(dev);
  return { policy, results };
}

/**
 * Reorder policies (Drag & Drop or Move Up/Down) and immediately sync exact top-down order to MikroTik!
 */
async function reorderPolicies(dev, orderedIds = []) {
  const list = db.policies[dev.id] || [];
  const byId = new Map(list.map((p) => [p.id, p]));
  const next = [];
  for (const pid of orderedIds) {
    if (byId.has(pid)) {
      next.push(byId.get(pid));
      byId.delete(pid);
    }
  }
  // Keep any remaining policies not listed
  for (const rem of byId.values()) next.push(rem);
  db.policies[dev.id] = next;
  saveStore();

  await syncAllPoliciesToRouter(dev);
  return { ok: true, count: next.length };
}

async function togglePolicy(dev, policyId, enabled) {
  const list = db.policies[dev.id] || [];
  const pol = list.find((p) => p.id === policyId);
  if (!pol) throw new Error('Policy not found');
  pol.enabled = Boolean(enabled);
  saveStore();
  const flag = pol.enabled ? 'no' : 'yes';
  await mt.exec(dev, `/ip firewall filter set [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}] disabled=${flag}`);
  await mt.exec(dev, `/ip firewall raw set [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}] disabled=${flag}`);
  await mt.exec(dev, `/ip firewall nat set [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}] disabled=${flag}`);
  return pol;
}

async function deletePolicy(dev, policyId) {
  if (db.policies[dev.id]) {
    db.policies[dev.id] = db.policies[dev.id].filter((p) => p.id !== policyId);
    saveStore();
  }
  await mt.exec(dev, `/ip firewall filter remove [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}]`);
  await mt.exec(dev, `/ip firewall raw remove [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}]`);
  await mt.exec(dev, `/ip firewall layer7-protocol remove [find name=${mt.rosStr(`forti-dpi-${policyId}`)}]`);
  await mt.exec(dev, `/ip firewall nat remove [find comment~${mt.rosStr(`\\[FORTI:POL:${policyId}\\]`)}]`);
  await mt.exec(dev, `/ip firewall address-list remove [find list~${mt.rosStr(`^forti-${policyId}-`)}]`);
  return { ok: true };
}

module.exports = {
  getAllObjects,
  upsertObject,
  deleteObject,
  getDevicePolicies,
  deployPolicy,
  reorderPolicies,
  syncAllPoliciesToRouter,
  togglePolicy,
  deletePolicy,
};
