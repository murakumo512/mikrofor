const crypto = require('crypto');
const mt = require('./mikrotik');

function shortId() {
  return crypto.randomBytes(3).toString('hex');
}

async function getPbrState(device) {
  const cmd = [
    '/interface print terse',
    ':put "---ADDR---"',
    '/ip address print terse',
    ':put "---MANGLE---"',
    '/ip firewall mangle print terse',
    ':put "---ROUTE---"',
    '/ip route print terse',
    ':put "---NAT---"',
    '/ip firewall nat print terse where comment~"\\\\[PBR"',
    ':put "---NETWATCH---"',
    '/tool netwatch print terse',
  ].join('; ');

  const { stdout } = await mt.exec(device, cmd);
  const splitPart = (str, marker) => {
    const idx = str.indexOf(marker);
    if (idx === -1) return [str, ''];
    return [str.slice(0, idx), str.slice(idx + marker.length)];
  };

  const [ifPart, r1] = splitPart(stdout, '---ADDR---');
  const [addrPart, r2] = splitPart(r1, '---MANGLE---');
  const [manglePart, r3] = splitPart(r2, '---ROUTE---');
  const [routePart, r4] = splitPart(r3, '---NAT---');
  const [natPart, netwatchPart] = splitPart(r4, '---NETWATCH---');

  const interfaces = mt.parseTerse(ifPart).map((i) => ({
    name: i.name,
    type: i.type,
    running: i.running,
    disabled: i.disabled,
    comment: i.comment || '',
  }));

  const seenCidr = new Set();
  const subnets = [];
  for (const a of mt.parseTerse(addrPart)) {
    if (a.disabled) continue;
    const prefix = (a.address || '').split('/')[1];
    const cidr = a.network && prefix ? `${a.network}/${prefix}` : a.address;
    if (!cidr || seenCidr.has(cidr)) continue;
    seenCidr.add(cidr);
    subnets.push({ cidr, iface: a.interface || 'unknown', comment: a.comment || '' });
  }

  const allMangles = mt.parseTerse(manglePart);
  const allRoutes = mt.parseTerse(routePart);
  const natRules = mt.parseTerse(natPart);
  const netwatch = mt.parseTerse(netwatchPart);

  const mangleRules = allMangles.filter((m) => (m.comment || '').includes('[PBR'));
  const routes = allRoutes.filter((r) => (r.comment || '').includes('[PBR'));

  // All live PBR/LB/Failover configs on router (including manual Winbox/CLI rules)
  const routerMangles = allMangles.filter(
    (m) =>
      m.action === 'mark-routing' ||
      m.action === 'mark-connection' ||
      Boolean(m['per-connection-classifier']) ||
      Boolean(m['new-routing-mark']) ||
      (m.comment || '').includes('[PBR')
  );
  const routerRoutes = allRoutes.filter(
    (r) =>
      r['dst-address'] === '0.0.0.0/0' ||
      (r['routing-table'] && r['routing-table'] !== 'main') ||
      Boolean(r['check-gateway']) ||
      (r.comment || '').includes('[PBR')
  );

  // Group all PBR items by tag ID: [PBR-STEER:<id>], [PBR-FAILOVER:<id>], [PBR-LB:<id>]
  const groups = new Map();
  const ensureGroup = (id, kind, name) => {
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        kind,
        name: name || id,
        enabled: false,
        details: [],
        mangleCount: 0,
        routeCount: 0,
        natCount: 0,
      });
    }
    return groups.get(id);
  };

  for (const m of mangleRules) {
    const match = (m.comment || '').match(/\[PBR-(STEER|LB):([a-z0-9_-]+)\]\s*(.*)/i);
    if (!match) continue;
    const kind = match[1].toLowerCase();
    const id = match[2];
    const g = ensureGroup(id, kind, match[3]);
    g.mangleCount += 1;
    if (!m.disabled) g.enabled = true;
    g.details.push({
      type: 'mangle',
      src: m['src-address'] || 'all',
      dst: m['dst-address'] || 'any',
      mark: m['new-routing-mark'] || m['new-connection-mark'] || '',
      pcc: m['per-connection-classifier'] || '',
    });
  }

  for (const r of routes) {
    const match = (r.comment || '').match(/\[PBR-(STEER|FAILOVER|LB):([a-z0-9_-]+)\]\s*(.*)/i);
    if (!match) continue;
    const kind = match[1].toLowerCase();
    const id = match[2];
    const g = ensureGroup(id, kind, match[3]);
    g.routeCount += 1;
    if (!r.disabled) g.enabled = true;
    g.details.push({
      type: 'route',
      gateway: r.gateway,
      distance: r.distance,
      table: r['routing-table'] || 'main',
      active: (r._flags || '').includes('A'),
    });
  }

  for (const n of natRules) {
    const match = (n.comment || '').match(/\[PBR-(STEER|LB):([a-z0-9_-]+)\]/i);
    if (!match) continue;
    const g = ensureGroup(match[2], match[1].toLowerCase(), match[2]);
    g.natCount += 1;
  }

  return {
    interfaces,
    subnets,
    groups: Array.from(groups.values()),
    routerMangles,
    routerRoutes,
    netwatch,
  };
}

async function addSteeringRule(device, { name, srcAddress, dstAddress = '', protocol = '', dstPort = '', gateway, outInterface = '', autoNat = true }) {
  if (!gateway) throw new Error('Gateway IP ISP tujuan wajib diisi');
  const id = shortId();
  const table = `pbr-${id}`;
  const label = (name || `To-${gateway}`).trim();
  const routeComment = `[PBR-STEER:${id}] ${label}`;
  const mangleComment = `[PBR-STEER:${id}] ${label}`;

  const cmds = [
    `:do { /routing table add name=${mt.rosStr(table)} fib } on-error={}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(gateway)} routing-table=${mt.rosStr(table)} check-gateway=ping distance=1 comment=${mt.rosStr(routeComment)}`,
  ];

  const mangleParts = [
    '/ip firewall mangle add chain=prerouting',
    srcAddress && srcAddress !== '0.0.0.0/0' ? `src-address=${mt.rosStr(srcAddress)}` : '',
    dstAddress ? `dst-address=${mt.rosStr(dstAddress)}` : '',
    protocol && protocol !== 'any' ? `protocol=${mt.rosStr(protocol)}` : '',
    dstPort ? `dst-port=${mt.rosStr(dstPort)}` : '',
    'dst-address-type=!local',
    `action=mark-routing new-routing-mark=${mt.rosStr(table)} passthrough=yes`,
    `comment=${mt.rosStr(mangleComment)}`,
  ].filter(Boolean);
  cmds.push(mangleParts.join(' '));

  if (autoNat && outInterface) {
    cmds.push(
      `/ip firewall nat add chain=srcnat out-interface=${mt.rosStr(outInterface)} action=masquerade comment=${mt.rosStr(`[PBR-STEER:${id}] NAT ${label}`)}`
    );
  }

  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
      throw new Error(`RouterOS error: ${out.stdout}`);
    }
  }
  return { id, table, cmds };
}

async function setupFailover(device, { name = 'Auto-Failover', primaryGw, primaryLabel = 'ISP-Utama', secondaryGw, secondaryLabel = 'ISP-Backup', primaryIface = '', secondaryIface = '', autoNat = true }) {
  if (!primaryGw || !secondaryGw) throw new Error('Gateway ISP Utama dan ISP Backup wajib diisi');
  const id = shortId();
  const cmds = [
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(primaryGw)} distance=1 check-gateway=ping comment=${mt.rosStr(`[PBR-FAILOVER:${id}] ${name} (${primaryLabel} Primary)`)}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(secondaryGw)} distance=2 check-gateway=ping comment=${mt.rosStr(`[PBR-FAILOVER:${id}] ${name} (${secondaryLabel} Backup)`)}`,
  ];
  if (autoNat && primaryIface) {
    cmds.push(`/ip firewall nat add chain=srcnat out-interface=${mt.rosStr(primaryIface)} action=masquerade comment=${mt.rosStr(`[PBR-FAILOVER:${id}] NAT ${primaryLabel}`)}`);
  }
  if (autoNat && secondaryIface) {
    cmds.push(`/ip firewall nat add chain=srcnat out-interface=${mt.rosStr(secondaryIface)} action=masquerade comment=${mt.rosStr(`[PBR-FAILOVER:${id}] NAT ${secondaryLabel}`)}`);
  }
  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
      throw new Error(`RouterOS error: ${out.stdout}`);
    }
  }
  return { id, cmds };
}

async function setupLoadBalance(device, { name = 'PCC-LoadBalance', srcAddress = '0.0.0.0/0', isp1Gw, isp1Iface = '', isp1Weight = 1, isp2Gw, isp2Iface = '', isp2Weight = 1, autoNat = true }) {
  if (!isp1Gw || !isp2Gw) throw new Error('Gateway ISP 1 dan ISP 2 wajib diisi');
  const w1 = Math.max(1, Math.min(4, Number(isp1Weight) || 1));
  const w2 = Math.max(1, Math.min(4, Number(isp2Weight) || 1));
  const total = w1 + w2;
  const id = shortId();
  const t1 = `pbr-lb1-${id}`;
  const t2 = `pbr-lb2-${id}`;
  const cmt = `[PBR-LB:${id}] ${name}`;

  const cmds = [
    `:do { /routing table add name=${mt.rosStr(t1)} fib } on-error={}`,
    `:do { /routing table add name=${mt.rosStr(t2)} fib } on-error={}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(isp1Gw)} routing-table=${mt.rosStr(t1)} check-gateway=ping distance=1 comment=${mt.rosStr(`${cmt} (ISP1)`)}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(isp2Gw)} routing-table=${mt.rosStr(t2)} check-gateway=ping distance=1 comment=${mt.rosStr(`${cmt} (ISP2)`)}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(isp1Gw)} distance=1 check-gateway=ping comment=${mt.rosStr(`${cmt} Fallback-1`)}`,
    `/ip route add dst-address=0.0.0.0/0 gateway=${mt.rosStr(isp2Gw)} distance=2 check-gateway=ping comment=${mt.rosStr(`${cmt} Fallback-2`)}`,
  ];

  const srcPart = srcAddress && srcAddress !== '0.0.0.0/0' ? `src-address=${mt.rosStr(srcAddress)} ` : '';
  for (let i = 0; i < total; i++) {
    const isIsp1 = i < w1;
    const connMark = isIsp1 ? `cm-lb1-${id}` : `cm-lb2-${id}`;
    cmds.push(
      `/ip firewall mangle add chain=prerouting ${srcPart}dst-address-type=!local connection-mark=no-mark per-connection-classifier=both-addresses-and-ports:${total}/${i} action=mark-connection new-connection-mark=${mt.rosStr(connMark)} passthrough=yes comment=${mt.rosStr(cmt)}`
    );
  }
  cmds.push(
    `/ip firewall mangle add chain=prerouting ${srcPart}connection-mark=${mt.rosStr(`cm-lb1-${id}`)} action=mark-routing new-routing-mark=${mt.rosStr(t1)} passthrough=yes comment=${mt.rosStr(cmt)}`,
    `/ip firewall mangle add chain=prerouting ${srcPart}connection-mark=${mt.rosStr(`cm-lb2-${id}`)} action=mark-routing new-routing-mark=${mt.rosStr(t2)} passthrough=yes comment=${mt.rosStr(cmt)}`
  );

  if (autoNat && isp1Iface) {
    cmds.push(`/ip firewall nat add chain=srcnat out-interface=${mt.rosStr(isp1Iface)} action=masquerade comment=${mt.rosStr(`${cmt} NAT-1`)}`);
  }
  if (autoNat && isp2Iface) {
    cmds.push(`/ip firewall nat add chain=srcnat out-interface=${mt.rosStr(isp2Iface)} action=masquerade comment=${mt.rosStr(`${cmt} NAT-2`)}`);
  }

  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
      throw new Error(`RouterOS error: ${out.stdout}`);
    }
  }
  return { id, cmds };
}

async function togglePbrGroup(device, id, disabled) {
  const flag = disabled ? 'yes' : 'no';
  const pattern = `:${id}\\]`;
  const cmd = [
    `/ip firewall mangle set [find comment~"${pattern}"] disabled=${flag}`,
    `/ip route set [find comment~"${pattern}"] disabled=${flag}`,
  ].join('; ');
  await mt.exec(device, cmd);
  return { ok: true };
}

async function deletePbrGroup(device, id) {
  const pattern = `:${id}\\]`;
  const cmd = [
    `/ip firewall mangle remove [find comment~"${pattern}"]`,
    `/ip route remove [find comment~"${pattern}"]`,
    `/ip firewall nat remove [find comment~"${pattern}"]`,
    `:do { /routing table remove [find name~"^pbr-.*${id}$"] } on-error={}`,
  ].join('; ');
  await mt.exec(device, cmd);
  return { ok: true };
}

async function addNetwatch(device, { host, interval = '10s', timeout = '1s', upScript = '', downScript = '', comment = '' }) {
  if (!host) throw new Error('Host IP Netwatch wajib diisi');
  const parts = [
    '/tool netwatch add',
    `host=${mt.rosStr(host)}`,
    `interval=${mt.rosStr(interval || '10s')}`,
    `timeout=${mt.rosStr(timeout || '1s')}`,
    upScript ? `up-script=${mt.rosStr(upScript)}` : '',
    downScript ? `down-script=${mt.rosStr(downScript)}` : '',
    comment ? `comment=${mt.rosStr(comment)}` : '',
  ].filter(Boolean);
  const cmd = parts.join(' ');
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
    throw new Error(`RouterOS error: ${out.stdout}`);
  }
  return { ok: true, cmd };
}

async function editNetwatch(device, { originalHost, host, interval = '10s', timeout = '1s', upScript = '', downScript = '', comment = '', disabled = false }) {
  if (!originalHost) throw new Error('originalHost wajib diisi');
  const parts = [
    `host=${mt.rosStr(host || originalHost)}`,
    `interval=${mt.rosStr(interval || '10s')}`,
    `timeout=${mt.rosStr(timeout || '1s')}`,
    `up-script=${mt.rosStr(upScript)}`,
    `down-script=${mt.rosStr(downScript)}`,
    `comment=${mt.rosStr(comment)}`,
    `disabled=${disabled ? 'yes' : 'no'}`,
  ];
  const cmd = `/tool netwatch set [find host=${mt.rosStr(originalHost)}] ${parts.join(' ')}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function toggleNetwatch(device, host, disabled) {
  const cmd = `/tool netwatch set [find host=${mt.rosStr(host)}] disabled=${disabled ? 'yes' : 'no'}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function deleteNetwatch(device, host) {
  const cmd = `/tool netwatch remove [find host=${mt.rosStr(host)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

module.exports = {
  getPbrState,
  addSteeringRule,
  setupFailover,
  setupLoadBalance,
  togglePbrGroup,
  deletePbrGroup,
  addNetwatch,
  editNetwatch,
  toggleNetwatch,
  deleteNetwatch,
};
