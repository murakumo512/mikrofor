import React, { useEffect, useState } from 'react';
import {
  ShieldAlert, ShieldCheck, ShieldBan, RefreshCw, Trash2, Plus, Lock, Eye, Zap
} from 'lucide-react';
import { api, formatBytes } from '../api';

export default function IdsIpsPage({ device, onNotify }) {
  const [data, setData] = useState({ signatures: [], activeSigs: {}, blacklist: [], whitelist: [], interfaces: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [opts, setOpts] = useState({
    mode: 'ips',
    banDuration: '1d',
    wanInterface: 'any',
    sshPort: device?.port || 22,
  });
  const [banForm, setBanForm] = useState({ address: '', timeout: '1d', comment: 'Manual Ban' });
  const [wlForm, setWlForm] = useState({ address: '', comment: 'Trusted Admin' });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/ids`);
      setData(res);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOpts((o) => ({ ...o, sshPort: device?.port || 22 }));
    load();
  }, [device?.id]);

  const enableSig = async (sigId) => {
    setBusyId(sigId);
    try {
      await api(`/devices/${device.id}/ids/signature`, {
        method: 'POST',
        body: { sigId, ...opts },
      });
      onNotify?.(`Signature ${sigId} diaktifkan dalam mode ${opts.mode.toUpperCase()}`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const disableSig = async (sigId) => {
    setBusyId(sigId);
    try {
      await api(`/devices/${device.id}/ids/signature`, {
        method: 'DELETE',
        body: { sigId },
      });
      onNotify?.(`Signature ${sigId} dinonaktifkan`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleBan = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/ids/ban`, { method: 'POST', body: banForm });
      onNotify?.(`IP ${banForm.address} masuk IPS Blacklist`, 'success');
      setBanForm({ address: '', timeout: '1d', comment: 'Manual Ban' });
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const handleUnban = async (address) => {
    try {
      await api(`/devices/${device.id}/ids/ban`, { method: 'DELETE', body: { address } });
      onNotify?.(`IP ${address} di-unban`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const handleWhitelist = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/ids/whitelist`, { method: 'POST', body: wlForm });
      onNotify?.(`${wlForm.address} ditambahkan ke IPS Whitelist`, 'success');
      setWlForm({ address: '', comment: 'Trusted Admin' });
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const activeCount = Object.keys(data.activeSigs || {}).length;
  const totalThreatPkts = Object.values(data.activeSigs || {}).reduce((a, s) => a + (s.packets || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-500" /> Intrusion Detection & Prevention (IDS / IPS)
          </h2>
          <p className="text-xs text-slate-400">
            Deteksi & blokir otomatis Port Scan, Bruteforce SSH/Winbox, SYN/ICMP Flood, dan Exploit Probe pada {device?.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              if (!confirm('Hapus semua rule IPS & bersihkan seluruh ips-blacklist pada router ini?')) return;
              try {
                await api(`/devices/${device.id}/ids/reset`, { method: 'POST' });
                onNotify?.('Semua rule IPS & blacklist berhasil di-reset!', 'success');
                load();
              } catch (e) {
                onNotify?.(e.message, 'error');
              }
            }}
            className="unifi-btn-danger text-xs py-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Emergency Reset IPS
          </button>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Active Signatures</div>
          <div className="text-2xl font-bold mt-1 text-emerald-400">{activeCount} / {data.signatures.length}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Quarantined Attackers</div>
          <div className="text-2xl font-bold mt-1 text-rose-400">{data.blacklist.length}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Threat Hits Detected</div>
          <div className="text-2xl font-bold mt-1 text-amber-400 font-mono">{totalThreatPkts.toLocaleString()}</div>
        </div>
        <div className="unifi-card p-4">
          <div className="text-xs text-slate-400">Whitelisted Subnets</div>
          <div className="text-2xl font-bold mt-1 text-[#006fff]">{data.whitelist.length}</div>
        </div>
      </div>

      {/* Enforcement Settings Bar */}
      <div className="unifi-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">Sensor Mode</label>
          <select className="unifi-input py-1.5 text-xs font-semibold" value={opts.mode} onChange={(e) => setOpts({ ...opts, mode: e.target.value })}>
            <option value="ips">IPS — Detect & Auto-Block / Blacklist</option>
            <option value="ids">IDS — Detect & Log Only (Monitor)</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">Auto-Ban Duration</label>
          <select className="unifi-input py-1.5 text-xs font-mono" value={opts.banDuration} onChange={(e) => setOpts({ ...opts, banDuration: e.target.value })}>
            <option value="1h">1 Hour (1h)</option>
            <option value="6h">6 Hours (6h)</option>
            <option value="1d">1 Day (1d)</option>
            <option value="7d">7 Days (7d)</option>
            <option value="30d">30 Days (30d)</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">Target WAN / Interface</label>
          <select className="unifi-input py-1.5 text-xs" value={opts.wanInterface} onChange={(e) => setOpts({ ...opts, wanInterface: e.target.value })}>
            <option value="any">All Interfaces</option>
            {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">Protected SSH Port</label>
          <input className="unifi-input py-1.5 text-xs font-mono" type="number" value={opts.sshPort} onChange={(e) => setOpts({ ...opts, sshPort: e.target.value })} />
        </div>
      </div>

      {/* Signatures Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {data.signatures.map((sig) => {
          const active = data.activeSigs?.[sig.id];
          const busy = busyId === sig.id;
          return (
            <div key={sig.id} className={`unifi-card p-4 flex flex-col justify-between gap-3 ${active ? 'border-emerald-500/50 bg-emerald-500/[0.03]' : ''}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{sig.name}</div>
                    <div className="text-[11px] text-slate-400">{sig.category}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    sig.severity === 'Critical' ? 'bg-rose-500/15 text-rose-400' : sig.severity === 'High' ? 'bg-amber-500/15 text-amber-400' : 'bg-cyan-500/15 text-cyan-400'
                  }`}>
                    {sig.severity}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{sig.description}</p>
                {active && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-[#242a35] flex items-center justify-between text-[11px] font-mono">
                    <span className={active.mode === 'ips' ? 'text-emerald-400 font-bold' : 'text-cyan-400 font-bold'}>
                      ACTIVE ({active.mode.toUpperCase()})
                    </span>
                    <span className="text-slate-400">{active.packets} pkts / {formatBytes(active.bytes)}</span>
                  </div>
                )}
              </div>

              {!active ? (
                <button
                  onClick={() => enableSig(sig.id)}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 transition"
                >
                  {opts.mode === 'ips' ? <Zap className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {busy ? 'Activating...' : `Enable (${opts.mode.toUpperCase()})`}
                </button>
              ) : (
                <button
                  onClick={() => disableSig(sig.id)}
                  disabled={busy}
                  className="w-full unifi-btn-danger py-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {busy ? 'Disabling...' : 'Disable Signature'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Blacklist & Whitelist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Quarantined Attackers */}
        <div className="lg:col-span-8 unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-sm flex items-center gap-2 text-rose-400">
              <ShieldBan className="w-4 h-4" /> IPS Quarantined Attackers (ips-blacklist)
            </span>
            <form onSubmit={handleBan} className="flex items-center gap-1.5">
              <input className="unifi-input py-1 text-xs font-mono w-40" required placeholder="IP to ban..." value={banForm.address} onChange={(e) => setBanForm({ ...banForm, address: e.target.value })} />
              <select className="unifi-input py-1 text-xs w-24" value={banForm.timeout} onChange={(e) => setBanForm({ ...banForm, timeout: e.target.value })}>
                <option value="1h">1h</option>
                <option value="1d">1d</option>
                <option value="7d">7d</option>
                <option value="permanent">Perm</option>
              </select>
              <button type="submit" className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold">
                Ban IP
              </button>
            </form>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2 px-4">Attacker IP</th>
                  <th className="py-2 px-4">Reason</th>
                  <th className="py-2 px-4">Timeout</th>
                  <th className="py-2 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.blacklist.map((b, i) => (
                  <tr key={i}>
                    <td className="py-2 px-4 font-mono font-bold text-rose-400">{b.address}</td>
                    <td className="py-2 px-4 text-slate-400">{b.comment}</td>
                    <td className="py-2 px-4 font-mono text-amber-400">{b.timeout}</td>
                    <td className="py-2 px-4 text-right">
                      <button onClick={() => handleUnban(b.address)} className="unifi-btn-secondary py-1 px-2 text-[11px]">Unban</button>
                    </td>
                  </tr>
                ))}
                {data.blacklist.length === 0 && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">Belum ada attacker yang diblokir IPS</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Whitelist */}
        <div className="lg:col-span-4 unifi-card p-4 space-y-3">
          <div className="font-semibold text-sm flex items-center gap-2 text-emerald-400">
            <Lock className="w-4 h-4" /> Trusted IPS Whitelist
          </div>
          <form onSubmit={handleWhitelist} className="flex gap-1.5">
            <input className="unifi-input py-1 text-xs font-mono" required placeholder="192.168.100.0/24" value={wlForm.address} onChange={(e) => setWlForm({ ...wlForm, address: e.target.value })} />
            <button type="submit" className="unifi-btn-primary py-1 px-3 text-xs shrink-0"><Plus className="w-3.5 h-3.5" /></button>
          </form>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {data.whitelist.map((w, i) => (
              <div key={i} className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] flex justify-between text-xs">
                <span className="font-mono text-emerald-400">{w.address}</span>
                <span className="text-slate-500 truncate ml-2">{w.comment}</span>
              </div>
            ))}
            {data.whitelist.length === 0 && (
              <div className="text-xs text-slate-500 text-center py-4">192.168.100.0/24 otomatis ditambahkan saat IPS aktif</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
