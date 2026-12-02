const mt = require('./mikrotik');

// ==================== VIRTUAL IPs (PORT FORWARDING / DNAT) ====================
async function getVips(device) {
  const cmd = [
    '/ip firewall nat print terse where chain=dstnat',
    ':put "---IF---"',
    '/interface print terse',
  ].join('; ');
  const { stdout } = await mt.exec(device, cmd);
  const [natPart, ifPart = ''] = stdout.split('---IF---');
  return {
    vips: mt.parseTerse(natPart),
    interfaces: mt.parseTerse(ifPart).map((i) => ({ name: i.name, type: i.type, running: i.running })),
  };
}

async function addVip(device, { name = '', inInterface = '', dstAddress = '', protocol = 'tcp', extPort, mappedIp, mappedPort = '', comment = '' }) {
  if (!extPort || !mappedIp) throw new Error('External Port dan Mapped Internal IP wajib diisi');
  const cmt = `[VIP] ${name || `${protocol.toUpperCase()}:${extPort}->${mappedIp}`}${comment ? ` - ${comment}` : ''}`;
  const parts = [
    '/ip firewall nat add chain=dstnat action=dst-nat',
    `protocol=${mt.rosStr(protocol || 'tcp')}`,
    inInterface && inInterface !== 'any' ? `in-interface=${mt.rosStr(inInterface)}` : '',
    dstAddress ? `dst-address=${mt.rosStr(dstAddress)}` : '',
    `dst-port=${mt.rosStr(extPort)}`,
    `to-addresses=${mt.rosStr(mappedIp)}`,
    mappedPort ? `to-ports=${mt.rosStr(mappedPort)}` : `to-ports=${mt.rosStr(extPort)}`,
    `comment=${mt.rosStr(cmt)}`,
  ].filter(Boolean);
  const cmd = parts.join(' ');
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
    throw new Error(`RouterOS error: ${out.stdout}`);
  }
  return { ok: true, cmd };
}

async function toggleVip(device, { comment, dstPort, toAddresses, disabled }) {
  const findExpr = comment
    ? `[find chain=dstnat comment=${mt.rosStr(comment)}]`
    : `[find chain=dstnat dst-port=${mt.rosStr(dstPort)} to-addresses=${mt.rosStr(toAddresses)}]`;
  const cmd = `/ip firewall nat set ${findExpr} disabled=${disabled ? 'yes' : 'no'}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function editVip(device, { originalComment, originalDstPort, originalToAddresses, inInterface = '', dstAddress = '', protocol = 'tcp', extPort, mappedIp, mappedPort = '', comment = '', disabled = false }) {
  const findExpr = originalComment
    ? `[find chain=dstnat comment=${mt.rosStr(originalComment)}]`
    : `[find chain=dstnat dst-port=${mt.rosStr(originalDstPort)} to-addresses=${mt.rosStr(originalToAddresses)}]`;
  const parts = [
    `protocol=${mt.rosStr(protocol || 'tcp')}`,
    inInterface && inInterface !== 'any' ? `in-interface=${mt.rosStr(inInterface)}` : 'in-interface=""',
    dstAddress ? `dst-address=${mt.rosStr(dstAddress)}` : '',
    extPort ? `dst-port=${mt.rosStr(extPort)}` : '',
    mappedIp ? `to-addresses=${mt.rosStr(mappedIp)}` : '',
    mappedPort ? `to-ports=${mt.rosStr(mappedPort)}` : '',
    `comment=${mt.rosStr(comment)}`,
    `disabled=${disabled ? 'yes' : 'no'}`,
  ].filter(Boolean);
  const cmd = `/ip firewall nat set ${findExpr} ${parts.join(' ')}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function deleteVip(device, { comment, dstPort, toAddresses }) {
  const findExpr = comment
    ? `[find chain=dstnat comment=${mt.rosStr(comment)}]`
    : `[find chain=dstnat dst-port=${mt.rosStr(dstPort)} to-addresses=${mt.rosStr(toAddresses)}]`;
  const cmd = `/ip firewall nat remove ${findExpr}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

// ==================== TRAFFIC SHAPERS (SIMPLE QUEUES / QoS) ====================
async function getShapers(device) {
  const cmd = [
    '/queue simple print terse',
    ':put "---ADDR---"',
    '/ip address print terse',
  ].join('; ');
  const { stdout } = await mt.exec(device, cmd);
  const [qPart, addrPart = ''] = stdout.split('---ADDR---');

  const seen = new Set();
  const subnets = [];
  for (const a of mt.parseTerse(addrPart)) {
    if (a.disabled) continue;
    const prefix = (a.address || '').split('/')[1];
    const cidr = a.network && prefix ? `${a.network}/${prefix}` : a.address;
    if (!cidr || seen.has(cidr)) continue;
    seen.add(cidr);
    subnets.push({ cidr, iface: a.interface || 'unknown', comment: a.comment || '' });
  }

  return {
    shapers: mt.parseTerse(qPart),
    subnets,
  };
}

async function saveShaper(device, { originalName, name, target, uploadLimit = '10M', downloadLimit = '20M', priority = 8, comment = '' }) {
  if (!name || !target) throw new Error('Nama Shaper dan Target IP/Subnet wajib diisi');
  const maxLimit = `${uploadLimit || '0'}/${downloadLimit || '0'}`;
  const prio = `${Math.max(1, Math.min(8, Number(priority) || 8))}/${Math.max(1, Math.min(8, Number(priority) || 8))}`;
  const attrs = [
    `name=${mt.rosStr(name)}`,
    `target=${mt.rosStr(target)}`,
    `max-limit=${mt.rosStr(maxLimit)}`,
    `priority=${prio}`,
    `comment=${mt.rosStr(comment)}`,
  ].join(' ');

  const cmd = originalName
    ? `/queue simple set [find name=${mt.rosStr(originalName)}] ${attrs}`
    : `/queue simple add ${attrs}`;

  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
    throw new Error(`RouterOS error: ${out.stdout}`);
  }
  return { ok: true, cmd };
}

async function toggleShaper(device, name, disabled) {
  const cmd = `/queue simple set [find name=${mt.rosStr(name)}] disabled=${disabled ? 'yes' : 'no'}`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function deleteShaper(device, name) {
  const cmd = `/queue simple remove [find name=${mt.rosStr(name)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

module.exports = {
  getVips,
  addVip,
  editVip,
  toggleVip,
  deleteVip,
  getShapers,
  saveShaper,
  toggleShaper,
  deleteShaper,
};
