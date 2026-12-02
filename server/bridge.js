const mt = require('./mikrotik');

async function getBridgeState(device) {
  const cmd = [
    '/interface bridge print terse',
    ':put "---BRP---"',
    '/interface bridge port print terse',
    ':put "---BRV---"',
    '/interface bridge vlan print terse',
    ':put "---VLAN---"',
    '/interface vlan print terse',
    ':put "---IF---"',
    '/interface print terse',
    ':put "---ADDR---"',
    '/ip address print terse',
  ].join('; ');
  const { stdout } = await mt.exec(device, cmd);
  const splitPart = (str, marker) => {
    const idx = str.indexOf(marker);
    if (idx === -1) return [str, ''];
    return [str.slice(0, idx), str.slice(idx + marker.length)];
  };
  const [brPart, r1] = splitPart(stdout, '---BRP---');
  const [brpPart, r2] = splitPart(r1, '---BRV---');
  const [brvPart, r3] = splitPart(r2, '---VLAN---');
  const [vlanPart, r4] = splitPart(r3, '---IF---');
  const [ifPart, addrPart] = splitPart(r4, '---ADDR---');

  return {
    bridges: mt.parseTerse(brPart),
    bridgePorts: mt.parseTerse(brpPart),
    bridgeVlans: mt.parseTerse(brvPart),
    vlans: mt.parseTerse(vlanPart),
    interfaces: mt.parseTerse(ifPart).map((i) => ({ name: i.name, type: i.type, running: i.running, disabled: i.disabled })),
    addresses: mt.parseTerse(addrPart),
  };
}

async function createBridge(device, { name, vlanFiltering = false, pvid = 1, comment = '' }) {
  if (!name) throw new Error('Nama bridge wajib diisi');
  const cmd = `/interface bridge add name=${mt.rosStr(name)} vlan-filtering=${vlanFiltering ? 'yes' : 'no'} pvid=${Number(pvid) || 1} comment=${mt.rosStr(comment)}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function toggleBridgeVlanFiltering(device, { name, vlanFiltering }) {
  if (!name) throw new Error('Nama bridge wajib diisi');
  const cmd = `/interface bridge set [find name=${mt.rosStr(name)}] vlan-filtering=${vlanFiltering ? 'yes' : 'no'}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function deleteBridge(device, name) {
  const cmd = `/interface bridge remove [find name=${mt.rosStr(name)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

// Equivalent to Cisco: vlan <id> + interface Vlan<id> + ip address <cidr>
async function createVlanSvi(device, { name, vlanId, bridge, ipAddress = '', comment = '' }) {
  if (!vlanId || !bridge) throw new Error('VLAN ID dan Bridge wajib diisi');
  const vid = Number(vlanId);
  const vName = (name || `vlan${vid}`).trim();
  const cmds = [
    `/interface vlan add name=${mt.rosStr(vName)} vlan-id=${vid} interface=${mt.rosStr(bridge)} comment=${mt.rosStr(comment)}`,
  ];
  if (ipAddress) {
    cmds.push(`/ip address add address=${mt.rosStr(ipAddress)} interface=${mt.rosStr(vName)} comment=${mt.rosStr(comment || vName)}`);
  }
  // Ensure the bridge itself is tagged in /interface bridge vlan for L3 SVI routing
  cmds.push(
    `:if ([:len [/interface bridge vlan find bridge=${mt.rosStr(bridge)} vlan-ids=${vid}]] = 0) do={ /interface bridge vlan add bridge=${mt.rosStr(bridge)} vlan-ids=${vid} tagged=${mt.rosStr(bridge)} comment=${mt.rosStr(`SVI ${vName}`)} }`
  );
  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  }
  return { ok: true, cmds };
}

async function deleteVlanSvi(device, name) {
  const cmd = `/interface vlan remove [find name=${mt.rosStr(name)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

/**
 * Cisco-style Switchport Configurator -> Native MikroTik Bridge Port + Bridge VLAN Table
 * mode: 'access' | 'trunk' | 'hybrid'
 */
async function configureSwitchport(device, { bridge, port, mode = 'access', accessVlan = 1, nativeVlan = '', allowedVlans = '', comment = '' }) {
  if (!bridge || !port) throw new Error('Bridge dan Port wajib dipilih');
  const cmds = [];

  // 1. Add or update /interface bridge port
  let pvid = 1;
  let frameTypes = 'admit-all';
  if (mode === 'access') {
    pvid = Number(accessVlan) || 1;
    frameTypes = 'admit-only-untagged-and-priority-tagged';
  } else if (mode === 'trunk') {
    if (nativeVlan && Number(nativeVlan) > 0) {
      pvid = Number(nativeVlan);
      frameTypes = 'admit-all';
    } else {
      pvid = 1;
      frameTypes = 'admit-only-vlan-tagged';
    }
  } else {
    // hybrid
    pvid = Number(nativeVlan || accessVlan) || 1;
    frameTypes = 'admit-all';
  }

  const portComment = comment || (mode === 'access' ? `Cisco Access VLAN ${pvid}` : `Cisco ${mode.toUpperCase()} (${allowedVlans || 'all'}${nativeVlan ? `, Native ${nativeVlan}` : ''})`);

  cmds.push(
    `:if ([:len [/interface bridge port find interface=${mt.rosStr(port)}]] = 0) do={ /interface bridge port add bridge=${mt.rosStr(bridge)} interface=${mt.rosStr(port)} pvid=${pvid} frame-types=${frameTypes} comment=${mt.rosStr(portComment)} } else={ /interface bridge port set [find interface=${mt.rosStr(port)}] bridge=${mt.rosStr(bridge)} pvid=${pvid} frame-types=${frameTypes} comment=${mt.rosStr(portComment)} }`
  );

  // 2. Update /interface bridge vlan entries for this bridge
  const parsedAllowed = String(allowedVlans || '')
    .split(/[,\s]+/)
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v) && v >= 1 && v <= 4094);

  const ensureVlanMember = (vid, field) => {
    // field is 'tagged' or 'untagged'
    cmds.push(
      `:local id [/interface bridge vlan find bridge=${mt.rosStr(bridge)} vlan-ids=${vid}]; :if ([:len $id] = 0) do={ /interface bridge vlan add bridge=${mt.rosStr(bridge)} vlan-ids=${vid} ${field}=${mt.rosStr(port)}${field === 'tagged' ? `,${mt.rosStr(bridge)}` : ''} } else={ :local cur [/interface bridge vlan get ($id->0) ${field}]; :if ([:typeof [:find $cur ${mt.rosStr(port)}]] = "nil") do={ /interface bridge vlan set ($id->0) ${field}=($cur,${mt.rosStr(port)}) } }`
    );
  };

  if (mode === 'access') {
    ensureVlanMember(pvid, 'untagged');
  } else {
    if (nativeVlan && Number(nativeVlan) > 0) {
      ensureVlanMember(Number(nativeVlan), 'untagged');
    }
    for (const vid of parsedAllowed) {
      if (nativeVlan && Number(nativeVlan) === vid) continue;
      ensureVlanMember(vid, 'tagged');
    }
  }

  for (const cmd of cmds) {
    const out = await mt.exec(device, cmd);
    if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  }
  return { ok: true, cmds };
}

async function deleteBridgePort(device, iface) {
  const cmd = `/interface bridge port remove [find interface=${mt.rosStr(iface)}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function deleteBridgeVlan(device, { bridge, vlanIds }) {
  const cmd = `/interface bridge vlan remove [find bridge=${mt.rosStr(bridge)} vlan-ids=${mt.rosStr(String(vlanIds))}]`;
  await mt.exec(device, cmd);
  return { ok: true };
}

async function editBridge(device, { originalName, name, pvid = 1, protocolMode = 'rstp', vlanFiltering = false, comment = '' }) {
  if (!originalName) throw new Error('originalName wajib diisi');
  const cmd = `/interface bridge set [find name=${mt.rosStr(originalName)}] name=${mt.rosStr(name || originalName)} pvid=${Number(pvid) || 1} protocol-mode=${mt.rosStr(protocolMode || 'rstp')} vlan-filtering=${vlanFiltering ? 'yes' : 'no'} comment=${mt.rosStr(comment)}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function editVlanSvi(device, { originalName, name, vlanId, interface: iface, mtu = '', comment = '' }) {
  if (!originalName) throw new Error('originalName wajib diisi');
  const parts = [
    name ? `name=${mt.rosStr(name)}` : '',
    vlanId ? `vlan-id=${Number(vlanId)}` : '',
    iface ? `interface=${mt.rosStr(iface)}` : '',
    mtu ? `mtu=${Number(mtu)}` : '',
    `comment=${mt.rosStr(comment)}`,
  ].filter(Boolean);
  const cmd = `/interface vlan set [find name=${mt.rosStr(originalName)}] ${parts.join(' ')}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

async function editBridgeVlan(device, { bridge, originalVlanIds, vlanIds, tagged = '', untagged = '', comment = '' }) {
  if (!bridge || !originalVlanIds) throw new Error('bridge dan originalVlanIds wajib diisi');
  const cmd = `/interface bridge vlan set [find bridge=${mt.rosStr(bridge)} vlan-ids=${mt.rosStr(String(originalVlanIds))}] vlan-ids=${mt.rosStr(String(vlanIds || originalVlanIds))} tagged=${mt.rosStr(tagged)} untagged=${mt.rosStr(untagged)} comment=${mt.rosStr(comment)}`;
  const out = await mt.exec(device, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) throw new Error(out.stdout);
  return { ok: true, cmd };
}

module.exports = {
  getBridgeState,
  createBridge,
  editBridge,
  toggleBridgeVlanFiltering,
  deleteBridge,
  createVlanSvi,
  editVlanSvi,
  deleteVlanSvi,
  configureSwitchport,
  deleteBridgePort,
  editBridgeVlan,
  deleteBridgeVlan,
};
