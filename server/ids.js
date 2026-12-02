const mt = require('./mikrotik');
const fw = require('./firewall');

/**
 * Enterprise IDS / IPS Signature Catalog (FortiGate IPS / Palo Alto Threat Prevention style)
 */
const IPS_SIGNATURES = [
  {
    id: 'portscan',
    name: 'Port Scan Detection (PSD)',
    category: 'Reconnaissance',
    severity: 'High',
    description: 'Deteksi Nmap / Masscan TCP & UDP port scanning, otomatis blacklist IP penyerang.',
  },
  {
    id: 'ssh-brute',
    name: 'SSH Bruteforce Trap',
    category: 'Bruteforce',
    severity: 'Critical',
    description: '3-stage connection trap pada port SSH (22 / custom) → auto-ban penyerang.',
  },
  {
    id: 'winbox-brute',
    name: 'Winbox & API Bruteforce Trap',
    category: 'Bruteforce',
    severity: 'Critical',
    description: 'Deteksi & blokir percobaan brute-force ke Winbox (8291) & RouterOS API (8728/8729).',
  },
  {
    id: 'syn-flood',
    name: 'TCP SYN Flood / DDoS Shield',
    category: 'DDoS / Flood',
    severity: 'Critical',
    description: 'Batasi laju paket SYN berlebih (50 pkt/s burst 100) untuk mencegah SYN flood.',
  },
  {
    id: 'icmp-flood',
    name: 'ICMP Ping Flood Protection',
    category: 'DDoS / Flood',
    severity: 'Medium',
    description: 'Batasi banjir ICMP Echo Request (5 pkt/s) agar CPU router tetap stabil.',
  },
  {
    id: 'invalid-pkt',
    name: 'Invalid / Xmas / Null Scan Drop',
    category: 'Protocol Anomaly',
    severity: 'High',
    description: 'Drop paket malformed, invalid connection-state, dan TCP Xmas/Null stealth scan.',
  },
  {
    id: 'dns-amp',
    name: 'DNS Amplification Shield',
    category: 'DDoS / Flood',
    severity: 'High',
    description: 'Cegah abuse Open DNS Resolver (UDP/TCP 53) dari interface WAN eksternal.',
  },
  {
    id: 'exploit-probe',
    name: 'Telnet / RDP / SMB Exploit Honeypot',
    category: 'Intrusion',
    severity: 'Critical',
    description: 'Tangkap & ban otomatis IP yang memindai port rentan (Telnet 23, SMB 445, RDP 3389).',
  },
];

async function getIdsState(dev) {
  const fwState = await fw.getFirewallState(dev);
  const activeSigs = {};

  for (const r of fwState.rules || []) {
    const m = (r.comment || '').match(/\[IPS:SIG:([a-z0-9_-]+)\]/i);
    if (m) {
      const sigId = m[1].toLowerCase();
      if (!activeSigs[sigId]) {
        activeSigs[sigId] = {
          sigId,
          enabled: !r.disabled,
          mode: (r.comment || '').includes('(IDS)') ? 'ids' : 'ips',
          packets: 0,
          bytes: 0,
          ruleCount: 0,
        };
      }
      activeSigs[sigId].packets += Number(r.packets || 0);
      activeSigs[sigId].bytes += Number(r.bytes || 0);
      activeSigs[sigId].ruleCount += 1;
    }
  }

  const blacklist = (fwState.addressLists || [])
    .filter((a) => a.list === 'ips-blacklist')
    .map((a) => ({
      address: a.address,
      timeout: a.timeout || 'permanent',
      comment: a.comment || 'IPS Auto-Ban',
      dynamic: a.dynamic,
      creationTime: a['creation-time'] || '',
    }));

  const whitelist = (fwState.addressLists || [])
    .filter((a) => a.list === 'ips-whitelist')
    .map((a) => ({
      address: a.address,
      comment: a.comment || '',
    }));

  return {
    signatures: IPS_SIGNATURES,
    activeSigs,
    blacklist,
    whitelist,
    interfaces: fwState.interfaces || [],
  };
}

/**
 * Ensure IPS Whitelist + Master Blacklist Drop rule exist (100% lockout-proof for LAN/VPN/Controller!)
 */
async function ensureIpsBase(dev, mode = 'ips') {
  const safeSubnets = [
    { addr: '192.168.0.0/16', comment: 'Private LAN & VPN (Auto-Safe)' },
    { addr: '10.0.0.0/8', comment: 'Private 10.x Network (Auto-Safe)' },
    { addr: '172.16.0.0/12', comment: 'Private 172.16.x Network (Auto-Safe)' },
  ];
  const cmds = [];
  for (const s of safeSubnets) {
    cmds.push(
      `:if ([:len [/ip firewall address-list find list="ips-whitelist" address=${mt.rosStr(s.addr)}]] = 0) do={ /ip firewall address-list add list="ips-whitelist" address=${mt.rosStr(s.addr)} comment=${mt.rosStr(s.comment)} }`
    );
  }
  cmds.push(
    `/ip firewall filter remove [find comment~${mt.rosStr('\\[IPS:BASE\\]')}]`,
    `:if ([:len [/ip firewall filter find]] > 0) do={ /ip firewall filter add chain=input connection-state=established,related action=accept comment="[IPS:BASE] Allow Established/Related (Input)" place-before=[:pick [/ip firewall filter find] 0] } else={ /ip firewall filter add chain=input connection-state=established,related action=accept comment="[IPS:BASE] Allow Established/Related (Input)" }`,
    `/ip firewall filter add chain=input src-address-list="ips-whitelist" action=accept comment="[IPS:BASE] Whitelist Bypass (Input)" place-before=[:pick [/ip firewall filter find] 1]`
  );
  if (mode === 'ips') {
    cmds.push(
      `/ip firewall filter add chain=input src-address-list="ips-blacklist" action=drop log=yes log-prefix="IPS-BLOCKED-IN:" comment="[IPS:BASE] Drop Blacklisted Attackers (Input)" place-before=[:pick [/ip firewall filter find] 2]`,
      `/ip firewall filter add chain=forward src-address-list="ips-blacklist" action=drop log=yes log-prefix="IPS-BLOCKED-FWD:" comment="[IPS:BASE] Drop Blacklisted Attackers (Forward)" place-before=[:pick [/ip firewall filter find] 2]`
    );
  }
  for (const cmd of cmds) {
    await mt.exec(dev, cmd);
  }
}

/**
 * Deploy a specific IDS/IPS signature on MikroTik (all rules exclude ips-whitelist!)
 */
async function deploySignature(dev, { sigId, mode = 'ips', banDuration = '1d', wanInterface = '', sshPort = 22 }) {
  const sig = IPS_SIGNATURES.find((s) => s.id === sigId);
  if (!sig) throw new Error(`Unknown IPS signature: ${sigId}`);

  await ensureIpsBase(dev, mode);

  const modeLabel = mode === 'ids' ? 'IDS' : 'IPS';
  const tag = `[IPS:SIG:${sigId}] (${modeLabel}) ${sig.name}`;
  const isBlock = mode === 'ips';
  const inIf = wanInterface && wanInterface !== 'any' ? `in-interface=${mt.rosStr(wanInterface)}` : '';
  const safeGuard = `src-address-list=!ips-whitelist ${inIf}`.trim();

  const cmds = [
    `/ip firewall filter remove [find comment~${mt.rosStr(`\\[IPS:SIG:${sigId}\\]`)}]`,
  ];

  if (sigId === 'portscan') {
    if (isBlock) {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp psd=21,3s,3,1 ${safeGuard} action=add-src-to-address-list address-list=ips-blacklist address-list-timeout=${banDuration} log=yes log-prefix="IPS-PORTSCAN:" comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=forward protocol=tcp psd=21,3s,3,1 ${safeGuard} action=add-src-to-address-list address-list=ips-blacklist address-list-timeout=${banDuration} log=yes log-prefix="IPS-PORTSCAN-FWD:" comment=${mt.rosStr(tag)}`
      );
    } else {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp psd=21,3s,3,1 ${safeGuard} action=log log-prefix="IPS-PORTSCAN-DETECT:" comment=${mt.rosStr(tag)}`
      );
    }
  } else if (sigId === 'ssh-brute') {
    const port = Number(sshPort || 22);
    if (isBlock) {
      // 5-stage trap (5 failed/rapid attempts within 1m) + excludes ips-whitelist!
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new src-address-list=ips-ssh-s4 ${inIf} action=add-src-to-address-list address-list=ips-blacklist address-list-timeout=${banDuration} log=yes log-prefix="IPS-SSH-BRUTE:" comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new src-address-list=ips-ssh-s3 ${inIf} action=add-src-to-address-list address-list=ips-ssh-s4 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new src-address-list=ips-ssh-s2 ${inIf} action=add-src-to-address-list address-list=ips-ssh-s3 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new src-address-list=ips-ssh-s1 ${inIf} action=add-src-to-address-list address-list=ips-ssh-s2 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new ${safeGuard} action=add-src-to-address-list address-list=ips-ssh-s1 address-list-timeout=1m comment=${mt.rosStr(tag)}`
      );
    } else {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=${port} connection-state=new ${safeGuard} action=log log-prefix="IPS-SSH-DETECT:" comment=${mt.rosStr(tag)}`
      );
    }
  } else if (sigId === 'winbox-brute') {
    if (isBlock) {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new src-address-list=ips-wb-s4 ${inIf} action=add-src-to-address-list address-list=ips-blacklist address-list-timeout=${banDuration} log=yes log-prefix="IPS-WINBOX-BRUTE:" comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new src-address-list=ips-wb-s3 ${inIf} action=add-src-to-address-list address-list=ips-wb-s4 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new src-address-list=ips-wb-s2 ${inIf} action=add-src-to-address-list address-list=ips-wb-s3 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new src-address-list=ips-wb-s1 ${inIf} action=add-src-to-address-list address-list=ips-wb-s2 address-list-timeout=1m comment=${mt.rosStr(tag)}`,
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new ${safeGuard} action=add-src-to-address-list address-list=ips-wb-s1 address-list-timeout=1m comment=${mt.rosStr(tag)}`
      );
    } else {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=8291,8728,8729 connection-state=new ${safeGuard} action=log log-prefix="IPS-WINBOX-DETECT:" comment=${mt.rosStr(tag)}`
      );
    }
  } else if (sigId === 'syn-flood') {
    cmds.push(
      `/ip firewall filter add chain=forward protocol=tcp tcp-flags=syn connection-state=new limit=50,100:packet ${safeGuard} action=accept comment=${mt.rosStr(`${tag} (Rate OK)`)}`,
      `/ip firewall filter add chain=forward protocol=tcp tcp-flags=syn connection-state=new ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-SYN-FLOOD:" comment=${mt.rosStr(tag)}`
    );
  } else if (sigId === 'icmp-flood') {
    cmds.push(
      `/ip firewall filter add chain=input protocol=icmp icmp-options=8:0 limit=5,10:packet ${safeGuard} action=accept comment=${mt.rosStr(`${tag} (Rate OK)`)}`,
      `/ip firewall filter add chain=input protocol=icmp icmp-options=8:0 ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-ICMP-FLOOD:" comment=${mt.rosStr(tag)}`
    );
  } else if (sigId === 'invalid-pkt') {
    cmds.push(
      `/ip firewall filter add chain=input connection-state=invalid ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-INVALID-IN:" comment=${mt.rosStr(tag)}`,
      `/ip firewall filter add chain=forward connection-state=invalid ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-INVALID-FWD:" comment=${mt.rosStr(tag)}`,
      `/ip firewall filter add chain=input protocol=tcp tcp-flags=fin,psh,urg ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-XMAS-SCAN:" comment=${mt.rosStr(tag)}`
    );
  } else if (sigId === 'dns-amp') {
    cmds.push(
      `/ip firewall filter add chain=input protocol=udp dst-port=53 ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-DNS-AMP:" comment=${mt.rosStr(tag)}`,
      `/ip firewall filter add chain=input protocol=tcp dst-port=53 ${safeGuard} action=${isBlock ? 'drop' : 'log'} log=yes log-prefix="IPS-DNS-AMP:" comment=${mt.rosStr(tag)}`
    );
  } else if (sigId === 'exploit-probe') {
    if (isBlock) {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=23,139,445,3389 ${safeGuard} action=add-src-to-address-list address-list=ips-blacklist address-list-timeout=${banDuration} log=yes log-prefix="IPS-EXPLOIT-PROBE:" comment=${mt.rosStr(tag)}`
      );
    } else {
      cmds.push(
        `/ip firewall filter add chain=input protocol=tcp dst-port=23,139,445,3389 ${safeGuard} action=log log-prefix="IPS-EXPLOIT-DETECT:" comment=${mt.rosStr(tag)}`
      );
    }
  }

  const results = [];
  for (const cmd of cmds) {
    const out = await mt.exec(dev, cmd);
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return { ok: true, sig, mode, results };
}

async function removeSignature(dev, sigId) {
  await mt.exec(dev, `/ip firewall filter remove [find comment~${mt.rosStr(`\\[IPS:SIG:${sigId}\\]`)}]`);
  return { ok: true };
}

async function banIp(dev, { address, timeout = '1d', comment = 'Manual IPS Ban' }) {
  if (!address) throw new Error('IP address wajib diisi');
  await ensureIpsBase(dev, 'ips');
  const t = timeout && timeout !== 'permanent' ? `timeout=${timeout}` : '';
  await mt.exec(
    dev,
    `/ip firewall address-list add list=ips-blacklist address=${mt.rosStr(address)} ${t} comment=${mt.rosStr(comment)}`
  );
  return { ok: true };
}

async function unbanIp(dev, address) {
  await mt.exec(dev, `/ip firewall address-list remove [find list=ips-blacklist address=${mt.rosStr(address)}]`);
  return { ok: true };
}

async function addWhitelist(dev, { address, comment = 'Trusted IP' }) {
  if (!address) throw new Error('IP/Subnet wajib diisi');
  await mt.exec(
    dev,
    `/ip firewall address-list add list=ips-whitelist address=${mt.rosStr(address)} comment=${mt.rosStr(comment)}`
  );
  return { ok: true };
}

async function resetAllIps(dev) {
  const cmds = [
    `/ip firewall filter remove [find comment~${mt.rosStr('\\[IPS:')}]`,
    `/ip firewall address-list remove [find list="ips-blacklist"]`,
    `/ip firewall address-list remove [find list~"^ips-(ssh|wb)-s"]`,
  ];
  for (const cmd of cmds) {
    await mt.exec(dev, cmd);
  }
  return { ok: true };
}

module.exports = {
  IPS_SIGNATURES,
  getIdsState,
  deploySignature,
  removeSignature,
  banIp,
  unbanIp,
  addWhitelist,
  resetAllIps,
};
