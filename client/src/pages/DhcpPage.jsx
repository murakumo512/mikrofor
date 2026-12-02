import React, { useEffect, useState } from 'react';
import { RefreshCw, Wand2, Trash2, Pin, Search, X, Pencil, Save } from 'lucide-react';
import { api } from '../api';

export default function DhcpPage({ device, onNotify }) {
  const [data, setData] = useState({ servers: [], networks: [], pools: [], leases: [], interfaces: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showWizard, setShowWizard] = useState(false);
  const [editModal, setEditModal] = useState(null);
  const [wiz, setWiz] = useState({
    name: 'dhcp-lan',
    interface: '',
    network: '192.168.50.0/24',
    gateway: '192.168.50.1',
    poolRange: '192.168.50.10-192.168.50.250',
    dnsServer: '8.8.8.8,1.1.1.1',
    leaseTime: '1d',
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/dhcp`);
      setData(res);
      if (!wiz.interface && res.interfaces?.length) {
        setWiz((w) => ({ ...w, interface: res.interfaces[0].name }));
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const runWizard = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/dhcp/wizard`, { method: 'POST', body: wiz });
      onNotify?.(`DHCP Server "${wiz.name}" berhasil dibuat (Pool + Network + Server)`, 'success');
      setShowWizard(false);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteServer = async (name) => {
    if (!confirm(`Hapus DHCP Server ${name}?`)) return;
    try {
      await api(`/devices/${device.id}/dhcp/server`, { method: 'DELETE', body: { name } });
      onNotify?.(`DHCP Server ${name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteNetwork = async (address) => {
    if (!confirm(`Hapus DHCP Network ${address}?`)) return;
    try {
      await api(`/devices/${device.id}/dhcp/network`, { method: 'DELETE', body: { address } });
      onNotify?.(`DHCP Network ${address} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deletePool = async (name) => {
    if (!confirm(`Hapus IP Pool ${name}?`)) return;
    try {
      await api(`/devices/${device.id}/dhcp/pool`, { method: 'DELETE', body: { name } });
      onNotify?.(`IP Pool ${name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      if (editModal.kind === 'server') {
        await api(`/devices/${device.id}/dhcp/server`, { method: 'PUT', body: editModal });
        onNotify?.(`DHCP Server "${editModal.name}" diperbarui`, 'success');
      } else if (editModal.kind === 'network') {
        await api(`/devices/${device.id}/dhcp/network`, { method: 'PUT', body: editModal });
        onNotify?.(`DHCP Network "${editModal.address}" diperbarui`, 'success');
      } else if (editModal.kind === 'pool') {
        await api(`/devices/${device.id}/dhcp/pool`, { method: 'PUT', body: editModal });
        onNotify?.(`IP Pool "${editModal.name}" diperbarui`, 'success');
      }
      setEditModal(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const makeStatic = async (lease) => {
    try {
      await api(`/devices/${device.id}/dhcp/lease/make-static`, {
        method: 'POST',
        body: { macAddress: lease['mac-address'], address: lease.address },
      });
      onNotify?.(`Lease ${lease.address} diubah menjadi Static`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteLease = async (lease) => {
    try {
      await api(`/devices/${device.id}/dhcp/lease`, {
        method: 'DELETE',
        body: { macAddress: lease['mac-address'], address: lease.address },
      });
      onNotify?.(`Lease ${lease.address} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const filteredLeases = data.leases.filter((l) => {
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      (l.address || '').toLowerCase().includes(q) ||
      (l['mac-address'] || '').toLowerCase().includes(q) ||
      (l['host-name'] || '').toLowerCase().includes(q) ||
      (l.server || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">DHCP Server & Active Leases</h2>
          <p className="text-xs text-slate-400">Kelola DHCP server, address pool, network gateway, dan reservasi IP static</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowWizard(true)} className="unifi-btn-primary text-xs">
            <Wand2 className="w-4 h-4" /> DHCP Setup Wizard
          </button>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* DHCP Servers + Pools */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
            DHCP Servers ({data.servers.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">Interface</th>
                  <th className="py-2.5 px-4">Pool</th>
                  <th className="py-2.5 px-4">Lease Time</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.servers.map((s, i) => (
                  <tr key={i} className={s.disabled ? 'opacity-50' : ''}>
                    <td className="py-2.5 px-4 font-semibold">
                      {s.name}
                      {s.disabled && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[10px]">DISABLED</span>}
                    </td>
                    <td className="py-2.5 px-4">{s.interface}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400">{s['address-pool']}</td>
                    <td className="py-2.5 px-4 font-mono">{s['lease-time'] || '10m'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => setEditModal({
                            kind: 'server',
                            originalName: s.name,
                            name: s.name,
                            interface: s.interface,
                            addressPool: s['address-pool'],
                            leaseTime: s['lease-time'] || '10m',
                            disabled: !!s.disabled,
                          })}
                          className="unifi-btn-secondary py-1 px-2"
                          title="Edit DHCP Server"
                          aria-label={`Edit DHCP Server ${s.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                        </button>
                        <button onClick={() => deleteServer(s.name)} className="unifi-btn-danger py-1 px-2" aria-label={`Delete DHCP Server ${s.name}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {data.servers.length === 0 && (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada DHCP Server</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
            DHCP Networks & IP Pools ({data.pools.length})
          </div>
          <div className="p-4 space-y-2 max-h-60 overflow-y-auto">
            {data.networks.map((n, i) => (
              <div key={i} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35] flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-[#006fff]">{n.address}</span>
                  <span className="text-slate-400 ml-2">GW: {n.gateway || '-'}</span>
                  <div className="font-mono text-[11px] text-slate-400 truncate">DNS: {n['dns-server'] || 'auto'}{n.domain ? ` · ${n.domain}` : ''}</div>
                </div>
                <div className="inline-flex gap-1 shrink-0">
                  <button
                    onClick={() => setEditModal({
                      kind: 'network',
                      originalAddress: n.address,
                      address: n.address,
                      gateway: n.gateway || '',
                      dnsServer: n['dns-server'] || '',
                      domain: n.domain || '',
                      comment: n.comment || '',
                    })}
                    className="unifi-btn-secondary py-1 px-2"
                    title="Edit DHCP Network"
                  >
                    <Pencil className="w-3 h-3 text-[#006fff]" />
                  </button>
                  <button onClick={() => deleteNetwork(n.address)} className="unifi-btn-danger py-1 px-2" title="Hapus DHCP Network">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
            {data.pools.map((p, i) => (
              <div key={`p-${i}`} className="p-2 rounded-lg bg-slate-50/50 dark:bg-[#121620] border border-slate-200/40 dark:border-[#242a35]/60 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium">{p.name}</span>
                  <span className="font-mono text-slate-400 ml-2">{p.ranges}</span>
                </div>
                <div className="inline-flex gap-1 shrink-0">
                  <button
                    onClick={() => setEditModal({
                      kind: 'pool',
                      originalName: p.name,
                      name: p.name,
                      ranges: p.ranges || '',
                    })}
                    className="unifi-btn-secondary py-1 px-2"
                    title="Edit IP Pool"
                  >
                    <Pencil className="w-3 h-3 text-[#006fff]" />
                  </button>
                  <button onClick={() => deletePool(p.name)} className="unifi-btn-danger py-1 px-2" title="Hapus IP Pool">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Leases Table */}
      <div className="unifi-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold text-sm">DHCP Leases ({filteredLeases.length})</span>
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className="unifi-input pl-8 py-1.5 text-xs"
              placeholder="Cari IP, MAC, hostname..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-2.5 px-4">IP Address</th>
                <th className="py-2.5 px-4">MAC Address</th>
                <th className="py-2.5 px-4">Hostname</th>
                <th className="py-2.5 px-4">Server</th>
                <th className="py-2.5 px-4">Status / Type</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {filteredLeases.map((l, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                  <td className="py-2.5 px-4 font-mono font-semibold">{l['active-address'] || l.address}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400">{l['mac-address']}</td>
                  <td className="py-2.5 px-4 font-medium">{l['host-name'] || l.comment || '-'}</td>
                  <td className="py-2.5 px-4 text-slate-400">{l.server}</td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium mr-1.5 ${
                      l.status === 'bound' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                    }`}>{l.status || 'waiting'}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] ${l.dynamic ? 'bg-slate-700/50 text-slate-300' : 'bg-[#006fff]/15 text-[#006fff]'}`}>
                      {l.dynamic ? 'Dynamic' : 'Static'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      {l.dynamic && (
                        <button onClick={() => makeStatic(l)} className="unifi-btn-secondary py-1 px-2 text-[11px]" title="Make Static">
                          <Pin className="w-3 h-3 text-[#006fff]" /> Static
                        </button>
                      )}
                      <button onClick={() => deleteLease(l)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* DHCP Setup Wizard Modal */}
      {showWizard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={runWizard} className="unifi-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Enterprise DHCP Setup Wizard</h3>
                <p className="text-xs text-slate-400">Otomatis membuat IP Pool + DHCP Network + DHCP Server sekaligus</p>
              </div>
              <button type="button" onClick={() => setShowWizard(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Server Name</label>
                <input className="unifi-input" required value={wiz.name} onChange={(e) => setWiz({ ...wiz, name: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Interface</label>
                <select className="unifi-input" value={wiz.interface} onChange={(e) => setWiz({ ...wiz, interface: e.target.value })}>
                  {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Network (CIDR)</label>
                <input className="unifi-input font-mono" required value={wiz.network} onChange={(e) => setWiz({ ...wiz, network: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Gateway IP</label>
                <input className="unifi-input font-mono" required value={wiz.gateway} onChange={(e) => setWiz({ ...wiz, gateway: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-slate-400 block mb-1">IP Pool Range</label>
                <input className="unifi-input font-mono" required value={wiz.poolRange} onChange={(e) => setWiz({ ...wiz, poolRange: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">DNS Servers</label>
                <input className="unifi-input font-mono" value={wiz.dnsServer} onChange={(e) => setWiz({ ...wiz, dnsServer: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Lease Time</label>
                <input className="unifi-input font-mono" value={wiz.leaseTime} onChange={(e) => setWiz({ ...wiz, leaseTime: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowWizard(false)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary">Create DHCP Server</button>
            </div>
          </form>
        </div>
      )}

      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">
                Edit {editModal.kind === 'server' ? 'DHCP Server' : editModal.kind === 'network' ? 'DHCP Network' : 'IP Pool'}
              </h3>
              <button type="button" onClick={() => setEditModal(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>

            {editModal.kind === 'server' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Server Name</label>
                  <input className="unifi-input" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Interface</label>
                  <select className="unifi-input" value={editModal.interface} onChange={(e) => setEditModal({ ...editModal, interface: e.target.value })}>
                    {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Address Pool</label>
                  <select className="unifi-input font-mono" value={editModal.addressPool} onChange={(e) => setEditModal({ ...editModal, addressPool: e.target.value })}>
                    {data.pools.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.ranges})</option>)}
                    <option value="static-only">static-only</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Lease Time</label>
                  <input className="unifi-input font-mono" value={editModal.leaseTime} onChange={(e) => setEditModal({ ...editModal, leaseTime: e.target.value })} />
                </div>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editModal.disabled} onChange={(e) => setEditModal({ ...editModal, disabled: e.target.checked })} className="rounded" />
                  <span>Disable DHCP Server</span>
                </label>
              </div>
            )}

            {editModal.kind === 'network' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Network (CIDR)</label>
                  <input className="unifi-input font-mono" required value={editModal.address} onChange={(e) => setEditModal({ ...editModal, address: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Gateway</label>
                  <input className="unifi-input font-mono" value={editModal.gateway} onChange={(e) => setEditModal({ ...editModal, gateway: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">DNS Servers (pisahkan koma)</label>
                  <input className="unifi-input font-mono" placeholder="1.1.1.1,8.8.8.8" value={editModal.dnsServer} onChange={(e) => setEditModal({ ...editModal, dnsServer: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Domain</label>
                  <input className="unifi-input" value={editModal.domain} onChange={(e) => setEditModal({ ...editModal, domain: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Comment</label>
                  <input className="unifi-input" value={editModal.comment} onChange={(e) => setEditModal({ ...editModal, comment: e.target.value })} />
                </div>
              </div>
            )}

            {editModal.kind === 'pool' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Pool Name</label>
                  <input className="unifi-input" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">IP Ranges</label>
                  <input className="unifi-input font-mono" required placeholder="192.168.10.10-192.168.10.250" value={editModal.ranges} onChange={(e) => setEditModal({ ...editModal, ranges: e.target.value })} />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
