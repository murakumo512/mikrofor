import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Network, Server, Users, Globe, Share2, Database,
  Shield, Wifi, Activity, Terminal, LogOut, Sun, Moon, Radio, ChevronDown, ChevronRight, Flame,
  Layers, MapPin, Clock, ShieldCheck, ShieldAlert, ScrollText, Sparkles, Palette, Pencil, X, Save,
  GitFork, Ticket, ArrowRightLeft, Gauge, Route as RouteIcon, Lock, Waypoints
} from 'lucide-react';
import { api, logout } from './api';
import DashboardPage from './pages/DashboardPage';
import TopologyPage from './pages/TopologyPage';
import DevicesPage from './pages/DevicesPage';
import ClientsPage from './pages/ClientsPage';
import IpInterfacesPage from './pages/IpInterfacesPage';
import BridgeVlanPage from './pages/BridgeVlanPage';
import SdwanPage from './pages/SdwanPage';
import PbrPage from './pages/PbrPage';
import DhcpPage from './pages/DhcpPage';
import HotspotPage from './pages/HotspotPage';
import UsersAdminPage from './pages/UsersAdminPage';
import DnsPage from './pages/DnsPage';
import WireguardPage from './pages/WireguardPage';
import CapsmanPage from './pages/CapsmanPage';
import FirewallPage from './pages/FirewallPage';
import FortiPolicyPage from './pages/FortiPolicyPage';
import FortiObjectsPage from './pages/FortiObjectsPage';
import VirtualIpsPage from './pages/VirtualIpsPage';
import TrafficShapersPage from './pages/TrafficShapersPage';
import IdsIpsPage from './pages/IdsIpsPage';
import LogsPage from './pages/LogsPage';
import GraphicsPage from './pages/GraphicsPage';
import TerminalAuditPage from './pages/TerminalAuditPage';

// 1:1 FortiOS 7.x Menu Hierarchy
const FORTIOS_MENU = [
  {
    id: 'grp-dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    items: [
      { id: 'dashboard', label: 'Status', icon: LayoutDashboard },
      { id: 'graphics', label: 'Network & Traffic', icon: Activity },
      { id: 'clients', label: 'Assets & Users', icon: Users },
      { id: 'topology', label: 'Security Fabric Topology', icon: Network },
    ],
  },
  {
    id: 'grp-network',
    label: 'Network',
    icon: Globe,
    items: [
      { id: 'ip', label: 'Interfaces & VLAN', icon: Globe },
      { id: 'bridge', label: 'Bridge & VLAN (Cisco)', icon: Network },
      { id: 'dns', label: 'DNS & Strict Guard', icon: Database },
      { id: 'dhcp', label: 'DHCP Servers', icon: Share2 },
      { id: 'routes', label: 'Static & Dynamic Routes', icon: RouteIcon },
      { id: 'sdwan', label: 'SD-WAN (WireGuard)', icon: Waypoints },
      { id: 'pbr', label: 'Policy Routes (PBR/LB)', icon: GitFork },
    ],
  },
  {
    id: 'grp-policy',
    label: 'Policy & Objects',
    icon: Flame,
    items: [
      { id: 'forti-policy', label: 'Firewall Policy', icon: Flame },
      { id: 'forti-addresses', label: 'Addresses & Zones', icon: MapPin },
      { id: 'forti-services', label: 'Services', icon: Layers },
      { id: 'forti-schedules', label: 'Schedules', icon: Clock },
      { id: 'vip', label: 'Virtual IPs (Port Fwd)', icon: ArrowRightLeft },
      { id: 'shapers', label: 'Traffic Shapers (QoS)', icon: Gauge },
    ],
  },
  {
    id: 'grp-security',
    label: 'Security Profiles',
    icon: ShieldCheck,
    items: [
      { id: 'forti-profiles', label: 'Web Filter & App Control', icon: ShieldCheck },
      { id: 'ids-ips', label: 'Intrusion Prevention', icon: ShieldAlert },
      { id: 'firewall', label: 'Quick App & Raw Rules', icon: Shield },
    ],
  },
  {
    id: 'grp-vpn',
    label: 'VPN',
    icon: Lock,
    items: [
      { id: 'wireguard', label: 'WireGuard Tunnels', icon: Shield },
    ],
  },
  {
    id: 'grp-user',
    label: 'User & Authentication',
    icon: Ticket,
    items: [
      { id: 'hotspot', label: 'Captive Portal & Billing', icon: Ticket },
      { id: 'users-admin', label: 'Admin Users & Roles', icon: Users, superadminOnly: true },
    ],
  },
  {
    id: 'grp-wifi',
    label: 'WiFi & Switch Controller',
    icon: Wifi,
    items: [
      { id: 'capsman', label: 'Managed APs (CAPsMAN)', icon: Wifi },
      { id: 'devices', label: 'Managed Devices', icon: Server },
    ],
  },
  {
    id: 'grp-log',
    label: 'Log & Report',
    icon: ScrollText,
    items: [
      { id: 'logs', label: 'Forward Traffic & Syslog', icon: ScrollText },
      { id: 'terminal', label: 'System Events & CLI', icon: Terminal },
    ],
  },
];

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('mikrofi_theme') || 'jelly'); // 'dark' | 'light' | 'adminty' | 'jelly'
  const [brandName, setBrandName] = useState(() => localStorage.getItem('mikrofi_brand_name') || 'Network Console');
  const [brandSub, setBrandSub] = useState(() => localStorage.getItem('mikrofi_brand_sub') || 'MikroTik Controller');
  const [editingBrand, setEditingBrand] = useState(false);
  const [brandDraft, setBrandDraft] = useState({ name: '', sub: '' });
  const [page, setPage] = useState('dashboard');
  const [openGroups, setOpenGroups] = useState({
    'grp-dashboard': true,
    'grp-network': true,
    'grp-policy': true,
    'grp-security': false,
    'grp-vpn': false,
    'grp-user': false,
    'grp-wifi': false,
    'grp-log': false,
  });

  const navigateTo = (targetPage) => {
    setPage(targetPage);
    const parent = FORTIOS_MENU.find((g) => g.items.some((i) => i.id === targetPage));
    if (parent) setOpenGroups((prev) => ({ ...prev, [parent.id]: true }));
  };

  const toggleGroup = (gid) => {
    setOpenGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };
  const [devices, setDevices] = useState([]);
  const [activeSite, setActiveSite] = useState('ALL');
  const [activeDeviceId, setActiveDeviceId] = useState('');
  const [telemetry, setTelemetry] = useState([]);
  const [liveSyslog, setLiveSyslog] = useState([]);
  const [toast, setToast] = useState(null);
  const wsRef = useRef(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('adminty', theme === 'adminty');
    root.classList.toggle('jelly', theme === 'jelly');
    root.classList.toggle('fortios', theme === 'fortios');
    try { localStorage.setItem('mikrofi_theme', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    fetch('/api/brand')
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => {
        if (b?.brandName) setBrandName(b.brandName);
        if (b && b.brandSub !== undefined) setBrandSub(b.brandSub);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.title = brandSub ? `${brandName} — ${brandSub}` : brandName;
    try {
      localStorage.setItem('mikrofi_brand_name', brandName);
      localStorage.setItem('mikrofi_brand_sub', brandSub);
    } catch {}
  }, [brandName, brandSub]);

  const saveBrand = async (e) => {
    e.preventDefault();
    const n = brandDraft.name.trim() || 'Network Console';
    const s = brandDraft.sub.trim();
    setBrandName(n);
    setBrandSub(s);
    setEditingBrand(false);
    try {
      await api('/settings', { method: 'PUT', body: { brandName: n, brandSub: s } });
      notify('Nama aplikasi berhasil diperbarui', 'success');
    } catch {}
  };

  const cycleTheme = () => {
    setTheme((t) => (t === 'fortios' ? 'jelly' : t === 'jelly' ? 'dark' : t === 'dark' ? 'light' : t === 'light' ? 'adminty' : 'fortios'));
  };

  const notify = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast((t) => (t?.message === message ? null : t)), 4000);
  };

  const loadDevices = async () => {
    try {
      const list = await api('/devices');
      setDevices(list);
      if (list.length > 0 && !list.some((d) => d.id === activeDeviceId)) {
        setActiveDeviceId(list[0].id);
      }
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  // Check HttpOnly session cookie on initial load
  useEffect(() => {
    api('/auth/me')
      .then((r) => {
        if (r?.user) {
          setCurrentUser(r.user);
          setAuthed(true);
        }
      })
      .catch(() => {
        setAuthed(false);
        setCurrentUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (authed) {
      loadDevices();
      if (!currentUser) {
        api('/auth/me').then((r) => setCurrentUser(r?.user || null)).catch(() => {});
      }
    } else {
      setCurrentUser(null);
    }
  }, [authed]);

  // Load historical metrics & subscribe WebSocket telemetry for active device
  useEffect(() => {
    if (!authed || !activeDeviceId) return;
    setTelemetry([]);
    api(`/devices/${activeDeviceId}/metrics?limit=120`)
      .then((pts) => setTelemetry(pts || []))
      .catch(() => {});

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', deviceId: activeDeviceId }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'telemetry' && msg.deviceId === activeDeviceId && msg.point) {
          setTelemetry((prev) => [...prev.slice(-119), msg.point]);
        }
        if (msg.type === 'syslog' && msg.event) {
          setLiveSyslog((prev) => [msg.event, ...prev.slice(0, 99)]);
        }
      } catch {}
    };

    return () => {
      try { ws.close(); } catch {}
    };
  }, [authed, activeDeviceId]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0b0e14] flex items-center justify-center text-slate-400 text-xs">
        Verifying secure session...
      </div>
    );
  }

  if (!authed) {
    return <LoginScreen brandName={brandName} brandSub={brandSub} onSuccess={(u) => { setCurrentUser(u || null); setAuthed(true); }} />;
  }

  const sites = Array.from(new Set(devices.map((d) => d.site || 'Default Site')));
  const siteDevices = activeSite === 'ALL' ? devices : devices.filter((d) => (d.site || 'Default Site') === activeSite);
  const activeDevice = siteDevices.find((d) => d.id === activeDeviceId) || siteDevices[0] || devices[0] || null;

  const handleSiteChange = (site) => {
    setActiveSite(site);
    const matching = site === 'ALL' ? devices : devices.filter((d) => (d.site || 'Default Site') === site);
    if (matching.length > 0 && !matching.some((d) => d.id === activeDeviceId)) {
      setActiveDeviceId(matching[0].id);
    }
  };

  return (
    <div className="adminty-main min-h-screen flex bg-slate-50 dark:bg-[#0e1116] text-slate-900 dark:text-slate-100">
      {/* UniFi Left Dark Icon Rail */}
      <aside className="jelly-sidebar adminty-sidebar w-16 lg:w-56 bg-[#13161c] border-r border-[#222733] flex flex-col shrink-0 select-none">
        <div className="h-14 px-3 lg:px-4 flex items-center gap-3 border-b border-[#222733]">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#006fff] to-cyan-400 flex items-center justify-center shadow-lg shadow-[#006fff]/30 shrink-0">
            <Radio className="w-5 h-5 text-white keep-white" />
          </div>
          <div className="hidden lg:flex items-center justify-between gap-2 min-w-0 flex-1 group">
            <div className="min-w-0">
              <div className="font-bold text-sm text-white tracking-tight truncate">{brandName}</div>
              {brandSub && <div className="text-[10px] text-slate-400 uppercase tracking-wider truncate">{brandSub}</div>}
            </div>
            <button
              type="button"
              onClick={() => { setBrandDraft({ name: brandName, sub: brandSub }); setEditingBrand(true); }}
              className="opacity-60 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-slate-300 shrink-0"
              title="Ganti Nama Aplikasi"
              aria-label="Edit App Name"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        </div>

        <nav className="flex-1 py-2.5 px-2 space-y-1 overflow-y-auto">
          {FORTIOS_MENU.map((grp) => {
            const GrpIcon = grp.icon;
            const isOpen = !!openGroups[grp.id];
            const hasActive = grp.items.some((i) => i.id === page);
            return (
              <div key={grp.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(grp.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition ${
                    hasActive
                      ? 'text-emerald-400 bg-emerald-500/10'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                  title={grp.label}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <GrpIcon className="w-4 h-4 shrink-0 mx-auto lg:mx-0" />
                    <span className="hidden lg:inline truncate">{grp.label}</span>
                  </span>
                  <span className="hidden lg:inline shrink-0 opacity-70">
                    {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {isOpen && (
                  <div className="lg:pl-3 space-y-0.5">
                    {grp.items.filter((item) => !item.superadminOnly || currentUser?.role === 'superadmin').map((item) => {
                      const Icon = item.icon;
                      const active = page === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => navigateTo(item.id)}
                          title={item.label}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition relative ${
                            active
                              ? 'bg-[#006fff]/15 text-[#4da1ff] font-semibold'
                              : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                          }`}
                        >
                          {active && <span className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-[#006fff]" />}
                          <Icon className="w-3.5 h-3.5 shrink-0 mx-auto lg:mx-0" />
                          <span className="hidden lg:inline truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-2 border-t border-[#222733] space-y-1">
          <button
            onClick={cycleTheme}
            aria-label={`Switch theme (current: ${theme})`}
            title={`Theme: ${theme.toUpperCase()} (klik untuk ganti)`}
            className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/5"
          >
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 mx-auto lg:mx-0" />
            ) : theme === 'light' ? (
              <Sun className="w-4 h-4 mx-auto lg:mx-0 text-amber-400" />
            ) : theme === 'adminty' ? (
              <Palette className="w-4 h-4 mx-auto lg:mx-0 text-[#01a9ac]" />
            ) : theme === 'fortios' ? (
              <Shield className="w-4 h-4 mx-auto lg:mx-0 text-[#4ade80]" />
            ) : (
              <Sparkles className="w-4 h-4 mx-auto lg:mx-0 text-[#FF6B6B]" />
            )}
            <span className="hidden lg:inline">
              {theme === 'dark' ? 'Dark Mode' : theme === 'light' ? 'Light Mode' : theme === 'adminty' ? 'Adminty' : theme === 'fortios' ? 'FortiOS 7.6' : 'Jelly Pastel'}
            </span>
          </button>
          <button
            onClick={async () => { await logout(); setCurrentUser(null); setAuthed(false); }}
            aria-label="Sign Out"
            className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10"
          >
            <LogOut className="w-4 h-4 mx-auto lg:mx-0" />
            <span className="hidden lg:inline">Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top UniFi Console Header */}
        <header className="jelly-header adminty-header h-14 px-5 bg-white/80 dark:bg-[#13161c]/90 backdrop-blur border-b border-slate-200 dark:border-[#222733] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            {/* UniFi Site Switcher */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 hidden md:inline">Site:</span>
              <div className="relative">
                <select
                  className="appearance-none pl-3 pr-7 py-1.5 rounded-lg bg-[#006fff]/10 border border-[#006fff]/30 text-[#4da1ff] text-xs font-semibold focus:outline-none focus:border-[#006fff]"
                  value={activeSite}
                  onChange={(e) => handleSiteChange(e.target.value)}
                >
                  <option value="ALL">All Sites ({devices.length})</option>
                  {sites.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#4da1ff] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 hidden sm:inline">Router:</span>
            <div className="relative">
              <select
                className="appearance-none pl-3 pr-8 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1b202b] border border-slate-200 dark:border-[#2c3342] text-xs font-semibold focus:outline-none focus:border-[#006fff]"
                value={activeDevice?.id || ''}
                onChange={(e) => setActiveDeviceId(e.target.value)}
              >
                {siteDevices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.host}) — {d.board || 'RB'}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Telemetry
            </span>
            <span className="text-slate-400 font-mono hidden sm:inline">{devices.length} Device(s)</span>
          </div>
        </header>

        {/* Page Body — key={activeDevice?.id} guarantees zero stale state when switching sites/routers */}
        <main key={activeDevice?.id || 'none'} className="flex-1 p-5 max-w-[1600px] w-full mx-auto">
          {page === 'dashboard' && <DashboardPage device={activeDevice} telemetry={telemetry} onNotify={notify} onNavigate={navigateTo} />}
          {page === 'topology' && <TopologyPage device={activeDevice} onNotify={notify} />}
          {page === 'devices' && (
            <DevicesPage
              devices={devices}
              activeDevice={activeDevice}
              onSelectDevice={(d) => { setActiveDeviceId(d.id); navigateTo('dashboard'); }}
              onRefreshDevices={loadDevices}
              onNotify={notify}
            />
          )}
          {page === 'clients' && <ClientsPage device={activeDevice} onNotify={notify} />}
          {page === 'ip' && <IpInterfacesPage device={activeDevice} initialTab="addresses" onNotify={notify} />}
          {page === 'bridge' && <BridgeVlanPage device={activeDevice} onNotify={notify} />}
          {page === 'routes' && <IpInterfacesPage device={activeDevice} initialTab="routes" onNotify={notify} />}
          {page === 'sdwan' && <SdwanPage device={activeDevice} devices={devices} telemetry={telemetry} onNotify={notify} />}
          {page === 'pbr' && <PbrPage device={activeDevice} onNotify={notify} />}
          {page === 'dhcp' && <DhcpPage device={activeDevice} onNotify={notify} />}
          {page === 'hotspot' && <HotspotPage device={activeDevice} onNotify={notify} />}
          {page === 'users-admin' && <UsersAdminPage onNotify={notify} />}
          {page === 'dns' && <DnsPage device={activeDevice} onNotify={notify} />}
          {page === 'forti-policy' && <FortiPolicyPage device={activeDevice} onNotify={notify} onNavigate={navigateTo} />}
          {page === 'forti-addresses' && <FortiObjectsPage device={activeDevice} initialSection="addresses" onNotify={notify} />}
          {page === 'forti-services' && <FortiObjectsPage device={activeDevice} initialSection="services" onNotify={notify} />}
          {page === 'forti-schedules' && <FortiObjectsPage device={activeDevice} initialSection="schedules" onNotify={notify} />}
          {page === 'vip' && <VirtualIpsPage device={activeDevice} onNotify={notify} />}
          {page === 'shapers' && <TrafficShapersPage device={activeDevice} onNotify={notify} />}
          {page === 'forti-profiles' && <FortiObjectsPage device={activeDevice} initialSection="profiles" onNotify={notify} />}
          {page === 'ids-ips' && <IdsIpsPage device={activeDevice} onNotify={notify} />}
          {page === 'logs' && <LogsPage device={activeDevice} liveSyslogEvents={liveSyslog} onNotify={notify} />}
          {page === 'firewall' && <FirewallPage device={activeDevice} onNotify={notify} />}
          {page === 'wireguard' && <WireguardPage device={activeDevice} onNotify={notify} />}
          {page === 'capsman' && <CapsmanPage device={activeDevice} devices={devices} onNotify={notify} />}
          {page === 'graphics' && <GraphicsPage device={activeDevice} telemetry={telemetry} />}
          {page === 'terminal' && <TerminalAuditPage device={activeDevice} onNotify={notify} />}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-medium shadow-xl border backdrop-blur ${
            toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
          }`}
        >
          {toast.message}
        </div>
      )}
      {editingBrand && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveBrand} className="unifi-card w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Customize App Name</h3>
              <button type="button" onClick={() => setEditingBrand(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">App Name</label>
                <input className="unifi-input" required value={brandDraft.name} onChange={(e) => setBrandDraft({ ...brandDraft, name: e.target.value })} placeholder="Network Console" />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Subtitle (Optional)</label>
                <input className="unifi-input" value={brandDraft.sub} onChange={(e) => setBrandDraft({ ...brandDraft, sub: e.target.value })} placeholder="Lab Jaringan" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingBrand(false)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function LoginScreen({ brandName, brandSub, onSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErr('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: { username, password } });
      onSuccess(res?.user);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0e14] flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-[#141821] border border-[#242a38] rounded-2xl p-7 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#006fff] to-cyan-400 flex items-center justify-center mx-auto shadow-lg shadow-[#006fff]/30">
            <Radio className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">{brandName || 'Network Console'}</h1>
          {brandSub && <p className="text-xs text-slate-400">{brandSub}</p>}
        </div>

        {err && <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs text-center">{err}</div>}

        <div className="space-y-3">
          <div>
            <label className="text-xs text-slate-400 block mb-1">Username</label>
            <input className="unifi-input" autoComplete="username" placeholder="Enter username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Password</label>
            <input className="unifi-input" type="password" autoComplete="current-password" placeholder="Enter password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        </div>

        <button type="submit" disabled={loading} className="unifi-btn-primary w-full py-2.5">
          {loading ? 'Signing in...' : 'Sign In to Console'}
        </button>
      </form>
    </div>
  );
}
