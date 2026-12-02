import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2, Power, Globe, Route, Layers, Network, GitBranch, Search, Pencil, Save, X } from 'lucide-react';
import { api, formatBytes } from '../api';

export default function IpInterfacesPage({ device, onNotify, initialTab = 'addresses' }) {
  const [data, setData] = useState({ addresses: [], interfaces: [], routes: [] });
  const [netCfg, setNetCfg] = useState({
    interfaces: [], ethernet: [], bridges: [], bridgePorts: [], bridgeVlans: [], vlans: [], addresses: [], dhcpServers: [],
  });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(initialTab);
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  const [cfgSubTab, setCfgSubTab] = useState('ports');
  const [cfgFilter, setCfgFilter] = useState('');
  const [routeFilter, setRouteFilter] = useState('all');
  const [editingIp, setEditingIp] = useState(null);
  const [editingRoute, setEditingRoute] = useState(null);
  const [form, setForm] = useState({ address: '', interface: '', comment: '' });
  const [routeForm, setRouteForm] = useState({ dstAddress: '0.0.0.0/0', gateway: '', distance: 1, comment: '' });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const [ipRes, cfgRes] = await Promise.allSettled([
        api(`/devices/${device.id}/ip/addresses`),
        api(`/devices/${device.id}/network-config`),
      ]);
      if (ipRes.status === 'fulfilled') {
        const res = ipRes.value;
        setData(res);
        if (!form.interface && res.interfaces?.length) {
          setForm((f) => ({ ...f, interface: res.interfaces[0].name }));
        }
      } else {
        throw ipRes.reason;
      }
      if (cfgRes.status === 'fulfilled') {
        setNetCfg(cfgRes.value);
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const addAddress = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/ip/addresses`, { method: 'POST', body: form });
      onNotify?.(`IP ${form.address} ditambahkan ke ${form.interface}`, 'success');
      setForm({ ...form, address: '', comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleAddress = async (a) => {
    try {
      await api(`/devices/${device.id}/ip/addresses/toggle`, {
        method: 'PUT',
        body: { address: a.address, interface: a.interface, disabled: !a.disabled },
      });
      onNotify?.(`IP ${a.address} ${a.disabled ? 'enabled' : 'disabled'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteAddress = async (a) => {
    if (!confirm(`Hapus IP ${a.address} dari ${a.interface}?`)) return;
    try {
      await api(`/devices/${device.id}/ip/addresses`, {
        method: 'DELETE',
        body: { address: a.address, interface: a.interface },
      });
      onNotify?.(`IP ${a.address} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const addRoute = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/ip/routes`, { method: 'POST', body: routeForm });
      onNotify?.(`Route ${routeForm.dstAddress} -> ${routeForm.gateway} ditambahkan`, 'success');
      setRouteForm({ dstAddress: '', gateway: '', distance: 1, comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEditIp = async (e) => {
    e.preventDefault();
    if (!editingIp) return;
    try {
      await api(`/devices/${device.id}/ip/addresses`, { method: 'PUT', body: editingIp });
      onNotify?.(`IP ${editingIp.address} diperbarui`, 'success');
      setEditingIp(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEditRoute = async (e) => {
    e.preventDefault();
    if (!editingRoute) return;
    try {
      await api(`/devices/${device.id}/ip/routes`, { method: 'PUT', body: editingRoute });
      onNotify?.(`Route ${editingRoute.dstAddress} diperbarui`, 'success');
      setEditingRoute(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteRoute = async (r) => {
    if (!confirm(`Hapus static route ${r['dst-address']} via ${r.gateway}?`)) return;
    try {
      await api(`/devices/${device.id}/ip/routes`, {
        method: 'DELETE',
        body: { dstAddress: r['dst-address'], gateway: r.gateway },
      });
      onNotify?.(`Route ${r['dst-address']} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const getRouteType = (r) => {
    const f = r._flags || '';
    if (f.includes('c')) return { label: 'Connected', cls: 'bg-cyan-500/15 text-cyan-400', kind: 'connected' };
    if (f.includes('o')) return { label: 'OSPF', cls: 'bg-amber-500/15 text-amber-400', kind: 'dynamic' };
    if (f.includes('b')) return { label: 'BGP', cls: 'bg-purple-500/15 text-purple-400', kind: 'dynamic' };
    if (f.includes('d')) return { label: 'DHCP', cls: 'bg-sky-500/15 text-sky-400', kind: 'dynamic' };
    if (f.includes('v')) return { label: 'VPN', cls: 'bg-indigo-500/15 text-indigo-400', kind: 'dynamic' };
    if (f.includes('r')) return { label: 'RIP', cls: 'bg-pink-500/15 text-pink-400', kind: 'dynamic' };
    if (r.dynamic) return { label: 'Dynamic', cls: 'bg-sky-500/15 text-sky-400', kind: 'dynamic' };
    return { label: 'Static', cls: 'bg-emerald-500/15 text-emerald-400', kind: 'static' };
  };

  const filteredRoutes = (data.routes || []).filter((r) => {
    if (routeFilter === 'all') return true;
    const t = getRouteType(r);
    if (routeFilter === 'dynamic') return r.dynamic || t.kind === 'connected' || t.kind === 'dynamic';
    if (routeFilter === 'static') return !r.dynamic && t.kind === 'static';
    if (routeFilter === 'connected') return t.kind === 'connected';
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">IP Addresses & Routing</h2>
          <p className="text-xs text-slate-400">Kelola IPv4 CIDR per interface dan tabel routing pada {device?.name}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
            <button onClick={() => setTab('addresses')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${tab === 'addresses' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              IP Addresses ({data.addresses.length})
            </button>
            <button onClick={() => setTab('routes')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${tab === 'routes' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              Routing Table ({data.routes.length})
            </button>
            <button onClick={() => setTab('config')} className={`px-3 py-1 text-xs font-medium rounded-md transition inline-flex items-center gap-1 ${tab === 'config' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}>
              <Layers className="w-3.5 h-3.5" /> Port / Bridge / VLAN
            </button>
          </div>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {tab === 'addresses' ? (
        <>
          <form onSubmit={addAddress} className="unifi-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-400 block mb-1">IP Address (CIDR)</label>
              <input className="unifi-input font-mono" required placeholder="192.168.50.1/24" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Interface</label>
              <select className="unifi-input" value={form.interface} onChange={(e) => setForm({ ...form, interface: e.target.value })}>
                {data.interfaces.map((i) => (
                  <option key={i.name} value={i.name}>{i.name} ({i.type})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Comment</label>
              <input className="unifi-input" placeholder="e.g. VLAN Staff" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
            </div>
            <button type="submit" className="unifi-btn-primary h-[38px]">
              <Plus className="w-4 h-4" /> Add IP Address
            </button>
          </form>

          <div className="unifi-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-xs text-slate-400">
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4">Network</th>
                    <th className="py-3 px-4">Interface</th>
                    <th className="py-3 px-4">Flags / Comment</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {data.addresses.map((a, idx) => (
                    <tr key={idx} className={a.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                      <td className="py-2.5 px-4 font-mono font-semibold text-xs">{a.address}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{a.network}</td>
                      <td className="py-2.5 px-4 text-xs">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#222733] font-medium">{a.interface}</span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-400">
                        {a.dynamic && <span className="mr-2 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 text-[10px]">DYNAMIC</span>}
                        {a.disabled && <span className="mr-2 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[10px]">DISABLED</span>}
                        {a.comment || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {!a.dynamic && (
                          <div className="inline-flex gap-1.5">
                            <button
                              onClick={() => setEditingIp({
                                originalAddress: a.address,
                                address: a.address,
                                interface: a.interface,
                                comment: a.comment || '',
                                disabled: !!a.disabled,
                              })}
                              className="unifi-btn-secondary py-1 px-2 text-xs"
                              title="Edit IP Address"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                            </button>
                            <button onClick={() => toggleAddress(a)} className="unifi-btn-secondary py-1 px-2 text-xs" title="Enable/Disable">
                              <Power className={`w-3.5 h-3.5 ${a.disabled ? 'text-emerald-400' : 'text-amber-400'}`} />
                            </button>
                            <button onClick={() => deleteAddress(a)} className="unifi-btn-danger py-1 px-2">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : tab === 'routes' ? (
        <>
          <form onSubmit={addRoute} className="unifi-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Dst. Address</label>
              <input className="unifi-input font-mono" required placeholder="0.0.0.0/0" value={routeForm.dstAddress} onChange={(e) => setRouteForm({ ...routeForm, dstAddress: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Gateway</label>
              <input className="unifi-input font-mono" required placeholder="192.168.100.1" value={routeForm.gateway} onChange={(e) => setRouteForm({ ...routeForm, gateway: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Distance</label>
              <input className="unifi-input font-mono" type="number" value={routeForm.distance} onChange={(e) => setRouteForm({ ...routeForm, distance: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Comment</label>
              <input className="unifi-input" value={routeForm.comment} onChange={(e) => setRouteForm({ ...routeForm, comment: e.target.value })} />
            </div>
            <button type="submit" className="unifi-btn-primary h-[38px]">
              <Route className="w-4 h-4" /> Add Route
            </button>
          </form>

          <div className="unifi-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-400">
                Showing {filteredRoutes.length} of {data.routes.length} routes
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#11151d] p-0.5 border border-slate-200 dark:border-[#242a35] text-[11px]">
                {[
                  { id: 'all', label: 'All Routes' },
                  { id: 'dynamic', label: 'Dynamic (Connected/OSPF/BGP/DHCP)' },
                  { id: 'static', label: 'Static' },
                  { id: 'connected', label: 'Connected' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRouteFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${routeFilter === f.id ? 'bg-[#006fff] text-white' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                    <th className="py-3 px-4">Type / Flags</th>
                    <th className="py-3 px-4">Dst. Address</th>
                    <th className="py-3 px-4">Gateway / Interface</th>
                    <th className="py-3 px-4">Distance</th>
                    <th className="py-3 px-4">Routing Table</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {filteredRoutes.map((r, idx) => {
                    const rt = getRouteType(r);
                    return (
                    <tr key={idx} className={r.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold mr-1.5 ${rt.cls}`}>{rt.label}</span>
                        <span className="font-mono text-[#006fff] text-[11px]">{r._flags || 'S'}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold">{r['dst-address']}</td>
                      <td className="py-2.5 px-4 font-mono">
                        {r.gateway || '-'}
                        {r['immediate-gw'] && r['immediate-gw'] !== r.gateway && (
                          <div className="text-[10px] text-slate-400">via {r['immediate-gw']}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono">{r.distance ?? '-'}</td>
                      <td className="py-2.5 px-4 text-slate-400">{r['routing-table'] || 'main'}</td>
                      <td className="py-2.5 px-4 text-right">
                        {!r.dynamic ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              onClick={() => setEditingRoute({
                                originalDst: r['dst-address'],
                                originalGateway: r.gateway || '',
                                dstAddress: r['dst-address'],
                                gateway: r.gateway || '',
                                distance: Number(r.distance || 1),
                                comment: r.comment || '',
                                disabled: !!r.disabled,
                              })}
                              className="unifi-btn-secondary py-1 px-2"
                              title="Edit Static Route"
                            >
                              <Pencil className="w-3 h-3 text-[#006fff]" />
                            </button>
                            <button onClick={() => deleteRoute(r)} className="unifi-btn-danger py-1 px-2" title="Hapus Static Route">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-500 font-mono">AUTO</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                  {filteredRoutes.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-slate-400">Tidak ada route untuk filter ini.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : tab === 'config' ? (
        <NetworkConfigView
          netCfg={netCfg}
          cfgSubTab={cfgSubTab}
          setCfgSubTab={setCfgSubTab}
          cfgFilter={cfgFilter}
          setCfgFilter={setCfgFilter}
        />
      ) : null}

      {editingIp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEditIp} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit IP Address</h3>
              <button type="button" onClick={() => setEditingIp(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">IP Address (CIDR)</label>
                <input className="unifi-input font-mono" required value={editingIp.address} onChange={(e) => setEditingIp({ ...editingIp, address: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Interface</label>
                <select className="unifi-input" value={editingIp.interface} onChange={(e) => setEditingIp({ ...editingIp, interface: e.target.value })}>
                  {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name} ({i.type})</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Comment</label>
                <input className="unifi-input" value={editingIp.comment} onChange={(e) => setEditingIp({ ...editingIp, comment: e.target.value })} />
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={editingIp.disabled} onChange={(e) => setEditingIp({ ...editingIp, disabled: e.target.checked })} className="rounded" />
                <span>Disable IP Address</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingIp(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}

      {editingRoute && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEditRoute} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit Static Route</h3>
              <button type="button" onClick={() => setEditingRoute(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Dst. Address</label>
                <input className="unifi-input font-mono" required value={editingRoute.dstAddress} onChange={(e) => setEditingRoute({ ...editingRoute, dstAddress: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Gateway</label>
                <input className="unifi-input font-mono" required value={editingRoute.gateway} onChange={(e) => setEditingRoute({ ...editingRoute, gateway: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Distance</label>
                <input className="unifi-input font-mono" type="number" value={editingRoute.distance} onChange={(e) => setEditingRoute({ ...editingRoute, distance: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Comment</label>
                <input className="unifi-input" value={editingRoute.comment} onChange={(e) => setEditingRoute({ ...editingRoute, comment: e.target.value })} />
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={editingRoute.disabled} onChange={(e) => setEditingRoute({ ...editingRoute, disabled: e.target.checked })} className="rounded" />
                <span>Disable Route</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingRoute(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function NetworkConfigView({ netCfg, cfgSubTab, setCfgSubTab, cfgFilter, setCfgFilter }) {
  const q = cfgFilter.trim().toLowerCase();
  const ethMap = Object.fromEntries((netCfg.ethernet || []).map((e) => [e.name, e]));
  const brPortMap = Object.fromEntries((netCfg.bridgePorts || []).map((bp) => [bp.interface, bp]));
  const addrByIface = (ifaceName) => (netCfg.addresses || []).filter((a) => a.interface === ifaceName);
  const dhcpByIface = (ifaceName) => (netCfg.dhcpServers || []).find((d) => d.interface === ifaceName);

  const filteredIfaces = (netCfg.interfaces || []).filter(
    (i) => !q || (i.name || '').toLowerCase().includes(q) || (i.type || '').toLowerCase().includes(q) || (i.comment || '').toLowerCase().includes(q)
  );
  const filteredVlans = (netCfg.vlans || []).filter(
    (v) => !q || (v.name || '').toLowerCase().includes(q) || String(v['vlan-id'] || '').includes(q) || (v.interface || '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
          <button
            onClick={() => setCfgSubTab('ports')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${cfgSubTab === 'ports' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}
          >
            Per Port / Interface ({netCfg.interfaces.length})
          </button>
          <button
            onClick={() => setCfgSubTab('bridges')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${cfgSubTab === 'bridges' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}
          >
            Per Bridge ({netCfg.bridges.length})
          </button>
          <button
            onClick={() => setCfgSubTab('vlans')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${cfgSubTab === 'vlans' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}
          >
            Per VLAN ({netCfg.vlans.length})
          </button>
        </div>
        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className="unifi-input pl-8 py-1.5 text-xs"
            placeholder="Filter port, bridge, VLAN ID..."
            value={cfgFilter}
            onChange={(e) => setCfgFilter(e.target.value)}
          />
        </div>
      </div>

      {cfgSubTab === 'ports' && (
        <div className="unifi-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-3 px-4">Interface / Port</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">MAC / MTU</th>
                  <th className="py-3 px-4">Bridge / PVID</th>
                  <th className="py-3 px-4">IP Addresses</th>
                  <th className="py-3 px-4 text-right">Traffic (RX / TX)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {filteredIfaces.map((i, idx) => {
                  const eth = ethMap[i.name];
                  const bp = brPortMap[i.name];
                  const addrs = addrByIface(i.name);
                  return (
                    <tr key={idx} className={i.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{i.name}</div>
                        {i.comment && <div className="text-[10px] text-slate-400">{i.comment}</div>}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-400">{i.type}</td>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          i.disabled ? 'bg-rose-500/15 text-rose-400' : i.running ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'
                        }`}>
                          {i.disabled ? 'DISABLED' : i.running ? 'UP' : 'DOWN'}
                        </span>
                        {eth?.speed && <div className="text-[10px] font-mono text-slate-400 mt-0.5">{eth.speed}</div>}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400">
                        <div>{i['mac-address'] || '-'}</div>
                        <div className="text-[10px]">MTU: {i['actual-mtu'] || i.mtu || '-'} / L2: {i.l2mtu || '-'}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        {bp ? (
                          <div>
                            <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-400 font-mono font-semibold">{bp.bridge}</span>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">PVID: {bp.pvid || 1}</div>
                          </div>
                        ) : <span className="text-slate-500">-</span>}
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        {addrs.length > 0 ? addrs.map((a, ai) => (
                          <div key={ai} className="text-emerald-400">{a.address}</div>
                        )) : <span className="text-slate-500">-</span>}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                        <div>↓ {formatBytes(i['rx-byte'])}</div>
                        <div>↑ {formatBytes(i['tx-byte'])}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cfgSubTab === 'bridges' && (
        <div className="space-y-4">
          {netCfg.bridges.length === 0 ? (
            <div className="unifi-card p-8 text-center text-xs text-slate-400">Tidak ada interface bridge pada router ini.</div>
          ) : netCfg.bridges.map((br, idx) => {
            const ports = (netCfg.bridgePorts || []).filter((p) => p.bridge === br.name);
            const vlans = (netCfg.bridgeVlans || []).filter((v) => v.bridge === br.name);
            const addrs = addrByIface(br.name);
            return (
              <div key={idx} className="unifi-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-[#242a35]">
                  <div>
                    <div className="flex items-center gap-2">
                      <Network className="w-4 h-4 text-violet-400" />
                      <span className="font-bold text-sm">{br.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        br['vlan-filtering'] === 'yes' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                      }`}>
                        VLAN Filtering: {br['vlan-filtering'] || 'no'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-1">
                      MAC: {br['mac-address'] || '-'} · MTU: {br['actual-mtu'] || br.mtu || '-'} · PVID: {br.pvid || 1} · Protocol: {br['protocol-mode'] || 'rstp'}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-emerald-400">
                    {addrs.map((a, ai) => <div key={ai}>{a.address}</div>)}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">Bridge Ports ({ports.length})</div>
                    <div className="overflow-x-auto border border-slate-200/70 dark:border-[#242a35] rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                            <th className="py-2 px-3">Interface</th>
                            <th className="py-2 px-3">PVID</th>
                            <th className="py-2 px-3">Frame Types</th>
                            <th className="py-2 px-3">HW</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                          {ports.map((p, pi) => (
                            <tr key={pi}>
                              <td className="py-1.5 px-3 font-mono font-semibold">{p.interface}</td>
                              <td className="py-1.5 px-3 font-mono text-cyan-400">{p.pvid || 1}</td>
                              <td className="py-1.5 px-3 text-slate-400">{p['frame-types'] || 'admit-all'}</td>
                              <td className="py-1.5 px-3 font-mono">{p.hw || '-'}</td>
                            </tr>
                          ))}
                          {ports.length === 0 && (
                            <tr><td colSpan={4} className="py-3 text-center text-slate-500">Belum ada member port</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">Bridge VLAN Table ({vlans.length})</div>
                    <div className="overflow-x-auto border border-slate-200/70 dark:border-[#242a35] rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                            <th className="py-2 px-3">VLAN IDs</th>
                            <th className="py-2 px-3">Tagged</th>
                            <th className="py-2 px-3">Untagged</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                          {vlans.map((v, vi) => (
                            <tr key={vi}>
                              <td className="py-1.5 px-3 font-mono font-bold text-amber-400">{v['vlan-ids']}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-300">{v.tagged || v['current-tagged'] || '-'}</td>
                              <td className="py-1.5 px-3 font-mono text-emerald-400">{v.untagged || v['current-untagged'] || '-'}</td>
                            </tr>
                          ))}
                          {vlans.length === 0 && (
                            <tr><td colSpan={3} className="py-3 text-center text-slate-500">Belum ada Bridge VLAN rule</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {cfgSubTab === 'vlans' && (
        <div className="unifi-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-3 px-4">VLAN Name</th>
                  <th className="py-3 px-4">VLAN ID</th>
                  <th className="py-3 px-4">Parent Interface</th>
                  <th className="py-3 px-4">MTU / Service Tag</th>
                  <th className="py-3 px-4">IP / Subnet</th>
                  <th className="py-3 px-4">DHCP Server</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {filteredVlans.map((v, idx) => {
                  const addrs = addrByIface(v.name);
                  const dhcp = dhcpByIface(v.name);
                  return (
                    <tr key={idx} className={v.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                      <td className="py-2.5 px-4 font-semibold">
                        <div className="flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
                          {v.name}
                        </div>
                        {v.comment && <div className="text-[10px] text-slate-400">{v.comment}</div>}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-amber-400">{v['vlan-id']}</td>
                      <td className="py-2.5 px-4 font-mono">{v.interface}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-400">
                        MTU {v.mtu || 1500} {v['use-service-tag'] === 'yes' ? '· QinQ' : ''}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-emerald-400">
                        {addrs.length > 0 ? addrs.map((a, ai) => <div key={ai}>{a.address}</div>) : <span className="text-slate-500">-</span>}
                      </td>
                      <td className="py-2.5 px-4">
                        {dhcp ? (
                          <div>
                            <span className="font-semibold text-sky-400">{dhcp.name}</span>
                            <div className="text-[10px] font-mono text-slate-400">Pool: {dhcp['address-pool'] || '-'} · {dhcp['lease-time'] || ''}</div>
                          </div>
                        ) : <span className="text-slate-500">-</span>}
                      </td>
                    </tr>
                  );
                })}
                {filteredVlans.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-400">Tidak ada VLAN interface yang cocok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
