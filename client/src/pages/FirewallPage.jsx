import React, { useEffect, useState } from 'react';
import {
  ShieldAlert, ShieldCheck, ShieldBan, RefreshCw, Plus, Trash2,
  Power, Layers, Flame, Search, Globe, Clock
} from 'lucide-react';
import { api, formatBytes } from '../api';

export default function FirewallPage({ device, onNotify }) {
  const [data, setData] = useState({
    rules: [],
    addressLists: [],
    interfaces: [],
    activeApps: {},
    appCatalog: [],
    serviceCatalog: [],
  });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('apps');
  const [catFilter, setCatFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');

  // Scope bar for Application Control (FortiGate/Palo Alto style)
  const [appScope, setAppScope] = useState({
    action: 'drop',
    srcAddress: '',
    inInterface: 'any',
    schedule: '',
    log: true,
  });

  // Custom App / Domain form
  const [customApp, setCustomApp] = useState({
    customName: '',
    customDomains: '',
  });

  // Service Policy form
  const [svcForm, setSvcForm] = useState({
    name: 'Block Insecure Service',
    chain: 'forward',
    serviceId: 'telnet',
    protocol: 'tcp',
    dstPort: '',
    srcAddress: '',
    dstAddress: '',
    inInterface: 'any',
    outInterface: 'any',
    action: 'drop',
    schedule: '',
    log: true,
    placeTop: true,
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/firewall`);
      setData(res);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const handleDeployApp = async (appId) => {
    setBusyId(appId);
    try {
      await api(`/devices/${device.id}/firewall/app`, {
        method: 'POST',
        body: { appId, ...appScope },
      });
      onNotify?.(`Policy ${appScope.action.toUpperCase()} untuk ${appId} berhasil diterapkan!`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleDeployCustomApp = async (e) => {
    e.preventDefault();
    if (!customApp.customName || !customApp.customDomains) return;
    setBusyId('custom');
    try {
      await api(`/devices/${device.id}/firewall/app`, {
        method: 'POST',
        body: {
          customName: customApp.customName,
          customDomains: customApp.customDomains,
          ...appScope,
        },
      });
      onNotify?.(`Custom App Policy "${customApp.customName}" berhasil diterapkan!`, 'success');
      setCustomApp({ customName: '', customDomains: '' });
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleApp = async (appId, currentlyEnabled) => {
    setBusyId(appId);
    try {
      await api(`/devices/${device.id}/firewall/app/toggle`, {
        method: 'PUT',
        body: { appId, disabled: currentlyEnabled },
      });
      onNotify?.(`Policy ${appId} ${currentlyEnabled ? 'dinonaktifkan' : 'diaktifkan'}`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleRemoveApp = async (appId) => {
    if (!confirm(`Hapus semua firewall rules & address-list untuk ${appId}?`)) return;
    setBusyId(appId);
    try {
      await api(`/devices/${device.id}/firewall/app`, {
        method: 'DELETE',
        body: { appId },
      });
      onNotify?.(`Policy ${appId} dihapus`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleDeployService = async (e) => {
    e.preventDefault();
    setBusyId('svc');
    try {
      await api(`/devices/${device.id}/firewall/service`, {
        method: 'POST',
        body: svcForm,
      });
      onNotify?.(`Service Policy "${svcForm.name}" berhasil diterapkan!`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleRule = async (r) => {
    try {
      await api(`/devices/${device.id}/firewall/rule/toggle`, {
        method: 'PUT',
        body: { comment: r.comment, chain: r.chain, action: r.action, disabled: !r.disabled },
      });
      onNotify?.(`Rule ${r.disabled ? 'enabled' : 'disabled'}`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const handleDeleteRule = async (r) => {
    if (!r.comment) return onNotify?.('Rule tanpa comment tidak dihapus demi keamanan (gunakan terminal)', 'error');
    if (!confirm(`Hapus firewall rule "${r.comment}"?`)) return;
    try {
      await api(`/devices/${device.id}/firewall/rule`, {
        method: 'DELETE',
        body: { comment: r.comment },
      });
      onNotify?.('Firewall rule dihapus', 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const categories = ['All', ...Array.from(new Set((data.appCatalog || []).map((a) => a.category)))];
  const filteredApps = (data.appCatalog || []).filter((a) => {
    if (catFilter !== 'All' && a.category !== catFilter) return false;
    if (search && !a.name.toLowerCase().includes(search.toLowerCase()) && !a.category.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const activeAppCount = Object.values(data.activeApps || {}).filter((a) => a.enabled).length;
  const ngfwRuleCount = (data.rules || []).filter((r) => (r.comment || '').includes('[NGFW:')).length;
  const totalDroppedPkts = (data.rules || [])
    .filter((r) => r.action === 'drop' || r.action === 'reject')
    .reduce((acc, r) => acc + (parseInt(r.packets || '0', 10) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Flame className="w-5 h-5 text-rose-500" /> NGFW Security Policy & Application Control
          </h2>
          <p className="text-xs text-slate-400">
            FortiGate / Palo Alto style Application Blocker (TLS-SNI + DNS Address-List + QUIC) & L3/L4 Service Policy pada {device?.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
            <button onClick={() => setTab('apps')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${tab === 'apps' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              App Control ({activeAppCount})
            </button>
            <button onClick={() => setTab('services')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${tab === 'services' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              Service Policy
            </button>
            <button onClick={() => setTab('policies')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${tab === 'policies' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              Firewall Rules ({data.rules.length})
            </button>
          </div>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Blocked Applications</div>
          <div className="text-2xl font-bold mt-1 text-rose-400">{activeAppCount}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">NGFW Managed Rules</div>
          <div className="text-2xl font-bold mt-1 text-[#006fff]">{ngfwRuleCount}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Total Filter Rules</div>
          <div className="text-2xl font-bold mt-1 text-slate-200">{data.rules.length}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Total Dropped Packets</div>
          <div className="text-2xl font-bold mt-1 text-amber-400 font-mono">{totalDroppedPkts.toLocaleString()}</div>
        </div>
      </div>

      {/* TAB 1: APPLICATION CONTROL (FORTIGATE / PALO ALTO APP-ID) */}
      {tab === 'apps' && (
        <div className="space-y-5">
          {/* Policy Scope Bar */}
          <div className="unifi-card p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#006fff]" /> Policy Scope & Enforcement Profile (berlaku saat klik Block / Apply)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Action</label>
                <select className="unifi-input py-1.5 text-xs" value={appScope.action} onChange={(e) => setAppScope({ ...appScope, action: e.target.value })}>
                  <option value="drop">DROP (Silent Block)</option>
                  <option value="reject">REJECT (ICMP Reset)</option>
                  <option value="log">MONITOR / LOG ONLY</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Source Subnet / IP (kosong = All)</label>
                <input className="unifi-input py-1.5 text-xs font-mono" placeholder="e.g. 192.168.10.0/24" value={appScope.srcAddress} onChange={(e) => setAppScope({ ...appScope, srcAddress: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Source Zone / Interface</label>
                <select className="unifi-input py-1.5 text-xs" value={appScope.inInterface} onChange={(e) => setAppScope({ ...appScope, inInterface: e.target.value })}>
                  <option value="any">Any Interface (All LAN)</option>
                  {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1 flex items-center gap-1"><Clock className="w-3 h-3" /> Schedule (Optional)</label>
                <input className="unifi-input py-1.5 text-xs font-mono" placeholder="08:00:00-17:00:00,mon,tue,wed,thu,fri" value={appScope.schedule} onChange={(e) => setAppScope({ ...appScope, schedule: e.target.value })} />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={appScope.log} onChange={(e) => setAppScope({ ...appScope, log: e.target.checked })} className="rounded" />
                  Log Matched Traffic
                </label>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <button
                  key={c}
                  onClick={() => setCatFilter(c)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                    catFilter === c ? 'bg-[#006fff] text-white' : 'bg-slate-100 dark:bg-[#161a22] text-slate-400 hover:text-white border border-slate-200 dark:border-[#242a35]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className="unifi-input pl-8 py-1.5 text-xs" placeholder="Cari aplikasi..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {/* App Signature Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredApps.map((app) => {
              const active = data.activeApps?.[app.id];
              const isBusy = busyId === app.id;
              return (
                <div
                  key={app.id}
                  className={`unifi-card p-4 flex flex-col justify-between gap-3 transition ${
                    active?.enabled
                      ? 'border-rose-500/50 bg-rose-500/[0.03]'
                      : active
                      ? 'border-amber-500/40'
                      : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm flex items-center gap-2">
                          {app.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{app.category}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        active?.enabled
                          ? 'bg-rose-500/15 text-rose-400'
                          : active
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-emerald-500/10 text-emerald-400'
                      }`}>
                        {active?.enabled ? (active.action || 'BLOCKED').toUpperCase() : active ? 'PAUSED' : 'ALLOWED'}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {app.domains.slice(0, 3).map((d) => (
                        <span key={d} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#10141b] text-[10px] font-mono text-slate-400">
                          {d}
                        </span>
                      ))}
                    </div>

                    {active && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-[#242a35] flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>Hits: <strong className="text-rose-400">{active.packets}</strong> pkts</span>
                        <span>{formatBytes(active.bytes)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    {!active ? (
                      <button
                        onClick={() => handleDeployApp(app.id)}
                        disabled={isBusy}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 transition"
                      >
                        <ShieldBan className="w-3.5 h-3.5" /> {isBusy ? 'Applying...' : `Apply ${appScope.action.toUpperCase()}`}
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => handleToggleApp(app.id, active.enabled)}
                          disabled={isBusy}
                          className="flex-1 unifi-btn-secondary py-1.5 text-xs"
                        >
                          <Power className={`w-3.5 h-3.5 ${active.enabled ? 'text-amber-400' : 'text-emerald-400'}`} />
                          {active.enabled ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          onClick={() => handleRemoveApp(app.id)}
                          disabled={isBusy}
                          className="unifi-btn-danger py-1.5 px-2.5"
                          title="Remove Policy"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Custom App / Domain Blocker */}
          <form onSubmit={handleDeployCustomApp} className="unifi-card p-5 space-y-3">
            <div className="font-semibold text-sm flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#006fff]" /> Custom Application / Website Blocker
            </div>
            <p className="text-xs text-slate-400">
              Blokir domain / aplikasi kustom apa saja (otomatis membuat Address-List DNS + TLS-SNI inspection rule sesuai scope di atas).
            </p>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs text-slate-400 block mb-1">App / Policy Name</label>
                <input className="unifi-input" required placeholder="e.g. E-Commerce / Judi" value={customApp.customName} onChange={(e) => setCustomApp({ ...customApp, customName: e.target.value })} />
              </div>
              <div className="md:col-span-3">
                <label className="text-xs text-slate-400 block mb-1">Domains (pisahkan dengan koma atau spasi)</label>
                <input className="unifi-input font-mono" required placeholder="shopee.co.id, tokopedia.com, lazada.co.id" value={customApp.customDomains} onChange={(e) => setCustomApp({ ...customApp, customDomains: e.target.value })} />
              </div>
              <button type="submit" disabled={busyId === 'custom'} className="unifi-btn-primary h-[38px]">
                <ShieldBan className="w-4 h-4" /> Block Custom App
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SERVICE / PORT SECURITY POLICY BUILDER */}
      {tab === 'services' && (
        <form onSubmit={handleDeployService} className="unifi-card p-6 space-y-5">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#006fff]" /> Create L3/L4 Service Security Policy
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Drop / Reject / Accept layanan spesifik (Telnet, SSH, RDP, SMB, QUIC, BitTorrent, Winbox, atau custom port) antar zona/subnet.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Policy Name</label>
              <input className="unifi-input" required value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Firewall Chain</label>
              <select className="unifi-input" value={svcForm.chain} onChange={(e) => setSvcForm({ ...svcForm, chain: e.target.value })}>
                <option value="forward">forward (LAN ↔ WAN / Inter-VLAN)</option>
                <option value="input">input (Traffic menuju Router ini)</option>
                <option value="output">output (Traffic keluar dari Router)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Action</label>
              <select className="unifi-input font-semibold" value={svcForm.action} onChange={(e) => setSvcForm({ ...svcForm, action: e.target.value })}>
                <option value="drop">DROP</option>
                <option value="reject">REJECT</option>
                <option value="accept">ACCEPT</option>
                <option value="log">LOG ONLY</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Service Object</label>
              <select className="unifi-input" value={svcForm.serviceId} onChange={(e) => setSvcForm({ ...svcForm, serviceId: e.target.value })}>
                <option value="">-- Custom Protocol & Port --</option>
                {(data.serviceCatalog || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.category}] {s.name} ({s.protocol.toUpperCase()}{s.dstPort ? `:${s.dstPort}` : ''})
                  </option>
                ))}
              </select>
            </div>

            {!svcForm.serviceId && (
              <>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Custom Protocol</label>
                  <select className="unifi-input" value={svcForm.protocol} onChange={(e) => setSvcForm({ ...svcForm, protocol: e.target.value })}>
                    <option value="tcp">TCP</option>
                    <option value="udp">UDP</option>
                    <option value="icmp">ICMP</option>
                    <option value="any">Any</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Custom Dst Port(s)</label>
                  <input className="unifi-input font-mono" placeholder="e.g. 8080,8443 atau 1000-2000" value={svcForm.dstPort} onChange={(e) => setSvcForm({ ...svcForm, dstPort: e.target.value })} />
                </div>
              </>
            )}

            <div>
              <label className="text-xs text-slate-400 block mb-1">Source Interface (Zone)</label>
              <select className="unifi-input" value={svcForm.inInterface} onChange={(e) => setSvcForm({ ...svcForm, inInterface: e.target.value })}>
                <option value="any">Any</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Destination Interface (Zone)</label>
              <select className="unifi-input" value={svcForm.outInterface} onChange={(e) => setSvcForm({ ...svcForm, outInterface: e.target.value })}>
                <option value="any">Any</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Source IP / CIDR (Optional)</label>
              <input className="unifi-input font-mono" placeholder="e.g. 192.168.10.0/24" value={svcForm.srcAddress} onChange={(e) => setSvcForm({ ...svcForm, srcAddress: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Destination IP / CIDR (Optional)</label>
              <input className="unifi-input font-mono" placeholder="e.g. 192.168.100.0/24" value={svcForm.dstAddress} onChange={(e) => setSvcForm({ ...svcForm, dstAddress: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Schedule (Optional)</label>
              <input className="unifi-input font-mono" placeholder="08:00:00-17:00:00,mon,tue,wed,thu,fri" value={svcForm.schedule} onChange={(e) => setSvcForm({ ...svcForm, schedule: e.target.value })} />
            </div>
            <div className="flex items-end gap-4 pb-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={svcForm.log} onChange={(e) => setSvcForm({ ...svcForm, log: e.target.checked })} className="rounded" />
                Log Hits
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={svcForm.placeTop} onChange={(e) => setSvcForm({ ...svcForm, placeTop: e.target.checked })} className="rounded" />
                Priority Top
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={busyId === 'svc'} className="unifi-btn-primary">
              <Plus className="w-4 h-4" /> {busyId === 'svc' ? 'Deploying Policy...' : 'Deploy Security Policy'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: ACTIVE FIREWALL FILTER RULES TABLE */}
      {tab === 'policies' && (
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
            <span className="font-semibold text-sm">Active Firewall Filter Policies ({data.rules.length})</span>
            <span className="text-xs text-slate-400">Urutan evaluasi dari atas ke bawah (Top-Down)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Chain</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Match (Service / App / Dest)</th>
                  <th className="py-2.5 px-3">Policy / Comment</th>
                  <th className="py-2.5 px-3 text-right">Hits (Pkts / Bytes)</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.rules.map((r, idx) => (
                  <tr key={idx} className={r.disabled ? 'opacity-45' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{r._index}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                        r.action === 'drop'
                          ? 'bg-rose-500/15 text-rose-400'
                          : r.action === 'reject'
                          ? 'bg-amber-500/15 text-amber-400'
                          : r.action === 'accept' || r.action === 'fasttrack-connection'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-cyan-500/15 text-cyan-400'
                      }`}>
                        {r.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono">{r.chain}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">
                      {r['src-address'] || r['in-interface'] || 'any'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      {[
                        r.protocol && r.protocol.toUpperCase(),
                        r['dst-port'] && `:${r['dst-port']}`,
                        r['tls-host'] && `SNI:${r['tls-host']}`,
                        r['dst-address-list'] && `List:${r['dst-address-list']}`,
                        r['dst-address'] && `Dst:${r['dst-address']}`,
                      ].filter(Boolean).join(' ') || 'any'}
                    </td>
                    <td className="py-2.5 px-3 max-w-[240px] truncate">{r.comment || '-'}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                      {Number(r.packets || 0).toLocaleString()} / {formatBytes(r.bytes)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {!r.dynamic && (
                        <div className="inline-flex gap-1">
                          <button onClick={() => handleToggleRule(r)} className="unifi-btn-secondary py-1 px-2" title="Enable/Disable">
                            <Power className={`w-3 h-3 ${r.disabled ? 'text-emerald-400' : 'text-amber-400'}`} />
                          </button>
                          {r.comment && (
                            <button onClick={() => handleDeleteRule(r)} className="unifi-btn-danger py-1 px-2" title="Delete">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
