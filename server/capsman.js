const mt = require('./mikrotik');

/**
 * Read complete CAPsMAN state (auto-supports both Legacy /caps-man and RouterOS 7.13+ /interface/wifi/capsman)
 */
async function getCapsmanState(dev, mode = 'legacy') {
  if (mode === 'wifi') {
    const cmd = [
      '/interface/wifi/capsman print',
      ':put "---SEC---"; /interface/wifi/security print terse',
      ':put "---DP---"; /interface/wifi/datapath print terse',
      ':put "---CH---"; /interface/wifi/channel print terse',
      ':put "---CFG---"; /interface/wifi/configuration print terse',
      ':put "---PROV---"; /interface/wifi/provisioning print terse',
      ':put "---CAP---"; /interface/wifi/capsman/remote-cap print terse',
      ':put "---IF---"; /interface/wifi print terse',
      ':put "---REG---"; /interface/wifi/registration-table print terse',
    ].join('; ');
    const { stdout } = await mt.exec(dev, cmd);
    const parts = stdout.split(/---(?:SEC|DP|CH|CFG|PROV|CAP|IF|REG)---/);
    return {
      mode: 'wifi',
      manager: mt.parseKeyValue(parts[0]),
      security: mt.parseTerse(parts[1]),
      datapaths: mt.parseTerse(parts[2]),
      channels: mt.parseTerse(parts[3]),
      configurations: mt.parseTerse(parts[4]),
      provisioning: mt.parseTerse(parts[5]),
      remoteCaps: mt.parseTerse(parts[6]),
      interfaces: mt.parseTerse(parts[7]),
      registrations: mt.parseTerse(parts[8]),
    };
  }

  // Legacy CAPsMAN (/caps-man) - works on RouterOS v6 and v7 with wireless package
  const cmd = [
    '/caps-man manager print',
    ':put "---SEC---"; /caps-man security print terse',
    ':put "---DP---"; /caps-man datapath print terse',
    ':put "---CH---"; /caps-man channel print terse',
    ':put "---CFG---"; /caps-man configuration print terse',
    ':put "---PROV---"; /caps-man provisioning print terse',
    ':put "---CAP---"; /caps-man remote-cap print terse',
    ':put "---IF---"; /caps-man interface print terse',
    ':put "---REG---"; /caps-man registration-table print terse',
  ].join('; ');
  const { stdout } = await mt.exec(dev, cmd);
  const parts = stdout.split(/---(?:SEC|DP|CH|CFG|PROV|CAP|IF|REG)---/);
  return {
    mode: 'legacy',
    manager: mt.parseKeyValue(parts[0]),
    security: mt.parseTerse(parts[1]),
    datapaths: mt.parseTerse(parts[2]),
    channels: mt.parseTerse(parts[3]),
    configurations: mt.parseTerse(parts[4]),
    provisioning: mt.parseTerse(parts[5]),
    remoteCaps: mt.parseTerse(parts[6]),
    interfaces: mt.parseTerse(parts[7]),
    registrations: mt.parseTerse(parts[8]),
  };
}

/**
 * Generate Controller & AP RouterOS Scripts for a WiFi/CAPsMAN Enterprise Profile
 */
function generateCapsmanScripts(cfg) {
  const mode = cfg.mode === 'wifi' ? 'wifi' : 'legacy';
  const name = (cfg.name || cfg.ssid || 'corp-wifi').replace(/[^a-zA-Z0-9_-]/g, '-');
  const ssid = cfg.ssid || 'UKDW-Enterprise';
  const passphrase = cfg.passphrase || '';
  const bridge = cfg.bridge || 'bridge';
  const vlanId = cfg.vlanId ? Number(cfg.vlanId) : null;
  const localForwarding = cfg.localForwarding !== false;
  const country = cfg.country || 'indonesia';
  const band = cfg.band || '2ghz-b/g/n';
  const channelWidth = cfg.channelWidth || '20mhz';
  const controllerIp = cfg.controllerIp || '192.168.100.1';
  const discoveryInterfaces = cfg.discoveryInterfaces || 'all';
  const apBridge = cfg.apBridge || 'bridge-cap';
  const apUplink = cfg.apUplink || 'ether1';
  const nameFormat = cfg.nameFormat || 'prefix-identity';
  const namePrefix = cfg.namePrefix || 'cap';

  let controllerCmds = [];
  let apLegacyCmds = [];
  let apWifiCmds = [];
  let apResetCmds = [];

  if (mode === 'wifi') {
    controllerCmds = [
      `# === MikroFi Enterprise WiFi CAPsMAN Controller (RouterOS v7.13+) ===`,
      `/interface/wifi/capsman set enabled=yes interfaces=${discoveryInterfaces} ca-certificate=auto certificate=auto`,
      passphrase
        ? `/interface/wifi/security add name=${mt.rosStr(`sec-${name}`)} authentication-types=wpa2-psk,wpa3-psk passphrase=${mt.rosStr(passphrase)} disable-pmkid=no ft=yes ft-over-ds=yes`
        : `/interface/wifi/security add name=${mt.rosStr(`sec-${name}`)} authentication-types=""`,
      `/interface/wifi/datapath add name=${mt.rosStr(`dp-${name}`)} bridge=${mt.rosStr(bridge)}${vlanId ? ` vlan-id=${vlanId}` : ''}`,
      `/interface/wifi/channel add name=${mt.rosStr(`ch-${name}`)} band=${cfg.wifiBand || '2ghz-ax'} width=${cfg.wifiWidth || '20/40mhz'}`,
      `/interface/wifi/configuration add name=${mt.rosStr(`cfg-${name}`)} mode=ap ssid=${mt.rosStr(ssid)} country=${mt.rosStr(country)} security=${mt.rosStr(`sec-${name}`)} datapath=${mt.rosStr(`dp-${name}`)} channel=${mt.rosStr(`ch-${name}`)}`,
      `/interface/wifi/provisioning add action=create-dynamic-enabled master-configuration=${mt.rosStr(`cfg-${name}`)} name-format="%I-${name}"`,
    ];
  } else {
    controllerCmds = [
      `# === MikroFi Enterprise CAPsMAN Controller (Legacy / RouterOS v6 & v7 wireless) ===`,
      `/caps-man manager set enabled=yes upgrade-policy=none`,
      `/caps-man manager interface remove [find]`,
      `/caps-man manager interface add interface=${discoveryInterfaces} forbid=no`,
      passphrase
        ? `/caps-man security remove [find name=${mt.rosStr(`sec-${name}`)}]; /caps-man security add name=${mt.rosStr(`sec-${name}`)} authentication-types=wpa2-psk encryption=aes-ccm group-encryption=aes-ccm passphrase=${mt.rosStr(passphrase)}`
        : `/caps-man security remove [find name=${mt.rosStr(`sec-${name}`)}]; /caps-man security add name=${mt.rosStr(`sec-${name}`)}`,
      `/caps-man datapath remove [find name=${mt.rosStr(`dp-${name}`)}]; /caps-man datapath add name=${mt.rosStr(`dp-${name}`)} bridge=${mt.rosStr(bridge)} local-forwarding=${localForwarding ? 'yes' : 'no'}${vlanId ? ` vlan-mode=use-tag vlan-id=${vlanId}` : ''}`,
      `/caps-man channel remove [find name=${mt.rosStr(`ch-${name}`)}]; /caps-man channel add name=${mt.rosStr(`ch-${name}`)} band=${band} control-channel-width=${channelWidth}`,
      `/caps-man configuration remove [find name=${mt.rosStr(`cfg-${name}`)}]; /caps-man configuration add name=${mt.rosStr(`cfg-${name}`)} mode=ap ssid=${mt.rosStr(ssid)} country=${mt.rosStr(country)} security=${mt.rosStr(`sec-${name}`)} datapath=${mt.rosStr(`dp-${name}`)} channel=${mt.rosStr(`ch-${name}`)}`,
      `/caps-man provisioning remove [find master-configuration=${mt.rosStr(`cfg-${name}`)}]; /caps-man provisioning add action=create-dynamic-enabled master-configuration=${mt.rosStr(`cfg-${name}`)} name-format=${nameFormat} name-prefix=${mt.rosStr(namePrefix)}`,
    ];
  }

  // AP Script (Legacy wireless package - RB941, RB951, cAP ac, hAP lite, hAP ac2)
  apLegacyCmds = [
    `# === MikroTik AP Join CAPsMAN (Legacy Wireless - RouterOS v6 / v7 wireless) ===`,
    `# Controller IP: ${controllerIp}`,
    `:if ([:len [/interface bridge find name=${mt.rosStr(apBridge)}]] = 0) do={ /interface bridge add name=${mt.rosStr(apBridge)} }`,
    `:if ([:len [/interface bridge port find interface=${mt.rosStr(apUplink)}]] = 0) do={ /interface bridge port add bridge=${mt.rosStr(apBridge)} interface=${mt.rosStr(apUplink)} }`,
    `/interface wireless cap set enabled=yes caps-man-addresses=${controllerIp} discovery-interfaces=${mt.rosStr(apBridge)} bridge=${mt.rosStr(apBridge)} interfaces=wlan1`,
    `# Jika AP dual-band (2.4GHz + 5GHz), jalankan juga:`,
    `# /interface wireless cap set interfaces=wlan1,wlan2`,
  ];

  // AP Script (New WiFi CAPsMAN v7.13+ - hAP ax2, hAP ax3, cAP ax, Audience)
  apWifiCmds = [
    `# === MikroTik AP Join WiFi CAPsMAN (RouterOS v7.13+ wifi-qcom / AX) ===`,
    `# Controller IP: ${controllerIp}`,
    `:if ([:len [/interface bridge find name=${mt.rosStr(apBridge)}]] = 0) do={ /interface bridge add name=${mt.rosStr(apBridge)} }`,
    `:if ([:len [/interface bridge port find interface=${mt.rosStr(apUplink)}]] = 0) do={ /interface bridge port add bridge=${mt.rosStr(apBridge)} interface=${mt.rosStr(apUplink)} }`,
    `/interface/wifi/datapath add name=capdp bridge=${mt.rosStr(apBridge)}`,
    `/interface/wifi set [ find default-name=wifi1 ] configuration.manager=capsman datapath=capdp disabled=no`,
    `:if ([:len [/interface/wifi find default-name=wifi2]] > 0) do={ /interface/wifi set [ find default-name=wifi2 ] configuration.manager=capsman datapath=capdp disabled=no }`,
    `/interface/wifi/cap set enabled=yes caps-man-addresses=${controllerIp} discovery-interfaces=${mt.rosStr(apBridge)} slaves-datapath=capdp`,
  ];

  // Clean Factory CAP Mode Reset Command
  apResetCmds = [
    `# === Optional: Reset AP ke Pure CAP Mode (MikroTik Default) ===`,
    `/system reset-configuration caps-mode=yes skip-backup=yes`,
  ];

  return {
    mode,
    controllerScript: controllerCmds.join('\n'),
    apLegacyScript: apLegacyCmds.join('\n'),
    apWifiScript: apWifiCmds.join('\n'),
    apResetScript: apResetCmds.join('\n'),
    controllerCmds: controllerCmds.filter((c) => !c.startsWith('#')),
  };
}

/**
 * Deploy CAPsMAN configuration directly onto the Controller MikroTik
 */
async function deployController(dev, cfg) {
  const scripts = generateCapsmanScripts(cfg);
  const results = [];
  for (const cmd of scripts.controllerCmds) {
    const out = await mt.exec(dev, cmd);
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return { scripts, results };
}

/**
 * Auto-deploy CAP client configuration directly to a target MikroTik AP over SSH
 */
async function deployToAp(apDev, cfg) {
  const probe = await mt.probeDevice(apDev);
  const controllerIp = cfg.controllerIp || '192.168.100.1';
  const apBridge = cfg.apBridge || 'bridge';
  const results = [];

  if (probe.capsmanMode === 'wifi') {
    const cmds = [
      `:if ([:len [/interface bridge find name=${mt.rosStr(apBridge)}]] = 0) do={ /interface bridge add name=${mt.rosStr(apBridge)} }`,
      `:if ([:len [/interface/wifi/datapath find name=capdp]] = 0) do={ /interface/wifi/datapath add name=capdp bridge=${mt.rosStr(apBridge)} }`,
      `/interface/wifi set [ find ] configuration.manager=capsman datapath=capdp disabled=no`,
      `/interface/wifi/cap set enabled=yes caps-man-addresses=${controllerIp} discovery-interfaces=${mt.rosStr(apBridge)} slaves-datapath=capdp`,
    ];
    for (const cmd of cmds) {
      const out = await mt.exec(apDev, cmd);
      results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
    }
    return { apMode: 'wifi', probe, results };
  }

  // Legacy wireless AP (auto-detect all wireless interfaces!)
  const { stdout: wlanOut } = await mt.exec(apDev, '/interface wireless print terse');
  const wlans = mt.parseTerse(wlanOut).map((w) => w.name).filter(Boolean);
  const ifaceList = wlans.length > 0 ? wlans.join(',') : 'wlan1';

  const { stdout: brOut } = await mt.exec(apDev, '/interface bridge print terse');
  const bridges = mt.parseTerse(brOut).map((b) => b.name).filter(Boolean);
  const targetBridge = bridges.includes(apBridge) ? apBridge : (bridges[0] || apBridge);

  const cmds = [];
  if (bridges.length === 0) {
    cmds.push(`/interface bridge add name=${mt.rosStr(targetBridge)}`);
  }
  cmds.push(
    `/interface wireless cap set enabled=yes caps-man-addresses=${controllerIp} discovery-interfaces=all bridge=${mt.rosStr(targetBridge)} interfaces=${ifaceList}`
  );

  for (const cmd of cmds) {
    const out = await mt.exec(apDev, cmd);
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return { apMode: 'legacy', detectedRadios: wlans, bridge: targetBridge, probe, results };
}

module.exports = {
  getCapsmanState,
  generateCapsmanScripts,
  deployController,
  deployToAp,
};
