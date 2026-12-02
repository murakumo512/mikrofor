import React, { useEffect, useState } from 'react';
import { Network, RefreshCw, Plus, Trash2, ShieldCheck, GitBranch, Terminal, Pencil, Save, X } from 'lucide-react';
import { api } from '../api';

export default function BridgeVlanPage({ device, onNotify }) {
  const [data, setData] = useState({ bridges: [], bridgePorts: [], bridgeVlans: [], vlans: [], interfaces: [], addresses: [] });
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(null);

  const [brForm, setBrForm] = useState({ name: 'bridge-lan', vlanFiltering: false, pvid: 1, comment: '' });
  const [sviForm, setSviForm] = useState({ name: '', vlanId: '10', bridge: '', ipAddress: '', comment: '' });
  const [swForm, setSwForm] = useState({
    bridge: '',
    port: '',
    mode: 'access', // 'access' | 'trunk' | 'hybrid'
    accessVlan: '10',
    nativeVlan: '',
    allowedVlans: '10,20,30',
    comment: '',
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/bridge`);
      setData({
        bridges: res.bridges || [],
        bridgePorts: res.bridgePorts || [],
        bridgeVlans: res.bridgeVlans || [],
        vlans: res.vlans || [],
        interfaces: res.interfaces || [],
        addresses: res.addresses || [],
      });
      const firstBr = res.bridges?.[0]?.name || '';
      const firstEth = (res.interfaces || []).find((i) => i.type === 'ether' || (i.name || '').includes('sfp'))?.name || '';
      if (firstBr) {
        setSviForm((s) => ({ ...s, bridge: s.bridge || firstBr }));
        setSwForm((s) => ({ ...s, bridge: s.bridge || firstBr, port: s.port || firstEth }));
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const addBridge = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/bridge`, { method: 'POST', body: brForm });
      onNotify?.(`Bridge "${brForm.name}" dibuat`, 'success');
      setBrForm({ name: '', vlanFiltering: false, pvid: 1, comment: '' });
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const toggleVlanFiltering = async (br) => {
    const nextVal = br['vlan-filtering'] !== 'yes';
    if (nextVal && !confirm(`Aktifkan vlan-filtering=yes pada bridge "${br.name}"?\nPastikan port management/admin sudah masuk VLAN yang benar agar tidak putus remote!`)) return;
    try {
      await api(`/devices/${device.id}/bridge/vlan-filtering`, { method: 'PUT', body: { name: br.name, vlanFiltering: nextVal } });
      onNotify?.(`VLAN Filtering pada ${br.name} -> ${nextVal ? 'ON' : 'OFF'}`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const deleteBridge = async (name) => {
    if (!confirm(`Hapus bridge "${name}"?`)) return;
    try {
      await api(`/devices/${device.id}/bridge`, { method: 'DELETE', body: { name } });
      onNotify?.(`Bridge ${name} dihapus`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const addVlanSvi = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/bridge/vlan-svi`, { method: 'POST', body: sviForm });
      onNotify?.(`VLAN ${sviForm.vlanId} (${sviForm.name || `vlan${sviForm.vlanId}`}) dibuat di ${sviForm.bridge}`, 'success');
      setSviForm((s) => ({ ...s, name: '', ipAddress: '', comment: '' }));
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const deleteVlanSvi = async (name) => {
    if (!confirm(`Hapus VLAN interface "${name}"?`)) return;
    try {
      await api(`/devices/${device.id}/bridge/vlan-svi`, { method: 'DELETE', body: { name } });
      onNotify?.(`VLAN ${name} dihapus`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const applySwitchport = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/bridge/switchport`, { method: 'POST', body: swForm });
      onNotify?.(`Switchport ${swForm.port} (${swForm.mode.toUpperCase()}) berhasil diterapkan ke ${swForm.bridge}`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const deleteBridgePort = async (iface) => {
    if (!confirm(`Keluarkan port "${iface}" dari bridge?`)) return;
    try {
      await api(`/devices/${device.id}/bridge/port`, { method: 'DELETE', body: { interface: iface } });
      onNotify?.(`Port ${iface} dikeluarkan dari bridge`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const deleteBridgeVlan = async (bv) => {
    if (!confirm(`Hapus Bridge VLAN ${bv['vlan-ids']} dari ${bv.bridge}?`)) return;
    try {
      await api(`/devices/${device.id}/bridge/vlan`, { method: 'DELETE', body: { bridge: bv.bridge, vlanIds: bv['vlan-ids'] } });
      onNotify?.(`Bridge VLAN ${bv['vlan-ids']} dihapus`, 'success');
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      if (editModal.kind === 'bridge') {
        await api(`/devices/${device.id}/bridge`, { method: 'PUT', body: editModal });
        onNotify?.(`Bridge "${editModal.name}" diperbarui`, 'success');
      } else if (editModal.kind === 'vlan-svi') {
        await api(`/devices/${device.id}/bridge/vlan-svi`, { method: 'PUT', body: editModal });
        onNotify?.(`VLAN "${editModal.name}" diperbarui`, 'success');
      } else if (editModal.kind === 'bridge-vlan') {
        await api(`/devices/${device.id}/bridge/vlan`, { method: 'PUT', body: editModal });
        onNotify?.(`Bridge VLAN ${editModal.vlanIds} diperbarui`, 'success');
      }
      setEditModal(null);
      load();
    } catch (err) { onNotify?.(err.message, 'error'); }
  };

  // Live Cisco IOS Equivalent Preview
  const ciscoPreview = (() => {
    const lines = [`interface ${swForm.port || '<port>'}`];
    if (swForm.mode === 'access') {
      lines.push(' switchport mode access');
      lines.push(` switchport access vlan ${swForm.accessVlan || 1}`);
    } else if (swForm.mode === 'trunk') {
      lines.push(' switchport mode trunk');
      if (swForm.nativeVlan) lines.push(` switchport trunk native vlan ${swForm.nativeVlan}`);
      lines.push(` switchport trunk allowed vlan ${swForm.allowedVlans || 'all'}`);
    } else {
      lines.push(' switchport mode trunk  ! (Hybrid)');
      lines.push(` switchport trunk native vlan ${swForm.nativeVlan || 1}`);
      lines.push(` switchport trunk allowed vlan ${swForm.allowedVlans || 'all'}`);
    }
    return lines.join('\n');
  })();

  const physPorts = data.interfaces.filter((i) => i.type === 'ether' || i.type === 'wlan' || i.type === 'wifi' || (i.name || '').includes('sfp'));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Network className="w-5 h-5 text-[#006fff]" /> Bridge & Switchport VLAN (Cisco IOS Approach → MikroTik)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Setting Bridge, VLAN SVI, serta port <strong>Access / Trunk / Native VLAN</strong> dengan logika Cisco — otomatis diterjemahkan ke MikroTik Bridge VLAN Filtering.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* SECTION 1: CISCO SWITCHPORT CONFIGURATOR */}
      <form onSubmit={applySwitchport} className="unifi-card p-5 space-y-4 border-[#006fff]/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-sm text-[#006fff] flex items-center gap-2">
              <Terminal className="w-4 h-4" /> Cisco-Style Switchport Configurator (Access / Trunk / Native)
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih Bridge & Port, pilih mode Cisco, lalu klik Apply — otomatis mengatur <code>/interface bridge port</code> (PVID & frame-types) + <code>/interface bridge vlan</code> (tagged/untagged).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Bridge <span className="text-rose-500">*</span></label>
              <select className="unifi-input text-xs font-mono" required value={swForm.bridge} onChange={(e) => setSwForm({ ...swForm, bridge: e.target.value })}>
                <option value="">-- Pilih Bridge --</option>
                {data.bridges.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Port / Interface <span className="text-rose-500">*</span></label>
              <select className="unifi-input text-xs font-mono" required value={swForm.port} onChange={(e) => setSwForm({ ...swForm, port: e.target.value })}>
                <option value="">-- Pilih Port --</option>
                {physPorts.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.type})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Switchport Mode <span className="text-rose-500">*</span></label>
              <select className="unifi-input text-xs font-semibold" value={swForm.mode} onChange={(e) => setSwForm({ ...swForm, mode: e.target.value })}>
                <option value="access">Access (Untagged 1 VLAN)</option>
                <option value="trunk">Trunk (Tagged Multi-VLAN)</option>
                <option value="hybrid">Hybrid (Native Untagged + Tagged)</option>
              </select>
            </div>

            {swForm.mode === 'access' ? (
              <div>
                <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Access VLAN ID (PVID) <span className="text-rose-500">*</span></label>
                <input className="unifi-input font-mono" type="number" min={1} max={4094} required value={swForm.accessVlan} onChange={(e) => setSwForm({ ...swForm, accessVlan: e.target.value })} />
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Allowed VLANs (Tagged) <span className="text-rose-500">*</span></label>
                  <input className="unifi-input font-mono" required placeholder="10,20,30" value={swForm.allowedVlans} onChange={(e) => setSwForm({ ...swForm, allowedVlans: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Native VLAN (Untagged, Opsional)</label>
                  <input className="unifi-input font-mono" placeholder="Kosong = Tagged Only" value={swForm.nativeVlan} onChange={(e) => setSwForm({ ...swForm, nativeVlan: e.target.value })} />
                </div>
              </>
            )}

            <div className={swForm.mode === 'access' ? 'sm:col-span-2 flex items-end gap-2' : 'flex items-end'}>
              {swForm.mode === 'access' && (
                <div className="flex-1">
                  <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Comment (Opsional)</label>
                  <input className="unifi-input text-xs" placeholder="PC Lab 1 / Access Staff" value={swForm.comment} onChange={(e) => setSwForm({ ...swForm, comment: e.target.value })} />
                </div>
              )}
              <button type="submit" className="unifi-btn-primary h-[38px] text-xs whitespace-nowrap">
                <Plus className="w-4 h-4" /> Apply Switchport
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#0d1117] text-emerald-400 font-mono text-[11px] border border-slate-700 space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Cisco IOS Equivalent</div>
            <pre className="whitespace-pre-wrap">{ciscoPreview}</pre>
          </div>
        </div>
      </form>

      {/* SECTION 2: CREATE BRIDGE + CREATE VLAN SVI */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={addBridge} className="unifi-card p-5 space-y-3">
          <div className="font-semibold text-sm">Create New Bridge</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Bridge Name <span className="text-rose-500">*</span></label>
              <input className="unifi-input font-mono" required placeholder="bridge-vlan" value={brForm.name} onChange={(e) => setBrForm({ ...brForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Default PVID</label>
              <input className="unifi-input font-mono" type="number" value={brForm.pvid} onChange={(e) => setBrForm({ ...brForm, pvid: e.target.value })} />
            </div>
            <button type="submit" className="unifi-btn-primary h-[38px] text-xs"><Plus className="w-4 h-4" /> Add Bridge</button>
          </div>
        </form>

        <form onSubmit={addVlanSvi} className="unifi-card p-5 space-y-3">
          <div className="font-semibold text-sm flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-cyan-500" /> Create VLAN (Cisco SVI: <code>interface VlanXX</code>)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">VLAN ID <span className="text-rose-500">*</span></label>
              <input className="unifi-input font-mono" type="number" min={1} max={4094} required value={sviForm.vlanId} onChange={(e) => setSviForm({ ...sviForm, vlanId: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Nama (Opsional)</label>
              <input className="unifi-input font-mono" placeholder="vlan10-staff" value={sviForm.name} onChange={(e) => setSviForm({ ...sviForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Parent (Bridge / Port Fisik) <span className="text-rose-500">*</span></label>
              <select className="unifi-input text-xs font-mono" required value={sviForm.bridge} onChange={(e) => setSviForm({ ...sviForm, bridge: e.target.value })}>
                <option value="">-- Pilih Bridge / Port --</option>
                <optgroup label="Bridges (L2 Switch + SVI)">
                  {data.bridges.map((b) => <option key={`b-${b.name}`} value={b.name}>{b.name} (bridge)</option>)}
                </optgroup>
                <optgroup label="Port Fisik Langsung (Router-on-a-Stick / Tanpa Bridge)">
                  {physPorts.map((p) => <option key={`p-${p.name}`} value={p.name}>{p.name} ({p.type})</option>)}
                </optgroup>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">IP Gateway (Opsional)</label>
              <input className="unifi-input font-mono text-xs" placeholder="192.168.10.1/24" value={sviForm.ipAddress} onChange={(e) => setSviForm({ ...sviForm, ipAddress: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="unifi-btn-primary text-xs"><Plus className="w-4 h-4" /> Create VLAN SVI</button>
          </div>
        </form>
      </div>

      {/* SECTION 3: LIVE BRIDGES, BRIDGE PORTS & BRIDGE VLAN TABLE */}
      <div className="unifi-card p-5 space-y-4">
        <div className="font-semibold text-sm">Active Bridges ({data.bridges.length})</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.bridges.map((b, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm">{b.name}</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  MAC: {b['mac-address'] || '-'} · PVID: {b.pvid || 1} · Protocol: {b['protocol-mode'] || 'rstp'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleVlanFiltering(b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                    b['vlan-filtering'] === 'yes' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> VLAN Filter: {b['vlan-filtering'] || 'no'}
                </button>
                <button
                  onClick={() => setEditModal({
                    kind: 'bridge',
                    originalName: b.name,
                    name: b.name,
                    pvid: Number(b.pvid || 1),
                    protocolMode: b['protocol-mode'] || 'rstp',
                    vlanFiltering: b['vlan-filtering'] === 'yes',
                    comment: b.comment || '',
                  })}
                  className="unifi-btn-secondary py-1 px-2"
                  title="Edit Bridge"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                </button>
                <button onClick={() => deleteBridge(b.name)} className="unifi-btn-danger py-1 px-2"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Bridge Ports (Switchport Status)</div>
            <div className="overflow-x-auto border border-slate-200 dark:border-[#242a35] rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500">
                    <th className="py-2 px-3">Port</th>
                    <th className="py-2 px-3">Bridge</th>
                    <th className="py-2 px-3">Cisco Mode / PVID</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {data.bridgePorts.map((p, idx) => {
                    const ft = p['frame-types'] || 'admit-all';
                    const modeLabel = ft.includes('untagged') ? `ACCESS (VLAN ${p.pvid || 1})` : ft.includes('vlan-tagged') ? 'TRUNK (Tagged Only)' : `HYBRID / PVID ${p.pvid || 1}`;
                    return (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono font-semibold">{p.interface}</td>
                        <td className="py-2 px-3 font-mono text-violet-500">{p.bridge}</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{modeLabel}</td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => {
                                setSwForm({
                                  bridge: p.bridge,
                                  port: p.interface,
                                  mode: ft.includes('untagged') ? 'access' : ft.includes('vlan-tagged') ? 'trunk' : 'hybrid',
                                  accessVlan: String(p.pvid || 1),
                                  nativeVlan: ft.includes('vlan-tagged') ? '' : String(p.pvid || 1),
                                  allowedVlans: swForm.allowedVlans,
                                  comment: p.comment || '',
                                });
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="unifi-btn-secondary py-0.5 px-1.5"
                              title="Edit Switchport di Form Atas"
                            >
                              <Pencil className="w-3 h-3 text-[#006fff]" />
                            </button>
                            <button onClick={() => deleteBridgePort(p.interface)} className="unifi-btn-danger py-0.5 px-1.5"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Bridge VLAN Table (Tagged / Untagged)</div>
            <div className="overflow-x-auto border border-slate-200 dark:border-[#242a35] rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500">
                    <th className="py-2 px-3">VLAN IDs</th>
                    <th className="py-2 px-3">Tagged (Trunk)</th>
                    <th className="py-2 px-3">Untagged (Access)</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {data.bridgeVlans.map((v, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono font-bold text-amber-600 dark:text-amber-400">{v['vlan-ids']}</td>
                      <td className="py-2 px-3 font-mono">{v.tagged || v['current-tagged'] || '-'}</td>
                      <td className="py-2 px-3 font-mono text-emerald-600 dark:text-emerald-400">{v.untagged || v['current-untagged'] || '-'}</td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            onClick={() => setEditModal({
                              kind: 'bridge-vlan',
                              bridge: v.bridge,
                              originalVlanIds: v['vlan-ids'],
                              vlanIds: v['vlan-ids'],
                              tagged: v.tagged || '',
                              untagged: v.untagged || '',
                              comment: v.comment || '',
                            })}
                            className="unifi-btn-secondary py-0.5 px-1.5"
                            title="Edit Bridge VLAN"
                          >
                            <Pencil className="w-3 h-3 text-[#006fff]" />
                          </button>
                          <button onClick={() => deleteBridgeVlan(v)} className="unifi-btn-danger py-0.5 px-1.5"><Trash2 className="w-3 h-3" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {data.bridgeVlans.length === 0 && (
                    <tr><td colSpan={4} className="py-4 text-center text-slate-500">Belum ada Bridge VLAN rule.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* VLAN Interfaces (SVI / Subinterface) Table */}
        <div className="pt-2">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">VLAN Interfaces / SVI ({data.vlans.length})</div>
          <div className="overflow-x-auto border border-slate-200 dark:border-[#242a35] rounded-xl">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500">
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">VLAN ID</th>
                  <th className="py-2 px-3">Parent Interface</th>
                  <th className="py-2 px-3">MTU</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.vlans.map((v, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-mono font-semibold">{v.name}</td>
                    <td className="py-2 px-3 font-mono font-bold text-amber-600 dark:text-amber-400">{v['vlan-id']}</td>
                    <td className="py-2 px-3 font-mono">{v.interface}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{v.mtu || 1500}</td>
                    <td className="py-2 px-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          onClick={() => setEditModal({
                            kind: 'vlan-svi',
                            originalName: v.name,
                            name: v.name,
                            vlanId: Number(v['vlan-id'] || 1),
                            interface: v.interface,
                            mtu: v.mtu || 1500,
                            comment: v.comment || '',
                          })}
                          className="unifi-btn-secondary py-0.5 px-1.5"
                          title="Edit VLAN Interface"
                        >
                          <Pencil className="w-3 h-3 text-[#006fff]" />
                        </button>
                        <button onClick={() => deleteVlanSvi(v.name)} className="unifi-btn-danger py-0.5 px-1.5"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {data.vlans.length === 0 && (
                  <tr><td colSpan={5} className="py-4 text-center text-slate-500">Belum ada VLAN interface.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Edit Modal for Bridge / Bridge VLAN / VLAN SVI */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">
                Edit {editModal.kind === 'bridge' ? 'Bridge' : editModal.kind === 'vlan-svi' ? 'VLAN Interface' : 'Bridge VLAN Table'}
              </h3>
              <button type="button" onClick={() => setEditModal(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            {editModal.kind === 'bridge' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-500 block mb-1">Bridge Name</label>
                  <input className="unifi-input font-mono" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">PVID</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.pvid} onChange={(e) => setEditModal({ ...editModal, pvid: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Protocol</label>
                    <select className="unifi-input" value={editModal.protocolMode} onChange={(e) => setEditModal({ ...editModal, protocolMode: e.target.value })}>
                      <option value="rstp">rstp</option>
                      <option value="stp">stp</option>
                      <option value="mstp">mstp</option>
                      <option value="none">none</option>
                    </select>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editModal.vlanFiltering} onChange={(e) => setEditModal({ ...editModal, vlanFiltering: e.target.checked })} className="rounded" />
                  <span>Enable VLAN Filtering</span>
                </label>
              </div>
            )}
            {editModal.kind === 'vlan-svi' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-500 block mb-1">VLAN Name</label>
                  <input className="unifi-input font-mono" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">VLAN ID</label>
                    <input className="unifi-input font-mono" type="number" required value={editModal.vlanId} onChange={(e) => setEditModal({ ...editModal, vlanId: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">MTU</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.mtu} onChange={(e) => setEditModal({ ...editModal, mtu: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="text-slate-500 block mb-1">Parent Interface</label>
                  <select className="unifi-input font-mono" value={editModal.interface} onChange={(e) => setEditModal({ ...editModal, interface: e.target.value })}>
                    {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name} ({i.type})</option>)}
                  </select>
                </div>
              </div>
            )}
            {editModal.kind === 'bridge-vlan' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-500 block mb-1">VLAN IDs</label>
                  <input className="unifi-input font-mono" required value={editModal.vlanIds} onChange={(e) => setEditModal({ ...editModal, vlanIds: e.target.value })} />
                </div>
                <div>
                  <label className="text-slate-500 block mb-1">Tagged Ports (pisahkan koma)</label>
                  <input className="unifi-input font-mono" value={editModal.tagged} onChange={(e) => setEditModal({ ...editModal, tagged: e.target.value })} />
                </div>
                <div>
                  <label className="text-slate-500 block mb-1">Untagged Ports (pisahkan koma)</label>
                  <input className="unifi-input font-mono" value={editModal.untagged} onChange={(e) => setEditModal({ ...editModal, untagged: e.target.value })} />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
