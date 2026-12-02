import React, { useEffect, useState } from 'react';
import {
  GitFork, RefreshCw, ShieldCheck, Scale, ArrowRight, Power, Trash2, Info,
  Activity, Route as RouteIcon, Layers, Plus, Pencil, Save, X
} from 'lucide-react';
import { api } from '../api';

function FieldLabel({ label, required = false, optional = false }) {
  return (
    <span className="text-xs text-slate-600 dark:text-slate-400 font-medium inline-flex items-center gap-1">
      {label}
      {required && <span className="text-rose-500 font-bold" title="Wajib diisi">*</span>}
      {optional && <span className="text-[10px] text-slate-400 font-normal">(Opsional)</span>}
    </span>
  );
}

export default function PbrPage({ device, onNotify }) {
  const [data, setData] = useState({
    interfaces: [],
    subnets: [],
    groups: [],
    routerMangles: [],
    routerRoutes: [],
    netwatch: [],
  });
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('steer'); // 'steer' | 'failover' | 'lb'
  const [syncTab, setSyncTab] = useState('netwatch'); // 'netwatch' | 'routes' | 'mangle'
  const [srcMode, setSrcMode] = useState('dropdown');
  const [trafficPreset, setTrafficPreset] = useState('all');

  const [steer, setSteer] = useState({
    name: '',
    srcAddress: '',
    dstAddress: '',
    protocol: 'any',
    dstPort: '',
    gateway: '',
    outInterface: '',
    autoNat: true,
  });

  const [failover, setFailover] = useState({
    name: 'Failover-2ISP',
    primaryLabel: 'ISP Utama',
    primaryGw: '',
    primaryIface: '',
    secondaryLabel: 'ISP Backup',
    secondaryGw: '',
    secondaryIface: '',
    autoNat: true,
  });

  const [lb, setLb] = useState({
    name: 'LoadBalance-2ISP',
    srcAddress: '0.0.0.0/0',
    isp1Gw: '',
    isp1Iface: '',
    isp1Weight: 1,
    isp2Gw: '',
    isp2Iface: '',
    isp2Weight: 1,
    autoNat: true,
  });

  const [nwForm, setNwForm] = useState({
    host: '',
    interval: '10s',
    timeout: '1s',
    upScript: '',
    downScript: '',
    comment: '',
  });
  const [editNw, setEditNw] = useState(null);

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/pbr`);
      setData({
        interfaces: res.interfaces || [],
        subnets: res.subnets || [],
        groups: res.groups || [],
        routerMangles: res.routerMangles || [],
        routerRoutes: res.routerRoutes || [],
        netwatch: res.netwatch || [],
      });
      if ((res.subnets || []).length === 0) setSrcMode('manual');
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const applyPreset = (preset) => {
    setTrafficPreset(preset);
    if (preset === 'all') setSteer((s) => ({ ...s, protocol: 'any', dstPort: '' }));
    if (preset === 'web') setSteer((s) => ({ ...s, protocol: 'tcp', dstPort: '80,443' }));
    if (preset === 'udp') setSteer((s) => ({ ...s, protocol: 'udp', dstPort: '' }));
  };

  const submitSteer = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/pbr/steer`, {
        method: 'POST',
        body: { ...steer, srcAddress: steer.srcAddress || '0.0.0.0/0' },
      });
      onNotify?.(`Aturan belokkan traffic ke ISP (${steer.gateway}) aktif!`, 'success');
      setSteer({ name: '', srcAddress: '', dstAddress: '', protocol: 'any', dstPort: '', gateway: '', outInterface: '', autoNat: true });
      setTrafficPreset('all');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const submitFailover = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/pbr/failover`, { method: 'POST', body: failover });
      onNotify?.('Failover otomatis 2 ISP berhasil dipasang!', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const submitLb = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/pbr/loadbalance`, { method: 'POST', body: lb });
      onNotify?.('Load Balancing PCC 2 ISP berhasil dipasang!', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleGroup = async (g) => {
    try {
      await api(`/devices/${device.id}/pbr/toggle`, {
        method: 'PUT',
        body: { id: g.id, disabled: g.enabled },
      });
      onNotify?.(`Rule "${g.name}" ${g.enabled ? 'dinonaktifkan' : 'diaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteGroup = async (g) => {
    if (!confirm(`Hapus bersih rule "${g.name}" (Route + Mangle + NAT)?`)) return;
    try {
      await api(`/devices/${device.id}/pbr`, { method: 'DELETE', body: { id: g.id } });
      onNotify?.(`Rule "${g.name}" dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const submitNetwatch = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/pbr/netwatch`, { method: 'POST', body: nwForm });
      onNotify?.(`Netwatch ${nwForm.host} ditambahkan`, 'success');
      setNwForm({ host: '', interval: '10s', timeout: '1s', upScript: '', downScript: '', comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleNetwatch = async (n) => {
    try {
      await api(`/devices/${device.id}/pbr/netwatch/toggle`, {
        method: 'PUT',
        body: { host: n.host, disabled: !n.disabled },
      });
      onNotify?.(`Netwatch ${n.host} ${n.disabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEditNw = async (e) => {
    e.preventDefault();
    if (!editNw) return;
    try {
      await api(`/devices/${device.id}/pbr/netwatch`, { method: 'PUT', body: editNw });
      onNotify?.(`Netwatch ${editNw.host} diperbarui`, 'success');
      setEditNw(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteNetwatch = async (n) => {
    if (!confirm(`Hapus Netwatch ${n.host}?`)) return;
    try {
      await api(`/devices/${device.id}/pbr/netwatch`, { method: 'DELETE', body: { host: n.host } });
      onNotify?.(`Netwatch ${n.host} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">PBR, Failover, Load Balancing & Netwatch</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Belokkan traffic VLAN/IP ke ISP tertentu, pasang backup otomatis (Failover), bagi beban 2 ISP (Load Balance), & pantau Netwatch langsung dari MikroTik.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh & Sync
        </button>
      </div>

      {/* 3 Simple Mode Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setMode('steer')}
          className={`unifi-card p-4 text-left transition border-2 ${mode === 'steer' ? 'border-[#006fff] ring-2 ring-[#006fff]/20' : 'border-transparent opacity-85 hover:opacity-100'}`}
        >
          <div className="flex items-center gap-2 font-bold text-sm text-[#006fff]">
            <GitFork className="w-4 h-4" /> 1. Belokkan ke ISP (PBR)
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Arahkan user/VLAN tertentu (misal Lab / Staff) lewat ISP pilihanmu.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('failover')}
          className={`unifi-card p-4 text-left transition border-2 ${mode === 'failover' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-transparent opacity-85 hover:opacity-100'}`}
        >
          <div className="flex items-center gap-2 font-bold text-sm text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" /> 2. Failover Otomatis
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Jika ISP Utama putus, internet otomatis pindah ke ISP Backup tanpa putus.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('lb')}
          className={`unifi-card p-4 text-left transition border-2 ${mode === 'lb' ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-transparent opacity-85 hover:opacity-100'}`}
        >
          <div className="flex items-center gap-2 font-bold text-sm text-amber-600 dark:text-amber-400">
            <Scale className="w-4 h-4" /> 3. Load Balancing (PCC)
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Gabung 2 ISP sekaligus (misal 50:50 atau 2:1) + otomatis failover jika satu mati.
          </p>
        </button>
      </div>

      {/* Mode 1: Traffic Steering / PBR */}
      {mode === 'steer' && (
        <form onSubmit={submitSteer} className="unifi-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#10141b] p-3 rounded-lg border border-slate-200/70 dark:border-[#242a35]">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-[#006fff] shrink-0 mt-0.5" />
              <span>
                Pilih <strong>asal user/VLAN</strong> dan masukkan <strong>IP Gateway ISP tujuan</strong>. Router otomatis membuat Routing Table, Mangle, dan NAT.
              </span>
            </div>
            <span className="text-[11px] font-medium"><span className="text-rose-500 font-bold">*</span> Wajib diisi</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <div className="mb-1"><FieldLabel label="Nama Aturan" required /></div>
              <input
                className="unifi-input"
                required
                placeholder="Contoh: VLAN-Staff-ke-Biznet"
                value={steer.name}
                onChange={(e) => setSteer({ ...steer, name: e.target.value })}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <FieldLabel label="Dari User / VLAN Mana?" optional />
                <button
                  type="button"
                  onClick={() => setSrcMode((m) => (m === 'dropdown' ? 'manual' : 'dropdown'))}
                  className="text-[10px] font-semibold text-[#006fff] hover:underline"
                >
                  {srcMode === 'dropdown' ? 'Input Manual' : 'Pilih VLAN/Subnet'}
                </button>
              </div>
              {srcMode === 'dropdown' && data.subnets.length > 0 ? (
                <select
                  className="unifi-input font-mono text-xs"
                  value={steer.srcAddress}
                  onChange={(e) => setSteer({ ...steer, srcAddress: e.target.value })}
                >
                  <option value="0.0.0.0/0">Semua User / Semua LAN (0.0.0.0/0)</option>
                  {data.subnets.map((s) => (
                    <option key={s.cidr} value={s.cidr}>
                      {s.iface} — {s.cidr}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="unifi-input font-mono"
                  placeholder="Kosong = Semua LAN (0.0.0.0/0)"
                  value={steer.srcAddress}
                  onChange={(e) => setSteer({ ...steer, srcAddress: e.target.value })}
                />
              )}
            </div>

            <div>
              <div className="mb-1"><FieldLabel label="Jenis Traffic" optional /></div>
              <select
                className="unifi-input text-xs"
                value={trafficPreset}
                onChange={(e) => applyPreset(e.target.value)}
              >
                <option value="all">Semua Traffic Internet</option>
                <option value="web">Web Browsing Saja (HTTP/HTTPS 80,443)</option>
                <option value="udp">Traffic UDP / Gaming / Voice</option>
                <option value="custom">Custom Port / IP Tujuan</option>
              </select>
            </div>

            {trafficPreset === 'custom' && (
              <>
                <div>
                  <div className="mb-1"><FieldLabel label="IP / Subnet Tujuan" optional /></div>
                  <input className="unifi-input font-mono" placeholder="Kosong = semua tujuan" value={steer.dstAddress} onChange={(e) => setSteer({ ...steer, dstAddress: e.target.value })} />
                </div>
                <div>
                  <div className="mb-1"><FieldLabel label="Protokol" optional /></div>
                  <select className="unifi-input" value={steer.protocol} onChange={(e) => setSteer({ ...steer, protocol: e.target.value })}>
                    <option value="any">Semua Protokol</option>
                    <option value="tcp">TCP</option>
                    <option value="udp">UDP</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1"><FieldLabel label="Port Tujuan" optional /></div>
                  <input className="unifi-input font-mono" placeholder="80,443" value={steer.dstPort} onChange={(e) => setSteer({ ...steer, dstPort: e.target.value })} />
                </div>
              </>
            )}

            <div>
              <div className="mb-1"><FieldLabel label="Gateway IP ISP Tujuan" required /></div>
              <input
                className="unifi-input font-mono"
                required
                placeholder="Contoh: 192.168.1.1"
                value={steer.gateway}
                onChange={(e) => setSteer({ ...steer, gateway: e.target.value })}
              />
            </div>

            <div>
              <div className="mb-1"><FieldLabel label="Interface Keluar ISP" optional /></div>
              <select
                className="unifi-input text-xs"
                value={steer.outInterface}
                onChange={(e) => setSteer({ ...steer, outInterface: e.target.value })}
              >
                <option value="">-- Opsional (untuk Auto-NAT) --</option>
                {data.interfaces.map((i) => (
                  <option key={i.name} value={i.name}>{i.name} ({i.type})</option>
                ))}
              </select>
            </div>

            <div className="flex items-end justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer pb-2">
                <input type="checkbox" checked={steer.autoNat} onChange={(e) => setSteer({ ...steer, autoNat: e.target.checked })} className="rounded" />
                <span>Auto Masquerade (NAT)</span>
              </label>
              <button type="submit" className="unifi-btn-primary">
                <ArrowRight className="w-4 h-4" /> Belokkan Traffic
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Mode 2: Auto Failover */}
      {mode === 'failover' && (
        <form onSubmit={submitFailover} className="unifi-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#10141b] p-3 rounded-lg border border-slate-200/70 dark:border-[#242a35]">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                <strong>Failover Otomatis</strong>: Router terus ping ke <strong>ISP Utama</strong> (Distance 1). Jika mati, traffic pindah otomatis ke <strong>ISP Backup</strong> (Distance 2).
              </span>
            </div>
            <span className="text-[11px] font-medium"><span className="text-rose-500 font-bold">*</span> Wajib diisi</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <div className="mb-1"><FieldLabel label="Nama Failover" required /></div>
              <input className="unifi-input" required value={failover.name} onChange={(e) => setFailover({ ...failover, name: e.target.value })} />
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Gateway ISP 1 (Utama)" required /></div>
              <input className="unifi-input font-mono" required placeholder="192.168.1.1" value={failover.primaryGw} onChange={(e) => setFailover({ ...failover, primaryGw: e.target.value })} />
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Interface ISP 1" optional /></div>
              <select className="unifi-input text-xs" value={failover.primaryIface} onChange={(e) => setFailover({ ...failover, primaryIface: e.target.value })}>
                <option value="">-- Opsional (Auto-NAT) --</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Label ISP 1 / ISP 2" optional /></div>
              <div className="grid grid-cols-2 gap-2">
                <input className="unifi-input text-xs" placeholder="Telkom" value={failover.primaryLabel} onChange={(e) => setFailover({ ...failover, primaryLabel: e.target.value })} />
                <input className="unifi-input text-xs" placeholder="Biznet" value={failover.secondaryLabel} onChange={(e) => setFailover({ ...failover, secondaryLabel: e.target.value })} />
              </div>
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Gateway ISP 2 (Backup)" required /></div>
              <input className="unifi-input font-mono" required placeholder="192.168.2.1" value={failover.secondaryGw} onChange={(e) => setFailover({ ...failover, secondaryGw: e.target.value })} />
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Interface ISP 2" optional /></div>
              <select className="unifi-input text-xs" value={failover.secondaryIface} onChange={(e) => setFailover({ ...failover, secondaryIface: e.target.value })}>
                <option value="">-- Opsional (Auto-NAT) --</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={failover.autoNat} onChange={(e) => setFailover({ ...failover, autoNat: e.target.checked })} className="rounded" />
              <span>Auto Masquerade (NAT) untuk kedua ISP</span>
            </label>
            <button type="submit" className="unifi-btn-primary">
              <ShieldCheck className="w-4 h-4" /> Aktifkan Failover 2 ISP
            </button>
          </div>
        </form>
      )}

      {/* Mode 3: PCC Load Balancing */}
      {mode === 'lb' && (
        <form onSubmit={submitLb} className="unifi-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#10141b] p-3 rounded-lg border border-slate-200/70 dark:border-[#242a35]">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                <strong>Load Balancing PCC</strong> membagi koneksi ke ISP 1 & ISP 2 sesuai rasio bobot (misal <code>1 : 1</code> = 50:50), lengkap dengan fallback jika salah satu ISP putus.
              </span>
            </div>
            <span className="text-[11px] font-medium"><span className="text-rose-500 font-bold">*</span> Wajib diisi</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <div className="mb-1"><FieldLabel label="Nama Load Balance" required /></div>
              <input className="unifi-input" required value={lb.name} onChange={(e) => setLb({ ...lb, name: e.target.value })} />
            </div>
            <div className="md:col-span-3">
              <div className="mb-1"><FieldLabel label="Source LAN / VLAN" optional /></div>
              <select className="unifi-input font-mono text-xs" value={lb.srcAddress} onChange={(e) => setLb({ ...lb, srcAddress: e.target.value })}>
                <option value="0.0.0.0/0">Semua User / Semua LAN (0.0.0.0/0)</option>
                {data.subnets.map((s) => (
                  <option key={s.cidr} value={s.cidr}>{s.iface} — {s.cidr}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1"><FieldLabel label="Gateway ISP 1" required /></div>
              <input className="unifi-input font-mono" required placeholder="192.168.1.1" value={lb.isp1Gw} onChange={(e) => setLb({ ...lb, isp1Gw: e.target.value })} />
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Interface ISP 1" optional /></div>
              <select className="unifi-input text-xs" value={lb.isp1Iface} onChange={(e) => setLb({ ...lb, isp1Iface: e.target.value })}>
                <option value="">-- Opsional (Auto-NAT) --</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Gateway ISP 2" required /></div>
              <input className="unifi-input font-mono" required placeholder="192.168.2.1" value={lb.isp2Gw} onChange={(e) => setLb({ ...lb, isp2Gw: e.target.value })} />
            </div>
            <div>
              <div className="mb-1"><FieldLabel label="Interface ISP 2" optional /></div>
              <select className="unifi-input text-xs" value={lb.isp2Iface} onChange={(e) => setLb({ ...lb, isp2Iface: e.target.value })}>
                <option value="">-- Opsional (Auto-NAT) --</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2">
                <span>Bobot ISP 1 : ISP 2</span>
                <input type="number" min={1} max={4} className="unifi-input w-14 py-1 text-center font-mono" value={lb.isp1Weight} onChange={(e) => setLb({ ...lb, isp1Weight: Number(e.target.value) })} />
                <span>:</span>
                <input type="number" min={1} max={4} className="unifi-input w-14 py-1 text-center font-mono" value={lb.isp2Weight} onChange={(e) => setLb({ ...lb, isp2Weight: Number(e.target.value) })} />
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={lb.autoNat} onChange={(e) => setLb({ ...lb, autoNat: e.target.checked })} className="rounded" />
                <span>Auto Masquerade (NAT)</span>
              </label>
            </div>
            <button type="submit" className="unifi-btn-primary">
              <Scale className="w-4 h-4" /> Aktifkan Load Balancing
            </button>
          </div>
        </form>
      )}

      {/* Managed PBR / Failover / LoadBalance Rules */}
      {data.groups.length > 0 && (
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
            Aturan PBR & Multi-ISP Terkelola ({data.groups.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Nama / ID</th>
                  <th className="py-2.5 px-4">Tipe</th>
                  <th className="py-2.5 px-4">Detail Routing & Traffic</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.groups.map((g) => (
                  <tr key={g.id} className={!g.enabled ? 'opacity-50' : ''}>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold">{g.name}</div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">ID: {g.id}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        g.kind === 'failover' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : g.kind === 'lb' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-[#006fff]/15 text-[#006fff]'
                      }`}>
                        {g.kind === 'steer' ? 'PBR Steering' : g.kind === 'lb' ? 'Load Balance' : 'Failover'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] space-y-0.5 text-slate-700 dark:text-slate-300">
                      {g.details.slice(0, 4).map((d, idx) => (
                        <div key={idx}>
                          {d.type === 'route'
                            ? `GW: ${d.gateway} (Table: ${d.table}, Dist: ${d.distance || 1})`
                            : `Src: ${d.src}${d.pcc ? ` · PCC ${d.pcc}` : ''} → ${d.mark}`}
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${g.enabled ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'}`}>
                        {g.enabled ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button onClick={() => toggleGroup(g)} className="unifi-btn-secondary py-1 px-2 text-[11px]">
                          <Power className={`w-3 h-3 ${g.enabled ? 'text-amber-500' : 'text-emerald-500'}`} />
                          {g.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button onClick={() => deleteGroup(g)} className="unifi-btn-danger py-1 px-2">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LIVE ROUTER SYNC: NETWATCH + DEFAULT/PBR ROUTES + MANGLE */}
      <div className="unifi-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-sm">Live Sync Config MikroTik (Netwatch, Failover Routes & Mangle)</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Menampilkan semua rule yang sudah ada di router (termasuk yang dibuat manual via Winbox/CLI)</div>
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#11151d] p-1 border border-slate-200 dark:border-[#242a35] text-xs">
            <button
              type="button"
              onClick={() => setSyncTab('netwatch')}
              className={`px-3 py-1 rounded-md font-medium inline-flex items-center gap-1.5 ${syncTab === 'netwatch' ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <Activity className="w-3.5 h-3.5" /> Netwatch ({data.netwatch.length})
            </button>
            <button
              type="button"
              onClick={() => setSyncTab('routes')}
              className={`px-3 py-1 rounded-md font-medium inline-flex items-center gap-1.5 ${syncTab === 'routes' ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <RouteIcon className="w-3.5 h-3.5" /> Default / PBR Routes ({data.routerRoutes.length})
            </button>
            <button
              type="button"
              onClick={() => setSyncTab('mangle')}
              className={`px-3 py-1 rounded-md font-medium inline-flex items-center gap-1.5 ${syncTab === 'mangle' ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <Layers className="w-3.5 h-3.5" /> Mangle PBR/PCC ({data.routerMangles.length})
            </button>
          </div>
        </div>

        {syncTab === 'netwatch' && (
          <div className="p-4 space-y-4">
            <form onSubmit={submitNetwatch} className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35]">
              <div>
                <div className="mb-1"><FieldLabel label="Host IP" required /></div>
                <input className="unifi-input font-mono text-xs" required placeholder="8.8.8.8" value={nwForm.host} onChange={(e) => setNwForm({ ...nwForm, host: e.target.value })} />
              </div>
              <div>
                <div className="mb-1"><FieldLabel label="Interval" optional /></div>
                <input className="unifi-input font-mono text-xs" placeholder="10s" value={nwForm.interval} onChange={(e) => setNwForm({ ...nwForm, interval: e.target.value })} />
              </div>
              <div>
                <div className="mb-1"><FieldLabel label="Up Script" optional /></div>
                <input className="unifi-input font-mono text-xs" placeholder="/ip route enable ..." value={nwForm.upScript} onChange={(e) => setNwForm({ ...nwForm, upScript: e.target.value })} />
              </div>
              <div>
                <div className="mb-1"><FieldLabel label="Down Script" optional /></div>
                <input className="unifi-input font-mono text-xs" placeholder="/ip route disable ..." value={nwForm.downScript} onChange={(e) => setNwForm({ ...nwForm, downScript: e.target.value })} />
              </div>
              <div>
                <div className="mb-1"><FieldLabel label="Comment" optional /></div>
                <input className="unifi-input text-xs" placeholder="Cek ISP 1" value={nwForm.comment} onChange={(e) => setNwForm({ ...nwForm, comment: e.target.value })} />
              </div>
              <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Netwatch
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Host</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Interval / Timeout</th>
                    <th className="py-2.5 px-4">Up / Down Script</th>
                    <th className="py-2.5 px-4">Comment</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {data.netwatch.map((n, idx) => (
                    <tr key={idx} className={n.disabled ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{n.host}</td>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          n.status === 'up' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : n.status === 'down' ? 'bg-rose-500/15 text-rose-500'
                          : 'bg-slate-500/15 text-slate-500'
                        }`}>
                          {n.disabled ? 'DISABLED' : n.status || 'UNKNOWN'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{n.interval || '1m'} / {n.timeout || '1s'}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] max-w-xs truncate text-slate-600 dark:text-slate-400">
                        {n['up-script'] ? `UP: ${n['up-script']} ` : ''}
                        {n['down-script'] ? `DOWN: ${n['down-script']}` : (!n['up-script'] ? '-' : '')}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{n.comment || '-'}</td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            onClick={() => setEditNw({
                              originalHost: n.host,
                              host: n.host,
                              interval: n.interval || '10s',
                              timeout: n.timeout || '1s',
                              upScript: n['up-script'] || '',
                              downScript: n['down-script'] || '',
                              comment: n.comment || '',
                              disabled: !!n.disabled,
                            })}
                            className="unifi-btn-secondary py-1 px-2 text-[11px]"
                            title="Edit Netwatch"
                          >
                            <Pencil className="w-3 h-3 text-[#006fff]" />
                          </button>
                          <button onClick={() => toggleNetwatch(n)} className="unifi-btn-secondary py-1 px-2 text-[11px]">
                            <Power className={`w-3 h-3 ${n.disabled ? 'text-emerald-500' : 'text-amber-500'}`} />
                          </button>
                          <button onClick={() => deleteNetwatch(n)} className="unifi-btn-danger py-1 px-2">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {data.netwatch.length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-500 dark:text-slate-400">Belum ada Netwatch di router ini.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {syncTab === 'routes' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Flags / Status</th>
                  <th className="py-2.5 px-4">Dst. Address</th>
                  <th className="py-2.5 px-4">Gateway</th>
                  <th className="py-2.5 px-4">Distance</th>
                  <th className="py-2.5 px-4">Routing Table</th>
                  <th className="py-2.5 px-4">Check GW / Comment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.routerRoutes.map((r, idx) => {
                  const isActive = (r._flags || '').includes('A');
                  return (
                    <tr key={idx} className={r.disabled ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold mr-1.5 ${
                          r.disabled ? 'bg-rose-500/15 text-rose-500'
                          : isActive ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        }`}>
                          {r.disabled ? 'DISABLED' : isActive ? 'ACTIVE' : 'BACKUP'}
                        </span>
                        <span className="font-mono text-[#006fff]">{r._flags || 'S'}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold">{r['dst-address']}</td>
                      <td className="py-2.5 px-4 font-mono">{r.gateway || '-'}</td>
                      <td className="py-2.5 px-4 font-mono">{r.distance ?? 1}</td>
                      <td className="py-2.5 px-4 font-mono">{r['routing-table'] || 'main'}</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                        {r['check-gateway'] ? `[${r['check-gateway']}] ` : ''}{r.comment || '-'}
                      </td>
                    </tr>
                  );
                })}
                {data.routerRoutes.length === 0 && (
                  <tr><td colSpan={6} className="py-6 text-center text-slate-500 dark:text-slate-400">Tidak ada default/PBR route ditemukan.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {syncTab === 'mangle' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Chain / Action</th>
                  <th className="py-2.5 px-4">Src / Dst</th>
                  <th className="py-2.5 px-4">PCC / Matcher</th>
                  <th className="py-2.5 px-4">New Mark</th>
                  <th className="py-2.5 px-4">Comment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.routerMangles.map((m, idx) => (
                  <tr key={idx} className={m.disabled ? 'opacity-50' : ''}>
                    <td className="py-2.5 px-4 font-mono">
                      <span className="font-semibold">{m.chain}</span> → <span className="text-[#006fff]">{m.action}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {m['src-address'] || 'any'} → {m['dst-address'] || 'any'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-amber-600 dark:text-amber-400">
                      {m['per-connection-classifier'] || m['connection-mark'] || '-'}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {m['new-routing-mark'] || m['new-connection-mark'] || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{m.comment || '-'}</td>
                  </tr>
                ))}
                {data.routerMangles.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">Tidak ada mangle PBR/PCC di router ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editNw && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEditNw} className="unifi-card w-full max-w-md p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit Netwatch Monitor</h3>
              <button type="button" onClick={() => setEditNw(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Host IP</label>
              <input className="unifi-input font-mono" required value={editNw.host} onChange={(e) => setEditNw({ ...editNw, host: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Interval</label>
                <input className="unifi-input font-mono" value={editNw.interval} onChange={(e) => setEditNw({ ...editNw, interval: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Timeout</label>
                <input className="unifi-input font-mono" value={editNw.timeout} onChange={(e) => setEditNw({ ...editNw, timeout: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Up Script</label>
              <input className="unifi-input font-mono" value={editNw.upScript} onChange={(e) => setEditNw({ ...editNw, upScript: e.target.value })} />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Down Script</label>
              <input className="unifi-input font-mono" value={editNw.downScript} onChange={(e) => setEditNw({ ...editNw, downScript: e.target.value })} />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Comment</label>
              <input className="unifi-input" value={editNw.comment} onChange={(e) => setEditNw({ ...editNw, comment: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditNw(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
