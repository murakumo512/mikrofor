import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, Trash2, Plus, Eraser, ShieldCheck, Power, Pencil, X } from 'lucide-react';
import { api } from '../api';

export default function DnsPage({ device, onNotify }) {
  const [data, setData] = useState({ settings: {}, staticRecords: [], cacheCount: 0, guards: [] });
  const [subnets, setSubnets] = useState([]);
  const [srcMode, setSrcMode] = useState('dropdown');
  const [editRec, setEditRec] = useState(null);
  const [loading, setLoading] = useState(true);
  const [settingsForm, setSettingsForm] = useState({
    servers: '',
    allowRemoteRequests: true,
    cacheSize: '2048KiB',
    useDohServer: '',
  });
  const [recForm, setRecForm] = useState({ name: '', type: 'A', address: '', cname: '', ttl: '1d', comment: '' });
  const [guardForm, setGuardForm] = useState({
    srcAddress: '',
    allowedDns: '',
    strictInternet: true,
    blockDoh: true,
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const [dnsRes, ipRes] = await Promise.allSettled([
        api(`/devices/${device.id}/dns`),
        api(`/devices/${device.id}/ip/addresses`),
      ]);
      if (dnsRes.status === 'fulfilled') {
        const res = dnsRes.value;
        setData(res);
        setSettingsForm({
          servers: res.settings?.servers || '',
          allowRemoteRequests: res.settings?.['allow-remote-requests'] === 'yes',
          cacheSize: res.settings?.['cache-size'] || '2048KiB',
          useDohServer: res.settings?.['use-doh-server'] || '',
        });
      } else {
        throw dnsRes.reason;
      }
      if (ipRes.status === 'fulfilled') {
        const seen = new Set();
        const opts = [];
        for (const a of ipRes.value?.addresses || []) {
          if (a.disabled) continue;
          const prefix = (a.address || '').split('/')[1];
          const cidr = a.network && prefix ? `${a.network}/${prefix}` : a.address;
          if (!cidr || seen.has(cidr)) continue;
          seen.add(cidr);
          opts.push({
            cidr,
            iface: a.interface || 'unknown',
            comment: a.comment || '',
          });
        }
        setSubnets(opts);
        if (opts.length === 0) setSrcMode('manual');
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/dns/settings`, { method: 'PUT', body: settingsForm });
      onNotify?.('Konfigurasi DNS Resolver berhasil disimpan', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const flushCache = async () => {
    try {
      await api(`/devices/${device.id}/dns/flush`, { method: 'POST' });
      onNotify?.('DNS Cache berhasil di-flush', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const addGuard = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/dns/guard`, { method: 'POST', body: guardForm });
      onNotify?.(`Strict DNS Guard aktif: ${guardForm.srcAddress} wajib pakai DNS ${guardForm.allowedDns}`, 'success');
      setGuardForm({ srcAddress: '', allowedDns: '', strictInternet: true, blockDoh: true });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleGuard = async (g) => {
    try {
      await api(`/devices/${device.id}/dns/guard/toggle`, {
        method: 'PUT',
        body: { id: g.id, disabled: g.enabled },
      });
      onNotify?.(`DNS Guard ${g.srcAddress} ${g.enabled ? 'dinonaktifkan (Piloting/Testing)' : 'diaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteGuard = async (g) => {
    if (!confirm(`Hapus Strict DNS Guard untuk ${g.srcAddress}?`)) return;
    try {
      await api(`/devices/${device.id}/dns/guard`, { method: 'DELETE', body: { id: g.id } });
      onNotify?.(`DNS Guard ${g.srcAddress} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const addRecord = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/dns/static`, { method: 'POST', body: recForm });
      onNotify?.(`DNS record ${recForm.name} ditambahkan`, 'success');
      setRecForm({ name: '', type: 'A', address: '', cname: '', ttl: '1d', comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleStaticAll = async (disabled) => {
    try {
      await api(`/devices/${device.id}/dns/static/toggle`, { method: 'PUT', body: { all: true, disabled } });
      onNotify?.(`Semua Static DNS ${disabled ? 'dinonaktifkan (Piloting Mode)' : 'diaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleStaticOne = async (r) => {
    try {
      await api(`/devices/${device.id}/dns/static/toggle`, { method: 'PUT', body: { name: r.name, disabled: !r.disabled } });
      onNotify?.(`Static DNS ${r.name} ${r.disabled ? 'enabled' : 'disabled'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEditRec = async (e) => {
    e.preventDefault();
    if (!editRec) return;
    try {
      await api(`/devices/${device.id}/dns/static`, { method: 'PUT', body: editRec });
      onNotify?.(`DNS record ${editRec.name} diperbarui`, 'success');
      setEditRec(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteRecord = async (r) => {
    try {
      await api(`/devices/${device.id}/dns/static`, {
        method: 'DELETE',
        body: { name: r.name, address: r.address },
      });
      onNotify?.(`DNS record ${r.name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">DNS Resolver, Strict DNS Guard & Static Records</h2>
          <p className="text-xs text-slate-400">Upstream DNS, Enforce DNS per IP/Subnet (wajib pakai DNS x.x.x.x), & Piloting Static DNS</p>
        </div>
        <div className="flex gap-2">
          <button onClick={flushCache} className="unifi-btn-secondary text-xs">
            <Eraser className="w-3.5 h-3.5 text-amber-400" /> Flush Cache ({data.cacheCount})
          </button>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Resolver Settings */}
      <form onSubmit={saveSettings} className="unifi-card p-5 space-y-4">
        <div className="font-semibold text-sm">Default Router DNS Resolver Settings</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="text-xs text-slate-400 block mb-1">Upstream DNS Servers</label>
            <input className="unifi-input font-mono" placeholder="1.1.1.1,8.8.8.8" value={settingsForm.servers} onChange={(e) => setSettingsForm({ ...settingsForm, servers: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">DoH Server URL (Optional)</label>
            <input className="unifi-input font-mono" placeholder="https://cloudflare-dns.com/dns-query" value={settingsForm.useDohServer} onChange={(e) => setSettingsForm({ ...settingsForm, useDohServer: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Cache Size</label>
            <input className="unifi-input font-mono" value={settingsForm.cacheSize} onChange={(e) => setSettingsForm({ ...settingsForm, cacheSize: e.target.value })} />
          </div>
          <div className="flex items-end justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={settingsForm.allowRemoteRequests}
                onChange={(e) => setSettingsForm({ ...settingsForm, allowRemoteRequests: e.target.checked })}
                className="rounded border-slate-600 text-[#006fff]"
              />
              Allow Remote Requests
            </label>
            <button type="submit" className="unifi-btn-primary">
              <Save className="w-4 h-4" /> Save
            </button>
          </div>
        </div>
      </form>

      {/* STRICT PER-SUBNET / PER-IP DNS GUARD */}
      <div className="unifi-card p-5 space-y-4 border-emerald-500/30">
        <div>
          <div className="font-semibold text-sm flex items-center gap-2 text-emerald-400">
            <ShieldCheck className="w-4 h-4" /> Strict DNS Guard (Per IP / Subnet Enforcement)
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Paksa IP/Subnet tertentu hanya boleh memakai DNS <code>x.x.x.x</code>. Jika diganti ke DNS lain (atau pakai DoH), akses internet otomatis diblokir — subnet lain tetap pakai DNS default router. Bisa di-<strong>Pause/Disable</strong> kapan saja untuk piloting/testing.
          </p>
        </div>

        <form onSubmit={addGuard} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-slate-400">Source IP / Subnet</label>
              <button
                type="button"
                onClick={() => setSrcMode((m) => (m === 'dropdown' ? 'manual' : 'dropdown'))}
                className="text-[10px] font-semibold text-[#006fff] hover:underline"
              >
                {srcMode === 'dropdown' ? 'Input Manual' : 'Pilih VLAN/Subnet'}
              </button>
            </div>
            {srcMode === 'dropdown' && subnets.length > 0 ? (
              <select
                className="unifi-input font-mono text-xs"
                required
                value={guardForm.srcAddress}
                onChange={(e) => {
                  if (e.target.value === '__manual__') {
                    setSrcMode('manual');
                    setGuardForm({ ...guardForm, srcAddress: '' });
                  } else {
                    setGuardForm({ ...guardForm, srcAddress: e.target.value });
                  }
                }}
              >
                <option value="">-- Pilih VLAN / Subnet --</option>
                {subnets.map((s) => (
                  <option key={s.cidr} value={s.cidr}>
                    {s.iface} — {s.cidr}{s.comment ? ` (${s.comment})` : ''}
                  </option>
                ))}
                <option value="__manual__">+ Input Manual IP / CIDR...</option>
              </select>
            ) : (
              <input
                className="unifi-input font-mono"
                required
                placeholder="192.168.10.0/24 atau 192.168.10.50"
                value={guardForm.srcAddress}
                onChange={(e) => setGuardForm({ ...guardForm, srcAddress: e.target.value })}
              />
            )}
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Allowed DNS IP (x.x.x.x)</label>
            <input className="unifi-input font-mono" required placeholder="192.168.100.5" value={guardForm.allowedDns} onChange={(e) => setGuardForm({ ...guardForm, allowedDns: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5 pb-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={guardForm.strictInternet} onChange={(e) => setGuardForm({ ...guardForm, strictInternet: e.target.checked })} className="rounded" />
              <span>Blokir Internet jika bypass DNS</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={guardForm.blockDoh} onChange={(e) => setGuardForm({ ...guardForm, blockDoh: e.target.checked })} className="rounded" />
              <span>Blokir DoH (1.1.1.1 / 8.8.8.8)</span>
            </label>
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 h-[38px]">
              <Plus className="w-4 h-4" /> Enforce DNS Policy
            </button>
          </div>
        </form>

        {(data.guards || []).length > 0 && (
          <div className="overflow-x-auto border border-slate-200 dark:border-[#242a35] rounded-xl">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">Source IP / Subnet</th>
                  <th className="py-2.5 px-4">Allowed DNS Only</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Piloting / Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.guards.map((g) => {
                  const matched = subnets.find((s) => s.cidr === g.srcAddress);
                  return (
                  <tr key={g.id} className={!g.enabled ? 'opacity-50' : ''}>
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-amber-300">{g.srcAddress}</div>
                      {matched && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-500/15 text-sky-400">
                          {matched.iface}{matched.comment ? ` · ${matched.comment}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-emerald-400">{g.allowedDns}</td>
                    <td className="py-2.5 px-4 text-slate-400">
                      {g.strictInternet ? 'Strict Internet Gate' : 'DNS Port Only'} {g.blockDoh ? '+ DoH Block' : ''}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${g.enabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                        {g.enabled ? 'ACTIVE' : 'DISABLED (PILOT)'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button onClick={() => toggleGuard(g)} className="unifi-btn-secondary py-1 px-2 text-[11px]" title="Enable/Disable for Piloting">
                          <Power className={`w-3 h-3 ${g.enabled ? 'text-amber-400' : 'text-emerald-400'}`} />
                          {g.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button onClick={() => deleteGuard(g)} className="unifi-btn-danger py-1 px-2">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Static DNS */}
      <form onSubmit={addRecord} className="unifi-card p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="text-xs text-slate-400 block mb-1">Domain Name</label>
          <input className="unifi-input font-mono" required placeholder="router.ukdw.local" value={recForm.name} onChange={(e) => setRecForm({ ...recForm, name: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Type</label>
          <select className="unifi-input" value={recForm.type} onChange={(e) => setRecForm({ ...recForm, type: e.target.value })}>
            <option value="A">A (IPv4)</option>
            <option value="CNAME">CNAME</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">{recForm.type === 'CNAME' ? 'Target CNAME' : 'IP Address'}</label>
          <input
            className="unifi-input font-mono"
            required
            placeholder={recForm.type === 'CNAME' ? 'host.local' : '192.168.100.1'}
            value={recForm.type === 'CNAME' ? recForm.cname : recForm.address}
            onChange={(e) => recForm.type === 'CNAME' ? setRecForm({ ...recForm, cname: e.target.value }) : setRecForm({ ...recForm, address: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">TTL</label>
          <input className="unifi-input font-mono" value={recForm.ttl} onChange={(e) => setRecForm({ ...recForm, ttl: e.target.value })} />
        </div>
        <button type="submit" className="unifi-btn-primary h-[38px]">
          <Plus className="w-4 h-4" /> Add Record
        </button>
      </form>

      {/* Static Records Table with Piloting Toggle */}
      <div className="unifi-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-sm">Static DNS Records ({data.staticRecords.length})</span>
          <div className="flex gap-2">
            <button onClick={() => toggleStaticAll(true)} className="unifi-btn-secondary py-1 px-2.5 text-xs">
              Disable All Static (Piloting)
            </button>
            <button onClick={() => toggleStaticAll(false)} className="unifi-btn-secondary py-1 px-2.5 text-xs">
              Enable All Static
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-3 px-4">Domain / Name</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Target / IP</th>
                <th className="py-3 px-4">TTL</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {data.staticRecords.map((r, i) => (
                <tr key={i} className={`${r.disabled ? 'opacity-45' : ''} hover:bg-slate-50 dark:hover:bg-[#1b202b]`}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{r.name || r.regexp}</td>
                  <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded bg-[#006fff]/15 text-[#006fff] font-mono">{r.type || 'A'}</span></td>
                  <td className="py-2.5 px-4 font-mono">{r.address || r.cname || '-'}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400">{r.ttl || '1d'}</td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        onClick={() => setEditRec({
                          originalName: r.name,
                          name: r.name || '',
                          address: r.address || '',
                          cname: r.cname || '',
                          ttl: r.ttl || '1d',
                          comment: r.comment || '',
                          disabled: !!r.disabled,
                        })}
                        className="unifi-btn-secondary py-1 px-2"
                        title="Edit DNS Record"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                      </button>
                      <button onClick={() => toggleStaticOne(r)} className="unifi-btn-secondary py-1 px-2" title="Enable/Disable">
                        <Power className={`w-3.5 h-3.5 ${r.disabled ? 'text-emerald-400' : 'text-amber-400'}`} />
                      </button>
                      <button onClick={() => deleteRecord(r)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {data.staticRecords.length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada static DNS record</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editRec && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEditRec} className="unifi-card w-full max-w-md p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit Static DNS Record</h3>
              <button type="button" onClick={() => setEditRec(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Domain Name</label>
              <input className="unifi-input font-mono" required value={editRec.name} onChange={(e) => setEditRec({ ...editRec, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">IP Address (A)</label>
                <input className="unifi-input font-mono" value={editRec.address} onChange={(e) => setEditRec({ ...editRec, address: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">TTL</label>
                <input className="unifi-input font-mono" value={editRec.ttl} onChange={(e) => setEditRec({ ...editRec, ttl: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Comment</label>
              <input className="unifi-input" value={editRec.comment} onChange={(e) => setEditRec({ ...editRec, comment: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditRec(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
