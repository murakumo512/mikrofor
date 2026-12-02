const crypto = require('crypto');
const mt = require('./mikrotik');

async function getSdwanState(device) {
  const cmd = [
    '/interface/wireguard print terse',
    ':put "---PEERS---"',
    '/interface/wireguard/peers print terse',
    ':put "---IF---"',
    '/interface print terse where type=wg',
    ':put "---ADDR---"',
    '/ip address print terse',
    ':put "---NW---"',
    '/tool netwatch print terse',
    ':put "---RT---"',
    '/ip route print terse',
  ].join('; ');

  let stdout = '';
  try {
    const res = await mt.exec(device, cmd);
    stdout = res.stdout || '';
  } catch (err) {
    return { supported: false, error: err.message, tunnels: [], netwatch: [], routes: [] };
  }

  const splitPart = (str, marker) => {
    const idx = str.indexOf(marker);
    if (idx === -1) return [str, ''];
    return [str.slice(0, idx), str.slice(idx + marker.length)];
  };

  const [wgPart, r1] = splitPart(stdout, '---PEERS---');
  const [peerPart, r2] = splitPart(r1, '---IF---');
  const [ifPart, r3] = splitPart(r2, '---ADDR---');
  const [addrPart, r4] = splitPart(r3, '---NW---');
  const [nwPart, rtPart] = splitPart(r4, '---RT---');

  const wgIfaces = mt.parseTerse(wgPart);
  const peers = mt.parseTerse(peerPart);
  const wgStats = mt.parseTerse(ifPart);
  const addresses = mt.parseTerse(addrPart);
  const netwatch = mt.parseTerse(nwPart);
  const routes = mt.parseTerse(rtPart);

  const statMap = Object.fromEntries(wgStats.map((s) => [s.name, s]));
  const tunnels = wgIfaces.map((w) => {
    const st = statMap[w.name] || {};
    const myPeers = peers.filter((p) => p.interface === w.name);
    const myAddrs = addresses.filter((a) => a.interface === w.name).map((a) => a.address);
    const myRoutes = routes.filter((r) => String(r.gateway || '').includes(w.name) || (r.comment || '').toLowerCase().includes(w.name.toLowerCase()));
    const myNw = netwatch.filter((n) => (n.comment || '').toLowerCase().includes(w.name.toLowerCase()));
    return {
      name: w.name,
      listenPort: w['listen-port'],
      mtu: w.mtu,
      publicKey: w['public-key'],
      disabled: !!w.disabled,
      running: !!st.running,
      comment: w.comment || '',
      rxBytes: Number(st['rx-byte'] || 0),
      txBytes: Number(st['tx-byte'] || 0),
      addresses: myAddrs,
      peers: myPeers,
      routes: myRoutes,
      netwatch: myNw,
    };
  });

  return {
    supported: true,
    tunnels,
    netwatch,
    routes: routes.filter((r) => (r.comment || '').includes('[SDWAN') || tunnels.some((t) => String(r.gateway || '').includes(t.name))),
  };
}

/**
 * 1-Click SD-WAN WireGuard Hub-and-Spoke Provisioner
 * If spokeDevice is provided (another adopted router), configures BOTH routers automatically!
 * Otherwise configures hubDevice (and returns ready-to-paste RouterOS script for the remote router).
 */
async function deployHubSpoke(hubDevice, spokeDevice, opts) {
  const {
    tunnelName = 'sdwan-jogja-senayan',
    hubEndpoint,
    listenPort = 51830,
    hubTunnelIp = '10.99.1.1/30',
    spokeTunnelIp = '10.99.1.2/30',
    hubLanSubnet = '',
    spokeLanSubnet = '',
    enableNetwatch = true,
  } = opts || {};

  if (!tunnelName || !hubEndpoint) throw new Error('Nama Tunnel dan Hub Public Endpoint IP wajib diisi');
  const cleanName = tunnelName.replace(/[^a-zA-Z0-9_-]/g, '-');
  const hubIpOnly = hubTunnelIp.split('/')[0];
  const spokeIpOnly = spokeTunnelIp.split('/')[0];
  const port = Number(listenPort) || 51830;

  // 1. Create WG interface on Hub
  await mt.exec(hubDevice, `:do { /interface/wireguard add name=${mt.rosStr(cleanName)} listen-port=${port} mtu=1420 comment=${mt.rosStr(`[SDWAN] ${cleanName}`)} } on-error={}`);
  await mt.exec(hubDevice, `:do { /ip address add address=${mt.rosStr(hubTunnelIp)} interface=${mt.rosStr(cleanName)} comment=${mt.rosStr(`[SDWAN] ${cleanName}`)} } on-error={}`);
  const hubWgOut = await mt.exec(hubDevice, `/interface/wireguard print terse where name=${mt.rosStr(cleanName)}`);
  const hubPubKey = (mt.parseTerse(hubWgOut.stdout)[0] || {})['public-key'] || '';
  if (!hubPubKey) throw new Error('Gagal membaca Public Key WireGuard pada Hub Router');

  let spokePubKey = '';
  let spokeScript = '';

  if (spokeDevice) {
    // Auto-configure Spoke router too!
    await mt.exec(spokeDevice, `:do { /interface/wireguard add name=${mt.rosStr(cleanName)} listen-port=${port} mtu=1420 comment=${mt.rosStr(`[SDWAN] ${cleanName}`)} } on-error={}`);
    await mt.exec(spokeDevice, `:do { /ip address add address=${mt.rosStr(spokeTunnelIp)} interface=${mt.rosStr(cleanName)} comment=${mt.rosStr(`[SDWAN] ${cleanName}`)} } on-error={}`);
    const spokeWgOut = await mt.exec(spokeDevice, `/interface/wireguard print terse where name=${mt.rosStr(cleanName)}`);
    spokePubKey = (mt.parseTerse(spokeWgOut.stdout)[0] || {})['public-key'] || '';
    if (!spokePubKey) throw new Error('Gagal membaca Public Key WireGuard pada Spoke Router');

    // Add Hub as Peer on Spoke
    const spokeAllowed = [hubTunnelIp.replace(/\/\d+$/, '/32'), hubLanSubnet].filter(Boolean).join(',');
    await mt.exec(
      spokeDevice,
      `/interface/wireguard/peers add interface=${mt.rosStr(cleanName)} public-key=${mt.rosStr(hubPubKey)} endpoint-address=${mt.rosStr(hubEndpoint)} endpoint-port=${port} allowed-address=${mt.rosStr(spokeAllowed || '0.0.0.0/0')} persistent-keepalive=25s comment=${mt.rosStr(`[SDWAN] To ${hubDevice.name}`)}`
    );
    if (hubLanSubnet) {
      await mt.exec(spokeDevice, `/ip route add dst-address=${mt.rosStr(hubLanSubnet)} gateway=${mt.rosStr(hubIpOnly)} check-gateway=ping comment=${mt.rosStr(`[SDWAN] ${cleanName} -> ${hubDevice.name}`)}`);
    }
    if (enableNetwatch) {
      await mt.exec(spokeDevice, `/tool netwatch add host=${mt.rosStr(hubIpOnly)} interval=10s timeout=1s comment=${mt.rosStr(`[SDWAN] SLA ${cleanName}`)}`);
    }

    // Add Spoke as Peer on Hub
    const hubAllowed = [spokeTunnelIp.replace(/\/\d+$/, '/32'), spokeLanSubnet].filter(Boolean).join(',');
    await mt.exec(
      hubDevice,
      `/interface/wireguard/peers add interface=${mt.rosStr(cleanName)} public-key=${mt.rosStr(spokePubKey)} allowed-address=${mt.rosStr(hubAllowed || '0.0.0.0/0')} persistent-keepalive=25s comment=${mt.rosStr(`[SDWAN] To ${spokeDevice.name}`)}`
    );
    if (spokeLanSubnet) {
      await mt.exec(hubDevice, `/ip route add dst-address=${mt.rosStr(spokeLanSubnet)} gateway=${mt.rosStr(spokeIpOnly)} check-gateway=ping comment=${mt.rosStr(`[SDWAN] ${cleanName} -> ${spokeDevice.name}`)}`);
    }
    if (enableNetwatch) {
      await mt.exec(hubDevice, `/tool netwatch add host=${mt.rosStr(spokeIpOnly)} interval=10s timeout=1s comment=${mt.rosStr(`[SDWAN] SLA ${cleanName}`)}`);
    }
  } else {
    // Generate remote RouterOS script for manual Spoke
    spokeScript = [
      `/interface/wireguard add name="${cleanName}" listen-port=${port} mtu=1420 comment="[SDWAN] ${cleanName}"`,
      `/ip address add address="${spokeTunnelIp}" interface="${cleanName}" comment="[SDWAN] ${cleanName}"`,
      `/interface/wireguard/peers add interface="${cleanName}" public-key="${hubPubKey}" endpoint-address="${hubEndpoint}" endpoint-port=${port} allowed-address="${[hubTunnelIp.replace(/\/\d+$/, '/32'), hubLanSubnet].filter(Boolean).join(',') || '0.0.0.0/0'}" persistent-keepalive=25s comment="[SDWAN] Hub"`,
      hubLanSubnet ? `/ip route add dst-address="${hubLanSubnet}" gateway="${hubIpOnly}" check-gateway=ping comment="[SDWAN] ${cleanName}"` : '',
      enableNetwatch ? `/tool netwatch add host="${hubIpOnly}" interval=10s timeout=1s comment="[SDWAN] SLA ${cleanName}"` : '',
    ].filter(Boolean).join('\n');
  }

  return { ok: true, tunnelName: cleanName, hubPubKey, spokePubKey, spokeScript, dualDeployed: Boolean(spokeDevice) };
}

module.exports = {
  getSdwanState,
  deployHubSpoke,
};
