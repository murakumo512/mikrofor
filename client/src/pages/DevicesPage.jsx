import React, { useState } from 'react';
import {
  Plus, Radar, RefreshCw, Download, RotateCcw, Trash2, CheckCircle2,
  Server, Router, Wifi, Check, X, Pencil, Save
} from 'lucide-react';
import { api } from '../api';

export default function DevicesPage({ devices, activeDevice, onSelectDevice, onRefreshDevices, onNotify }) {
  const [showAdd, setShowAdd] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [discovered, setDiscovered] = useState([]);
  const [selectedIps, setSelectedIps] = useState({});
  const [adoptCreds, setAdoptCreds] = useState({ username: 'ukdw', password: 'ukdw', port: 22, role: 'router' });
  const [adopting, setAdopting] = useState(false);
  const [probingId, setProbingId] = useState('');
  const [editDev, setEditDev] = useState(null);

  const [form, setForm] = useState({
    name: '',
    host: '',
    port: 22,
    username: 'ukdw',
    password: 'ukdw',
    role: 'router',
    site: 'Lab D UKDW',
  });

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await api('/devices', { method: 'POST', body: form });
      onNotify?.(`Perangkat ${form.name || form.host} berhasil ditambahkan`, 'success');
      setShowAdd(false);
      setForm({ name: '', host: '', port: 22, username: 'ukdw', password: 'ukdw', role: 'router', site: 'Lab D UKDW' });
      onRefreshDevices();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleDiscover = async () => {
    if (!activeDevice) return;
    setShowDiscover(true);
    setDiscovering(true);
    try {
      const res = await api(`/devices/${activeDevice.id}/discover`);
      setDiscovered(res.discovered || []);
      if (res.defaults) {
        setAdoptCreds((c) => ({
          ...c,
          username: res.defaults.defaultAdoptUser || 'ukdw',
          password: res.defaults.defaultAdoptPass || 'ukdw',
        }));
      }
      const initialSel = {};
      (res.discovered || []).forEach((d) => {
        if (d.ip && !d.adopted) initialSel[d.ip] = true;
      });
      setSelectedIps(initialSel);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setDiscovering(false);
    }
  };

  const handleAdopt = async () => {
    const items = discovered.filter((d) => d.ip && selectedIps[d.ip]);
    if (items.length === 0) return onNotify?.('Pilih minimal 1 perangkat untuk di-adopt', 'error');
    setAdopting(true);
    try {
      const res = await api('/devices/adopt', {
        method: 'POST',
        body: { items, ...adoptCreds },
      });
      const okCount = (res.results || []).filter((r) => r.ok).length;
      onNotify?.(`Adopsi selesai: ${okCount}/${items.length} perangkat online`, 'success');
      setShowDiscover(false);
      onRefreshDevices();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setAdopting(false);
    }
  };

  const handleProbe = async (id) => {
    setProbingId(id);
    try {
      await api(`/devices/${id}/probe`, { method: 'POST' });
      onNotify?.('Device probe berhasil (Online)', 'success');
      onRefreshDevices();
    } catch (err) {
      onNotify?.(`Probe gagal: ${err.message}`, 'error');
      onRefreshDevices();
    } finally {
      setProbingId('');
    }
  };

  const handleExport = async (dev) => {
    try {
      const res = await api(`/devices/${dev.id}/export`);
      const blob = new Blob([res.content || ''], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'mikrotik.rsc';
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.(`Backup ${res.filename} berhasil diunduh`, 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleReboot = async (dev) => {
    if (!confirm(`Reboot ${dev.name} (${dev.host}) sekarang?`)) return;
    try {
      await api(`/devices/${dev.id}/reboot`, { method: 'POST' });
      onNotify?.(`Perintah reboot dikirim ke ${dev.name}`, 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleDelete = async (dev) => {
    if (!confirm(`Hapus ${dev.name} dari controller?`)) return;
    try {
      await api(`/devices/${dev.id}`, { method: 'DELETE' });
      onNotify?.(`${dev.name} dihapus`, 'success');
      onRefreshDevices();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editDev) return;
    try {
      const payload = {
        name: editDev.name,
        host: editDev.host,
        port: Number(editDev.port) || 22,
        username: editDev.username,
        role: editDev.role,
        site: editDev.site,
      };
      if (editDev.password) payload.password = editDev.password;
      await api(`/devices/${editDev.id}`, { method: 'PUT', body: payload });
      onNotify?.(`Device "${editDev.name}" berhasil diperbarui`, 'success');
      setEditDev(null);
      onRefreshDevices();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">UniFi-Style MikroTik Devices</h2>
          <p className="text-xs text-slate-400">Kelola CCR2004, RB941, RB951, RB4011, RB5009, hAP, cAP dalam satu console</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleDiscover} className="unifi-btn-secondary text-xs">
            <Radar className="w-4 h-4 text-[#006fff]" /> Discover & Adopt (MNDP)
          </button>
          <button onClick={() => setShowAdd(true)} className="unifi-btn-primary text-xs">
            <Plus className="w-4 h-4" /> Add MikroTik
          </button>
        </div>
      </div>

      {/* Devices Table */}
      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#242a35] text-left text-xs text-slate-400 bg-slate-50/70 dark:bg-[#11151d]">
                <th className="py-3 px-4">Device</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">IP / SSH</th>
                <th className="py-3 px-4">Model & RouterOS</th>
                <th className="py-3 px-4">CPU / RAM</th>
                <th className="py-3 px-4">Uptime</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {devices.map((d) => {
                const isActive = activeDevice?.id === d.id;
                return (
                  <tr
                    key={d.id}
                    className={`transition ${isActive ? 'bg-[#006fff]/5' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}`}
                  >
                    <td className="py-3 px-4">
                      <button onClick={() => onSelectDevice(d)} className="flex items-center gap-3 text-left">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                          d.role === 'gateway'
                            ? 'bg-[#006fff]/15 text-[#006fff]'
                            : d.role === 'ap'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-indigo-500/15 text-indigo-400'
                        }`}>
                          {d.role === 'gateway' ? <Server className="w-4 h-4" /> : d.role === 'ap' ? <Wifi className="w-4 h-4" /> : <Router className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="font-semibold flex items-center gap-2">
                            {d.name}
                            {isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#006fff] text-white">ACTIVE</span>}
                          </div>
                          <div className="text-xs text-slate-400">{d.site || 'Default Site'} • {d.role}</div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        d.status === 'online'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : d.status === 'offline'
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-slate-500/15 text-slate-400'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${d.status === 'online' ? 'bg-emerald-400' : d.status === 'offline' ? 'bg-rose-400' : 'bg-slate-400'}`} />
                        {d.status || 'unknown'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{d.host}:{d.port}</td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium">{d.board || 'MikroTik RB'}</div>
                      <div className="text-[11px] font-mono text-slate-400">{d.version || '-'}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">
                      {d.cpuLoad !== undefined ? `${d.cpuLoad}% / ${d.memUsedPct ?? 0}%` : '-'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{d.uptime || '-'}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => onSelectDevice(d)} className="unifi-btn-secondary py-1 px-2.5 text-xs">
                          Manage
                        </button>
                        <button
                          onClick={() => setEditDev({
                            id: d.id,
                            name: d.name || '',
                            host: d.host || '',
                            port: d.port || 22,
                            username: d.username || 'ukdw',
                            password: '',
                            role: d.role || 'router',
                            site: d.site || 'Default Site',
                          })}
                          title="Edit Device (Name, IP, Port, Credentials)"
                          className="unifi-btn-secondary p-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                        </button>
                        <button onClick={() => handleProbe(d.id)} title="Test / Refresh SSH" className="unifi-btn-secondary p-1.5">
                          <RefreshCw className={`w-3.5 h-3.5 ${probingId === d.id ? 'animate-spin' : ''}`} />
                        </button>
                        <button onClick={() => handleExport(d)} title="Export Backup .rsc" className="unifi-btn-secondary p-1.5">
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleReboot(d)} title="Reboot" className="unifi-btn-secondary p-1.5">
                          <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                        </button>
                        <button onClick={() => handleDelete(d)} title="Delete" className="unifi-btn-danger p-1.5">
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
      </div>

      {/* Edit Device Modal */}
      {editDev && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleEditSubmit} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit MikroTik Device</h3>
              <button type="button" onClick={() => setEditDev(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-slate-400 block mb-1">Device Name <span className="text-rose-500">*</span></label>
                <input className="unifi-input" required value={editDev.name} onChange={(e) => setEditDev({ ...editDev, name: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Host / IP Address <span className="text-rose-500">*</span></label>
                <input className="unifi-input font-mono" required value={editDev.host} onChange={(e) => setEditDev({ ...editDev, host: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Port</label>
                <input className="unifi-input font-mono" type="number" value={editDev.port} onChange={(e) => setEditDev({ ...editDev, port: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Username</label>
                <input className="unifi-input" required value={editDev.username} onChange={(e) => setEditDev({ ...editDev, username: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Password <span className="text-[10px]">(Kosong = tetap)</span></label>
                <input className="unifi-input" type="password" placeholder="••••••" value={editDev.password} onChange={(e) => setEditDev({ ...editDev, password: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Role</label>
                <select className="unifi-input" value={editDev.role} onChange={(e) => setEditDev({ ...editDev, role: e.target.value })}>
                  <option value="gateway">Gateway</option>
                  <option value="router">Router</option>
                  <option value="ap">Access Point</option>
                  <option value="switch">Switch</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Site</label>
                <input className="unifi-input" value={editDev.site} onChange={(e) => setEditDev({ ...editDev, site: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditDev(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Device Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAdd} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Adopt / Add MikroTik Device</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-slate-400 block mb-1">Device Name</label>
                <input className="unifi-input" placeholder="e.g. R1-Pusat / CCR2004" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Host / IP Address</label>
                <input className="unifi-input font-mono" required placeholder="192.168.10.41" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Port</label>
                <input className="unifi-input font-mono" type="number" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Username</label>
                <input className="unifi-input" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">SSH Password</label>
                <input className="unifi-input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Role</label>
                <select className="unifi-input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="gateway">Gateway / Core Router</option>
                  <option value="router">Router / Lab RB</option>
                  <option value="ap">Access Point (CAP)</option>
                  <option value="switch">Switch (CRS)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Site</label>
                <input className="unifi-input" value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary">Connect & Adopt</button>
            </div>
          </form>
        </div>
      )}

      {/* Discover & Adopt Modal (MNDP) */}
      {showDiscover && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="unifi-card w-full max-w-3xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">MNDP Neighbor Discovery (UniFi Adopt)</h3>
                <p className="text-xs text-slate-400">Perangkat MikroTik yang terdeteksi dari {activeDevice?.name}</p>
              </div>
              <button onClick={() => setShowDiscover(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35]">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Adopt Username</label>
                <input className="unifi-input py-1.5 text-xs" value={adoptCreds.username} onChange={(e) => setAdoptCreds({ ...adoptCreds, username: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Adopt Password</label>
                <input className="unifi-input py-1.5 text-xs" type="password" value={adoptCreds.password} onChange={(e) => setAdoptCreds({ ...adoptCreds, password: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">SSH Port</label>
                <input className="unifi-input py-1.5 text-xs font-mono" type="number" value={adoptCreds.port} onChange={(e) => setAdoptCreds({ ...adoptCreds, port: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Default Role</label>
                <select className="unifi-input py-1.5 text-xs" value={adoptCreds.role} onChange={(e) => setAdoptCreds({ ...adoptCreds, role: e.target.value })}>
                  <option value="router">Router / Lab RB</option>
                  <option value="ap">Access Point (CAP)</option>
                  <option value="switch">Switch</option>
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-[#242a35] rounded-xl">
              {discovering ? (
                <div className="p-8 text-center text-sm text-slate-400">Scanning MNDP neighbors...</div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50 dark:bg-[#11151d] text-left text-slate-400">
                      <th className="p-2.5 w-8"></th>
                      <th className="p-2.5">Identity</th>
                      <th className="p-2.5">IP Address</th>
                      <th className="p-2.5">Board</th>
                      <th className="p-2.5">Version</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                    {discovered.map((d, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                        <td className="p-2.5">
                          {d.ip && !d.adopted && (
                            <input
                              type="checkbox"
                              checked={!!selectedIps[d.ip]}
                              onChange={(e) => setSelectedIps({ ...selectedIps, [d.ip]: e.target.checked })}
                              className="rounded border-slate-600 text-[#006fff]"
                            />
                          )}
                        </td>
                        <td className="p-2.5 font-semibold">{d.identity}</td>
                        <td className="p-2.5 font-mono">{d.ip || <span className="text-slate-500">No IP (L2 only)</span>}</td>
                        <td className="p-2.5">{d.board}</td>
                        <td className="p-2.5 font-mono text-slate-400">{(d.version || '').split(' ')[0]}</td>
                        <td className="p-2.5">
                          {d.adopted ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400"><CheckCircle2 className="w-3.5 h-3.5" /> Adopted</span>
                          ) : d.ip ? (
                            <span className="text-amber-400">Ready to Adopt</span>
                          ) : (
                            <span className="text-slate-500">MAC only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-between items-center pt-2">
              <span className="text-xs text-slate-400">
                {Object.values(selectedIps).filter(Boolean).length} perangkat dipilih
              </span>
              <div className="flex gap-2">
                <button onClick={() => setShowDiscover(false)} className="unifi-btn-secondary">Close</button>
                <button onClick={handleAdopt} disabled={adopting} className="unifi-btn-primary">
                  <Check className="w-4 h-4" /> {adopting ? 'Adopting...' : 'Adopt Selected'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
