const mt = require('./mikrotik');

/**
 * Enterprise NGFW Application Signature Catalog (FortiGate App Control / Palo Alto App-ID style)
 * Uses RouterOS native Address-List DNS resolution + TLS-Host SNI + UDP/443 QUIC blocking
 */
const APP_CATALOG = [
  // Social Media
  {
    id: 'tiktok',
    name: 'TikTok',
    category: 'Social Media',
    risk: 'Medium',
    domains: [
      'tiktok.com', 'tiktokcdn.com', 'tiktokv.com', 'tiktokv.us', 'tiktokcdn-us.com',
      'musical.ly', 'byteoversea.com', 'ibytedtos.com', 'muscdn.com', 'ttlivecdn.com', 'byteimg.com',
    ],
    tlsPatterns: ['*tiktok*', '*byteoversea*', '*ibytedtos*', '*muscdn*', '*ttlivecdn*', '*musical.ly*'],
    dpiKeywords: ['tiktok', 'byteoversea', 'ibytedtos', 'muscdn', 'ttlivecdn'],
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'Social Media',
    risk: 'Medium',
    domains: [
      'instagram.com', 'cdninstagram.com', 'i.instagram.com', 'graph.instagram.com',
      'scontent.cdninstagram.com', 'edge-chat.instagram.com',
    ],
    tlsPatterns: ['*instagram*', '*cdninstagram*'],
    dpiKeywords: ['instagram', 'cdninstagram'],
  },
  {
    id: 'facebook',
    name: 'Facebook',
    category: 'Social Media',
    risk: 'Medium',
    domains: [
      'facebook.com', 'fbcdn.net', 'fb.com', 'messenger.com', 'graph.facebook.com',
      'b-graph.facebook.com', 'api.facebook.com', 'mqtt-mini.facebook.com', 'edge-mqtt.facebook.com',
    ],
    tlsPatterns: ['*facebook*', '*fbcdn*', '*messenger.com*'],
    dpiKeywords: ['facebook', 'fbcdn', 'messenger.com'],
  },
  {
    id: 'twitter',
    name: 'X / Twitter',
    category: 'Social Media',
    risk: 'Low',
    domains: ['x.com', 'twitter.com', 'twimg.com', 't.co', 'api.twitter.com'],
    tlsPatterns: ['*twitter*', '*twimg*', '*.x.com'],
    dpiKeywords: ['twitter.com', 'twimg.com'],
  },
  {
    id: 'reddit',
    name: 'Reddit',
    category: 'Social Media',
    risk: 'Low',
    domains: ['reddit.com', 'redd.it', 'redditmedia.com', 'redditstatic.com'],
    tlsPatterns: ['*reddit*', '*redd.it*'],
    dpiKeywords: ['reddit.com', 'redditmedia'],
  },
  {
    id: 'threads',
    name: 'Threads',
    category: 'Social Media',
    risk: 'Medium',
    domains: ['threads.net', 'threads.com'],
    tlsPatterns: ['*threads.net*', '*threads.com*'],
    dpiKeywords: ['threads.net', 'threads.com'],
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    category: 'Social Media',
    risk: 'Medium',
    domains: ['snapchat.com', 'sc-cdn.net', 'snap-dev.net', 'snapkit.co'],
    tlsPatterns: ['*snapchat*', '*sc-cdn.net*'],
    dpiKeywords: ['snapchat', 'sc-cdn'],
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    category: 'Social Media',
    risk: 'Low',
    domains: ['pinterest.com', 'pinimg.com'],
    tlsPatterns: ['*pinterest*', '*pinimg*'],
    dpiKeywords: ['pinterest', 'pinimg'],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    category: 'Social Media',
    risk: 'Low',
    domains: ['linkedin.com', 'licdn.com', 'lnkd.in'],
    tlsPatterns: ['*linkedin*', '*licdn*'],
    dpiKeywords: ['linkedin', 'licdn'],
  },
  // Streaming & Entertainment
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: [
      'youtube.com', 'youtu.be', 'googlevideo.com', 'ytimg.com',
      'yt3.ggpht.com', 'youtubei.googleapis.com', 'youtube-nocookie.com', 'yt3.googleusercontent.com',
    ],
    tlsPatterns: ['*youtube*', '*googlevideo*', '*ytimg*', '*ggpht*'],
    dpiKeywords: ['youtube', 'googlevideo', 'ytimg', 'youtubei'],
  },
  {
    id: 'netflix',
    name: 'Netflix',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['netflix.com', 'nflxvideo.net', 'nflxso.net', 'nflximg.net'],
    tlsPatterns: ['*.netflix.com', '*.nflxvideo.net'],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'Streaming',
    risk: 'Low',
    domains: ['spotify.com', 'scdn.co', 'spotifycdn.com'],
    tlsPatterns: ['*.spotify.com', '*.scdn.co'],
  },
  {
    id: 'twitch',
    name: 'Twitch',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['twitch.tv', 'ttvnw.net', 'jtvnw.net'],
    tlsPatterns: ['*.twitch.tv', '*.ttvnw.net'],
  },
  {
    id: 'disney-plus',
    name: 'Disney+ Hotstar',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['disneyplus.com', 'hotstar.com', 'dssott.com', 'bamgrid.com', 'disney-plus.net'],
    tlsPatterns: ['*disneyplus*', '*hotstar*', '*dssott*', '*bamgrid*'],
    dpiKeywords: ['disneyplus', 'hotstar', 'bamgrid'],
  },
  {
    id: 'vidio',
    name: 'Vidio',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['vidio.com', 'vidio-cdn.com'],
    tlsPatterns: ['*vidio.com*', '*vidio-cdn*'],
    dpiKeywords: ['vidio.com', 'vidio-cdn'],
  },
  {
    id: 'viu',
    name: 'Viu',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['viu.com', 'viu.tv'],
    tlsPatterns: ['*viu.com*', '*viu.tv*'],
    dpiKeywords: ['viu.com', 'viu.tv'],
  },
  {
    id: 'prime-video',
    name: 'Amazon Prime Video',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['primevideo.com', 'amazonvideo.com', 'pv-cdn.net'],
    tlsPatterns: ['*primevideo*', '*amazonvideo*', '*pv-cdn*'],
    dpiKeywords: ['primevideo', 'amazonvideo'],
  },
  {
    id: 'bilibili',
    name: 'Bilibili / Bstation',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['bilibili.tv', 'bilibili.com', 'bilivideo.com', 'biliintl.com', 'hdslb.com'],
    tlsPatterns: ['*bilibili*', '*bilivideo*', '*biliintl*'],
    dpiKeywords: ['bilibili', 'bilivideo', 'biliintl'],
  },
  {
    id: 'iqiyi',
    name: 'iQIYI',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['iq.com', 'iqiyi.com', 'iqiyipic.com'],
    tlsPatterns: ['*iq.com*', '*iqiyi*'],
    dpiKeywords: ['iqiyi', 'iq.com'],
  },
  {
    id: 'wetv',
    name: 'WeTV',
    category: 'Streaming',
    risk: 'Bandwidth',
    domains: ['wetv.vip', 'wetvinfo.com'],
    tlsPatterns: ['*wetv*'],
    dpiKeywords: ['wetv.vip', 'wetvinfo'],
  },
  {
    id: 'apple-tv',
    name: 'Apple TV+ & Music',
    category: 'Streaming',
    risk: 'Low',
    domains: ['tv.apple.com', 'music.apple.com', 'itunes.apple.com'],
    tlsPatterns: ['*tv.apple.com*', '*music.apple.com*'],
    dpiKeywords: ['tv.apple.com', 'music.apple.com'],
  },
  // Gaming
  {
    id: 'mobile-legends',
    name: 'Mobile Legends',
    category: 'Gaming',
    risk: 'High',
    domains: ['mobilelegends.com', 'ml.youngjoygame.com', 'moonton.com'],
    tlsPatterns: ['*.mobilelegends.com', '*.moonton.com'],
    extraPorts: [{ protocol: 'tcp', dstPort: '30000-30150' }, { protocol: 'udp', dstPort: '5000-5221,30000-30150' }],
  },
  {
    id: 'roblox',
    name: 'Roblox',
    category: 'Gaming',
    risk: 'Medium',
    domains: ['roblox.com', 'rbxcdn.com', 'roblox.qq.com'],
    tlsPatterns: ['*.roblox.com', '*.rbxcdn.com'],
    extraPorts: [{ protocol: 'udp', dstPort: '49152-65535' }],
  },
  {
    id: 'steam',
    name: 'Steam',
    category: 'Gaming',
    risk: 'Bandwidth',
    domains: [
      'steampowered.com', 'steamcommunity.com', 'steamstatic.com', 'steamcontent.com',
      'steamserver.net', 'valvesoftware.com', 'steam-chat.com',
    ],
    tlsPatterns: ['*steampowered*', '*steamcommunity*', '*steamstatic*', '*steamcontent*', '*steamserver*'],
    dpiKeywords: ['steampowered', 'steamcontent', 'steamstatic', 'steamserver', 'steamcommunity'],
    extraPorts: [{ protocol: 'udp', dstPort: '27000-27100' }, { protocol: 'tcp', dstPort: '27014-27050' }],
  },
  {
    id: 'genshin-impact',
    name: 'Genshin Impact',
    category: 'Gaming',
    risk: 'High',
    domains: [
      'genshin.hoyoverse.com', 'hoyoverse.com', 'yuanshen.com', 'mihoyo.com',
      'autopatchhk.yuanshen.com', 'hk4e-sdk-os.hoyoverse.com', 'sdk-os-static.hoyoverse.com',
    ],
    tlsPatterns: ['*genshin*', '*hoyoverse*', '*yuanshen*', '*mihoyo*', '*hk4e*'],
    dpiKeywords: ['hoyoverse', 'genshin', 'yuanshen', 'mihoyo', 'hk4e'],
    extraPorts: [{ protocol: 'udp', dstPort: '22101-22102' }],
  },
  {
    id: 'honkai-star-rail',
    name: 'Honkai: Star Rail',
    category: 'Gaming',
    risk: 'High',
    domains: [
      'hsr.hoyoverse.com', 'hoyoverse.com', 'hkrpg-sdk-os.hoyoverse.com',
      'autopatchos.starrails.com', 'starrails.com', 'mihoyo.com',
    ],
    tlsPatterns: ['*starrails*', '*hkrpg*', '*hoyoverse*', '*mihoyo*'],
    dpiKeywords: ['starrails', 'hkrpg', 'hoyoverse', 'mihoyo'],
    extraPorts: [{ protocol: 'udp', dstPort: '23301-23302' }],
  },
  {
    id: 'epic-games',
    name: 'Epic Games',
    category: 'Gaming',
    risk: 'Bandwidth',
    domains: [
      'epicgames.com', 'unrealengine.com', 'ol.epicgames.com', 'launcher-public-service-prod06.ol.epicgames.com',
      'epicgames-download1.akamaized.net', 'fastly-download.epicgames.com', 'cdn1.unrealengine.com',
    ],
    tlsPatterns: ['*epicgames*', '*unrealengine*'],
    dpiKeywords: ['epicgames', 'unrealengine'],
    extraPorts: [{ protocol: 'tcp', dstPort: '5222' }, { protocol: 'udp', dstPort: '5222' }],
  },
  {
    id: 'valorant',
    name: 'Valorant / Riot',
    category: 'Gaming',
    risk: 'Medium',
    domains: ['riotgames.com', 'playvalorant.com', 'riotcdn.net'],
    tlsPatterns: ['*.riotgames.com', '*.playvalorant.com'],
  },
  {
    id: 'free-fire',
    name: 'Free Fire / Garena',
    category: 'Gaming',
    risk: 'High',
    domains: ['ff.garena.com', 'garena.com', 'garenanow.com', 'freefiremobile.com'],
    tlsPatterns: ['*garena*', '*freefiremobile*'],
    dpiKeywords: ['garena', 'freefiremobile'],
  },
  {
    id: 'pubg-mobile',
    name: 'PUBG Mobile',
    category: 'Gaming',
    risk: 'High',
    domains: ['pubgmobile.com', 'proximabeta.com', 'igamecj.com', 'pubg.com'],
    tlsPatterns: ['*pubgmobile*', '*proximabeta*', '*igamecj*'],
    dpiKeywords: ['pubgmobile', 'proximabeta', 'igamecj'],
  },
  {
    id: 'minecraft',
    name: 'Minecraft',
    category: 'Gaming',
    risk: 'Medium',
    domains: ['minecraft.net', 'mojang.com', 'minecraftservices.com'],
    tlsPatterns: ['*minecraft*', '*mojang*'],
    dpiKeywords: ['minecraft', 'mojang'],
  },
  {
    id: 'battle-net',
    name: 'Battle.net / Blizzard',
    category: 'Gaming',
    risk: 'Bandwidth',
    domains: ['battle.net', 'blizzard.com', 'blzstatic.cn'],
    tlsPatterns: ['*battle.net*', '*blizzard*'],
    dpiKeywords: ['battle.net', 'blizzard'],
  },
  {
    id: 'ea-sports',
    name: 'EA Games / Origin',
    category: 'Gaming',
    risk: 'Bandwidth',
    domains: ['ea.com', 'origin.com', 'tnt-ea.com'],
    tlsPatterns: ['*ea.com*', '*origin.com*'],
    dpiKeywords: ['ea.com', 'origin.com'],
  },
  {
    id: 'playstation',
    name: 'PlayStation Network',
    category: 'Gaming',
    risk: 'Bandwidth',
    domains: ['playstation.com', 'playstation.net', 'sonyentertainmentnetwork.com'],
    tlsPatterns: ['*playstation*', '*sonyentertainmentnetwork*'],
    dpiKeywords: ['playstation', 'sonyentertainmentnetwork'],
  },
  {
    id: 'nintendo',
    name: 'Nintendo Online',
    category: 'Gaming',
    risk: 'Medium',
    domains: ['nintendo.com', 'nintendo.net', 'nintendoswitch.com'],
    tlsPatterns: ['*nintendo*'],
    dpiKeywords: ['nintendo'],
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'Messaging',
    risk: 'Low',
    domains: ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net'],
    tlsPatterns: ['*.discord.com', '*.discordapp.com'],
  },
  // Messaging
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'Messaging',
    risk: 'Low',
    domains: ['whatsapp.com', 'whatsapp.net', 'wa.me'],
    tlsPatterns: ['*.whatsapp.com', '*.whatsapp.net'],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'Messaging',
    risk: 'Low',
    domains: ['telegram.org', 't.me', 'web.telegram.org'],
    tlsPatterns: ['*.telegram.org', '*.t.me'],
  },
  // AI & Dev
  {
    id: 'openai',
    name: 'ChatGPT / OpenAI',
    category: 'AI & Cloud',
    risk: 'Low',
    domains: ['openai.com', 'chatgpt.com', 'oaistatic.com'],
    tlsPatterns: ['*.openai.com', '*.chatgpt.com'],
  },
  // Security / Risk
  {
    id: 'bittorrent',
    name: 'BitTorrent / P2P',
    category: 'P2P & Risk',
    risk: 'Critical',
    domains: ['thepiratebay.org', '1337x.to', 'utorrent.com', 'bittorrent.com'],
    tlsPatterns: ['*.bittorrent.com', '*.utorrent.com'],
    extraPorts: [{ protocol: 'tcp', dstPort: '6881-6889' }, { protocol: 'udp', dstPort: '6881-6889' }],
  },
  // VPN, Proxy & Anti-Bypass
  {
    id: 'cloudflare-warp',
    name: 'Cloudflare WARP / 1.1.1.1',
    category: 'VPN & Proxy',
    risk: 'Critical',
    domains: [
      '162.159.192.0/24', '162.159.193.0/24', '162.159.195.0/24', '162.159.197.0/24',
      '162.159.198.0/24', '162.159.204.0/24',
      'engage.cloudflareclient.com', 'zero-trust-client.cloudflareclient.com',
      'cloudflarewarp.com', 'warp.plus', 'one.one.one.one', 'cloudflare-dns.com',
    ],
    tlsPatterns: ['*cloudflareclient*', '*cloudflarewarp*', '*one.one.one.one*', '*cloudflare-dns*'],
    dpiKeywords: ['cloudflareclient', 'cloudflarewarp', 'warp.plus'],
    extraPorts: [{ protocol: 'udp', dstPort: '2408' }],
  },
  {
    id: 'exitlag',
    name: 'ExitLag & Gaming VPNs',
    category: 'VPN & Proxy',
    risk: 'Critical',
    domains: [
      'exitlag.com', 'api.exitlag.com', 'auth.exitlag.com', 'cdn.exitlag.com', 'gw.exitlag.com', 'exitlag.net',
      'wtfast.com', 'mudfish.net', 'noping.com', 'gearupbooster.com', 'lagofast.com',
    ],
    tlsPatterns: ['*exitlag*', '*wtfast*', '*mudfish*', '*noping*', '*gearupbooster*', '*lagofast*'],
    dpiKeywords: ['exitlag', 'wtfast', 'mudfish', 'noping', 'gearupbooster', 'lagofast'],
  },
  {
    id: 'vpn-protocols',
    name: 'VPN Protocols (WG/OVPN/L2TP/IPSec/Tailscale)',
    category: 'VPN & Proxy',
    risk: 'Critical',
    domains: [
      'openvpn.net', 'wireguard.com', 'softether.org', 'zerotier.com',
      'tailscale.com', 'controlplane.tailscale.com', 'login.tailscale.com',
      'radmin-vpn.com', 'vpn.net',
    ],
    tlsPatterns: ['*openvpn*', '*wireguard*', '*zerotier*', '*tailscale*', '*radmin-vpn*', '*softether*'],
    dpiKeywords: ['openvpn', 'zerotier', 'tailscale', 'radmin-vpn', 'softether'],
    extraPorts: [
      { protocol: 'udp', dstPort: '500,1194,1701,2408,4500,9993,41641,51820' },
      { protocol: 'tcp', dstPort: '1080,1194,1723,5555,9001,9030,9050,9150' },
    ],
  },
  {
    id: 'vpn-proxy',
    name: 'Public VPNs (Nord/Express/Proton/Psiphon/Tor)',
    category: 'VPN & Proxy',
    risk: 'Critical',
    domains: [
      'nordvpn.com', 'nordaccount.com', 'expressvpn.com', 'protonvpn.com', 'protonvpn.net',
      'surfshark.com', 'cyberghostvpn.com', 'mullvad.net', 'windscribe.com', 'tunnelbear.com',
      'hotspotshield.com', 'psiphon.ca', 'psiphon3.com', 'hola.org', 'urban-vpn.com',
      'hide.me', 'privateinternetaccess.com', 'ipvanish.com', 'vyprvpn.com', 'adguard-vpn.com',
      'vpngate.net', 'torproject.org', 'turbovpn.com', 'supervpn.net', 'sec-tunnel.com',
    ],
    tlsPatterns: [
      '*nordvpn*', '*expressvpn*', '*protonvpn*', '*surfshark*', '*cyberghost*',
      '*mullvad*', '*windscribe*', '*tunnelbear*', '*hotspotshield*', '*psiphon*',
      '*urban-vpn*', '*turbovpn*', '*torproject*', '*vpngate*', '*adguard-vpn*',
    ],
    dpiKeywords: [
      'nordvpn', 'expressvpn', 'protonvpn', 'surfshark', 'psiphon',
      'windscribe', 'mullvad', 'turbovpn', 'torproject', 'hotspotshield',
    ],
    extraPorts: [{ protocol: 'udp', dstPort: '1194,1701,500,4500' }, { protocol: 'tcp', dstPort: '1723,9001,9030' }],
  },
  {
    id: 'dns-bypass-doh',
    name: 'DoH / DoT Anti-Bypass (1.1.1.1 / 8.8.8.8 / NextDNS)',
    category: 'VPN & Proxy',
    risk: 'High',
    domains: [
      'dns.google', 'dns.google.com', 'dns.quad9.net', 'dns.nextdns.io',
      'dns.adguard.com', 'dns.adguard-dns.com', 'doh.opendns.com', 'mozilla.cloudflare-dns.com',
      '1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9',
    ],
    tlsPatterns: ['*dns.google*', '*quad9.net*', '*nextdns.io*', '*adguard-dns*', '*cloudflare-dns*'],
    dpiKeywords: ['dns-query', 'nextdns', 'quad9', 'cloudflare-dns'],
    extraPorts: [{ protocol: 'tcp', dstPort: '853' }, { protocol: 'udp', dstPort: '853' }],
  },
];

/**
 * Enterprise Network Service Objects (FortiGate / Palo Alto style)
 */
const SERVICE_CATALOG = [
  { id: 'http', name: 'HTTP', protocol: 'tcp', dstPort: '80', category: 'Web' },
  { id: 'https', name: 'HTTPS', protocol: 'tcp', dstPort: '443', category: 'Web' },
  { id: 'quic', name: 'HTTP/3 QUIC', protocol: 'udp', dstPort: '443', category: 'Web' },
  { id: 'ssh', name: 'SSH', protocol: 'tcp', dstPort: '22', category: 'Remote Admin' },
  { id: 'telnet', name: 'Telnet (Insecure)', protocol: 'tcp', dstPort: '23', category: 'Remote Admin' },
  { id: 'rdp', name: 'RDP (Windows)', protocol: 'tcp', dstPort: '3389', category: 'Remote Admin' },
  { id: 'winbox', name: 'MikroTik Winbox', protocol: 'tcp', dstPort: '8291', category: 'Remote Admin' },
  { id: 'ftp', name: 'FTP', protocol: 'tcp', dstPort: '20-21', category: 'File Transfer' },
  { id: 'smb', name: 'SMB / Windows Share', protocol: 'tcp', dstPort: '139,445', category: 'File Transfer' },
  { id: 'dns-udp', name: 'DNS (UDP)', protocol: 'udp', dstPort: '53', category: 'Infrastructure' },
  { id: 'dns-tcp', name: 'DNS (TCP)', protocol: 'tcp', dstPort: '53', category: 'Infrastructure' },
  { id: 'dot', name: 'DNS over TLS (DoT)', protocol: 'tcp', dstPort: '853', category: 'Infrastructure' },
  { id: 'ntp', name: 'NTP', protocol: 'udp', dstPort: '123', category: 'Infrastructure' },
  { id: 'snmp', name: 'SNMP', protocol: 'udp', dstPort: '161-162', category: 'Infrastructure' },
  { id: 'icmp', name: 'ICMP / Ping', protocol: 'icmp', dstPort: '', category: 'Infrastructure' },
  { id: 'smtp', name: 'SMTP Mail', protocol: 'tcp', dstPort: '25,465,587', category: 'Email' },
  { id: 'mysql', name: 'MySQL / MariaDB', protocol: 'tcp', dstPort: '3306', category: 'Database' },
  { id: 'postgres', name: 'PostgreSQL', protocol: 'tcp', dstPort: '5432', category: 'Database' },
  { id: 'bittorrent-svc', name: 'BitTorrent Ports', protocol: 'tcp', dstPort: '6881-6889', category: 'P2P' },
];

/**
 * Read current NGFW state from MikroTik: filter rules, address-lists, interfaces
 */
async function getFirewallState(dev) {
  const { stdout } = await mt.exec(
    dev,
    [
      '/ip firewall filter print terse',
      ':put "---STATS---"; /ip firewall filter print stats without-paging',
      ':put "---ADDRLIST---"; /ip firewall address-list print terse',
      ':put "---IF---"; /interface print terse',
    ].join('; '),
    20000
  );
  const parts = stdout.split(/---(?:STATS|ADDRLIST|IF)---/);
  const rules = mt.parseTerse(parts[0]);

  // Parse columnar stats output: " 1    input    accept   78 820 480   1 001 075"
  const statsByIdx = {};
  for (const raw of (parts[1] || '').split('\n')) {
    const line = raw.trim();
    const m = line.match(/^(\d+)\s+(?:[A-Z]+\s+)*\S+\s+\S+\s+([\d\s]+?)\s{2,}([\d\s]+)$/);
    if (m) {
      statsByIdx[Number(m[1])] = {
        bytes: parseInt(m[2].replace(/\s+/g, ''), 10) || 0,
        packets: parseInt(m[3].replace(/\s+/g, ''), 10) || 0,
      };
    }
  }
  for (const r of rules) {
    const st = statsByIdx[r._index];
    if (st) {
      r.bytes = st.bytes;
      r.packets = st.packets;
    } else {
      r.bytes = parseInt(r.bytes || '0', 10) || 0;
      r.packets = parseInt(r.packets || '0', 10) || 0;
    }
  }

  const addressLists = mt.parseTerse(parts[2]);
  const interfaces = mt.parseTerse(parts[3]).map((i) => ({ name: i.name, type: i.type, running: i.running }));

  // Summarize which catalog apps are currently active on this router
  const activeApps = {};
  for (const r of rules) {
    const m = (r.comment || '').match(/\[NGFW:APP:([a-z0-9_-]+)\]/i);
    if (m) {
      const appId = m[1].toLowerCase();
      if (!activeApps[appId]) {
        activeApps[appId] = {
          appId,
          enabled: !r.disabled,
          action: r.action,
          srcAddress: r['src-address'] || 'any',
          inInterface: r['in-interface'] || 'any',
          packets: 0,
          bytes: 0,
          ruleCount: 0,
        };
      }
      activeApps[appId].packets += parseInt(r.packets || '0', 10) || 0;
      activeApps[appId].bytes += parseInt(r.bytes || '0', 10) || 0;
      activeApps[appId].ruleCount += 1;
      if (!r.disabled) activeApps[appId].enabled = true;
    }
  }

  return {
    rules,
    addressLists,
    interfaces,
    activeApps,
    appCatalog: APP_CATALOG,
    serviceCatalog: SERVICE_CATALOG,
  };
}

/**
 * Apply an Application Control Policy (FortiGate / Palo Alto style)
 * Supports both built-in catalog apps and custom domains
 */
async function deployAppPolicy(dev, opts) {
  const {
    appId,
    customName,
    customDomains = [],
    action = 'drop',
    srcAddress = '',
    inInterface = '',
    schedule = '',
    log = true,
  } = opts || {};

  let app = APP_CATALOG.find((a) => a.id === appId);
  if (!app) {
    const cleanId = (appId || customName || 'custom').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const doms = (Array.isArray(customDomains) ? customDomains : String(customDomains).split(/[\s,]+/))
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    if (doms.length === 0) throw new Error('Minimal 1 domain wajib diisi untuk Custom App');
    app = {
      id: cleanId,
      name: customName || cleanId,
      domains: doms,
      tlsPatterns: doms.map((d) => (d.startsWith('*.') ? d : `*${d}`)),
      extraPorts: [],
    };
  }

  const listName = `ngfw-app-${app.id}`;
  const tag = `[NGFW:APP:${app.id}] ${app.name}`;
  const rosAction = action === 'reject' ? 'reject' : action === 'log' ? 'log' : 'drop';

  const scopeArgs = [];
  if (srcAddress && srcAddress !== 'any') scopeArgs.push(`src-address=${mt.rosStr(srcAddress)}`);
  if (inInterface && inInterface !== 'any') scopeArgs.push(`in-interface=${mt.rosStr(inInterface)}`);
  if (schedule) scopeArgs.push(`time=${mt.rosStr(schedule)}`);
  if (log && rosAction !== 'log') scopeArgs.push(`log=yes log-prefix=${mt.rosStr(`NGFW-${app.id.toUpperCase()}:`)}`);
  if (rosAction === 'reject') scopeArgs.push(`reject-with=icmp-network-unreachable`);
  const scopeStr = scopeArgs.join(' ');

  const cmds = [];

  // 1. Clean any previous rules/address-list for this appId so re-deploy is idempotent
  cmds.push(`/ip firewall filter remove [find comment~${mt.rosStr(`\\[NGFW:APP:${app.id}\\]`)}]`);
  cmds.push(`/ip firewall address-list remove [find list=${mt.rosStr(listName)}]`);

  // 2. Populate RouterOS DNS-backed Address-List (RouterOS automatically resolves & refreshes IPs!)
  for (const dom of app.domains) {
    cmds.push(`/ip firewall address-list add list=${mt.rosStr(listName)} address=${mt.rosStr(dom)} comment=${mt.rosStr(tag)}`);
  }

  const addTop = (args) =>
    `:if ([:len [/ip firewall filter find]] > 0) do={ /ip firewall filter add ${args} place-before=[:pick [/ip firewall filter find] 0] } else={ /ip firewall filter add ${args} }`;

  // 3. Drop/Reject/Log all traffic to resolved Address-List (covers TCP + UDP/QUIC + IPv4!)
  cmds.push(
    addTop(`chain=forward dst-address-list=${mt.rosStr(listName)} action=${rosAction} ${scopeStr} comment=${mt.rosStr(`${tag} (Address-List)`)}`)
  );

  // 4. TLS-Host SNI deep inspection on HTTPS TCP 443 (catches CDN/shared IPs immediately!)
  for (const pat of (app.tlsPatterns || []).slice(0, 3)) {
    cmds.push(
      addTop(`chain=forward protocol=tcp dst-port=443 tls-host=${mt.rosStr(pat)} action=${rosAction} ${scopeStr} comment=${mt.rosStr(`${tag} (TLS-SNI)`)}`)
    );
  }

  // 5. Extra app-specific ports (e.g., Gaming / P2P / VPN)
  for (const ep of app.extraPorts || []) {
    cmds.push(
      addTop(`chain=forward protocol=${ep.protocol} dst-port=${mt.rosStr(ep.dstPort)} action=${rosAction} ${scopeStr} comment=${mt.rosStr(`${tag} (Ports)`)}`)
    );
  }

  const results = [];
  for (const cmd of cmds) {
    const out = await mt.exec(dev, cmd);
    results.push({ cmd, stdout: out.stdout, stderr: out.stderr });
  }
  return { app, listName, tag, results };
}

/**
 * Remove an Application Control Policy completely
 */
async function removeAppPolicy(dev, appId) {
  const listName = `ngfw-app-${appId}`;
  const cmds = [
    `/ip firewall filter remove [find comment~${mt.rosStr(`\\[NGFW:APP:${appId}\\]`)}]`,
    `/ip firewall address-list remove [find list=${mt.rosStr(listName)}]`,
  ];
  for (const cmd of cmds) {
    await mt.exec(dev, cmd);
  }
  return { ok: true };
}

/**
 * Toggle Enable/Disable for an Application Control Policy
 */
async function toggleAppPolicy(dev, appId, disabled) {
  const cmd = `/ip firewall filter set [find comment~${mt.rosStr(`\\[NGFW:APP:${appId}\\]`)}] disabled=${disabled ? 'yes' : 'no'}`;
  await mt.exec(dev, cmd);
  return { ok: true };
}

/**
 * Create a Service / L3-L4 Firewall Security Policy (FortiGate / Palo Alto style)
 */
async function deployServicePolicy(dev, opts) {
  const {
    name = 'Security Policy',
    chain = 'forward',
    serviceId = '',
    protocol = 'tcp',
    dstPort = '',
    srcAddress = '',
    dstAddress = '',
    inInterface = '',
    outInterface = '',
    action = 'drop',
    schedule = '',
    log = true,
    placeTop = true,
  } = opts || {};

  const svc = SERVICE_CATALOG.find((s) => s.id === serviceId);
  const proto = svc ? svc.protocol : protocol;
  const port = svc ? svc.dstPort : dstPort;
  const svcLabel = svc ? svc.name : (port ? `${proto.toUpperCase()}/${port}` : proto.toUpperCase());
  const comment = `[NGFW:SVC:${svc ? svc.id : 'custom'}] ${name} (${svcLabel})`;

  const args = [
    `chain=${chain}`,
    `action=${action}`,
  ];
  if (proto && proto !== 'any') args.push(`protocol=${proto}`);
  if (port && (proto === 'tcp' || proto === 'udp')) args.push(`dst-port=${mt.rosStr(port)}`);
  if (srcAddress && srcAddress !== 'any') args.push(`src-address=${mt.rosStr(srcAddress)}`);
  if (dstAddress && dstAddress !== 'any') args.push(`dst-address=${mt.rosStr(dstAddress)}`);
  if (inInterface && inInterface !== 'any') args.push(`in-interface=${mt.rosStr(inInterface)}`);
  if (outInterface && outInterface !== 'any') args.push(`out-interface=${mt.rosStr(outInterface)}`);
  if (schedule) args.push(`time=${mt.rosStr(schedule)}`);
  if (action === 'reject') args.push(`reject-with=icmp-network-unreachable`);
  if (log && action !== 'log') args.push(`log=yes log-prefix=${mt.rosStr(`NGFW-SVC:`)}`);
  args.push(`comment=${mt.rosStr(comment)}`);
  const cmd = placeTop
    ? `:if ([:len [/ip firewall filter find]] > 0) do={ /ip firewall filter add ${args.join(' ')} place-before=[:pick [/ip firewall filter find] 0] } else={ /ip firewall filter add ${args.join(' ')} }`
    : `/ip firewall filter add ${args.join(' ')}`;
  const out = await mt.exec(dev, cmd);
  if (out.stdout && /failure|error|invalid|expected/i.test(out.stdout)) {
    throw new Error(out.stdout);
  }
  return { cmd, comment, out };
}

/**
 * Toggle or delete an individual firewall filter rule by comment or index
 */
async function toggleRule(dev, { comment, chain, action, disabled }) {
  const cmd = comment
    ? `/ip firewall filter set [find comment=${mt.rosStr(comment)}] disabled=${disabled ? 'yes' : 'no'}`
    : `/ip firewall filter set [find chain=${chain} action=${action}] disabled=${disabled ? 'yes' : 'no'}`;
  return mt.exec(dev, cmd);
}

async function deleteRule(dev, { comment }) {
  if (!comment) throw new Error('Rule comment diperlukan untuk menghapus rule secara aman');
  const cmd = `/ip firewall filter remove [find comment=${mt.rosStr(comment)}]`;
  return mt.exec(dev, cmd);
}

module.exports = {
  APP_CATALOG,
  SERVICE_CATALOG,
  getFirewallState,
  deployAppPolicy,
  removeAppPolicy,
  toggleAppPolicy,
  deployServicePolicy,
  toggleRule,
  deleteRule,
};
