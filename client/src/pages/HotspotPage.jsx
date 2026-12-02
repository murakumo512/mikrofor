import React, { useEffect, useState } from 'react';
import {
  Ticket, RefreshCw, Users, Activity, Gauge, Server, Plus, Trash2, Power,
  UserX, Clock, Printer, Pencil, Save, X, Zap
} from 'lucide-react';
import { api, formatBytes } from '../api';

export default function HotspotPage({ device, onNotify }) {
  const [data, setData] = useState({ servers: [], profiles: [], users: [], active: [], interfaces: [], pools: [] });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('sessions'); // 'sessions' | 'users' | 'profiles' | 'servers'
  const [userMode, setUserMode] = useState('batch'); // 'batch' | 'single'
  const [printedVouchers, setPrintedVouchers] = useState(null);
  const [editUserModal, setEditUserModal] = useState(null);

  const [userForm, setUserForm] = useState({
    username: '',
    password: '',
    prefix: 'WRN-',
    count: 5,
    profile: 'default',
    limitUptime: '1h',
    limitBytes: '',
    comment: '',
  });

  const [profForm, setProfForm] = useState({
    originalName: '',
    name: '',
    rateLimit: '5M/10M',
    sharedUsers: 1,
    sessionTimeout: '1h',
    idleTimeout: '15m',
    price: '5000',
  });

  const [srvForm, setSrvForm] = useState({
    name: 'hotspot1',
    interface: '',
    addressPool: '',
    dnsName: 'hotspot.local',
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/hotspot`);
      setData({
        servers: res.servers || [],
        profiles: res.profiles || [],
        users: res.users || [],
        active: res.active || [],
        interfaces: res.interfaces || [],
        pools: res.pools || [],
      });
      if (!srvForm.interface && res.interfaces?.length) {
        setSrvForm((s) => ({ ...s, interface: res.interfaces[0].name }));
      }
      if (res.profiles?.length && !res.profiles.some((p) => p.name === userForm.profile)) {
        setUserForm((u) => ({ ...u, profile: res.profiles[0].name }));
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const submitUsers = async (e) => {
    e.preventDefault();
    try {
      const res = await api(`/devices/${device.id}/hotspot/users`, {
        method: 'POST',
        body: { ...userForm, mode: userMode },
      });
      onNotify?.(`${res.created?.length || 1} voucher/user Hotspot berhasil dibuat!`, 'success');
      if (userMode === 'batch' && res.created?.length) {
        setPrintedVouchers(res.created);
      }
      setUserForm((u) => ({ ...u, username: '', password: '' }));
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const topupUser = async (u, addUptime, resetCounters = false) => {
    try {
      await api(`/devices/${device.id}/hotspot/users/topup`, {
        method: 'POST',
        body: {
          name: u.name,
          currentLimitUptime: u['limit-uptime'] || '',
          addUptime,
          resetCounters,
        },
      });
      onNotify?.(
        resetCounters ? `Counter user ${u.name} di-reset` : `Waktu user ${u.name} ditambah +${addUptime}`,
        'success'
      );
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleUser = async (u) => {
    try {
      await api(`/devices/${device.id}/hotspot/users/toggle`, {
        method: 'PUT',
        body: { name: u.name, disabled: !u.disabled },
      });
      onNotify?.(`User ${u.name} ${u.disabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEditUser = async (e) => {
    e.preventDefault();
    if (!editUserModal) return;
    try {
      await api(`/devices/${device.id}/hotspot/users`, { method: 'PUT', body: editUserModal });
      onNotify?.(`User "${editUserModal.name}" diperbarui`, 'success');
      setEditUserModal(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteUser = async (u) => {
    if (!confirm(`Hapus user/voucher "${u.name}"?`)) return;
    try {
      await api(`/devices/${device.id}/hotspot/users`, { method: 'DELETE', body: { name: u.name } });
      onNotify?.(`User ${u.name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const kickSession = async (a) => {
    if (!confirm(`Putuskan sesi aktif "${a.user}" (${a.address})?`)) return;
    try {
      await api(`/devices/${device.id}/hotspot/kick`, {
        method: 'POST',
        body: { user: a.user, address: a.address },
      });
      onNotify?.(`Sesi ${a.user} diputuskan`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const submitProfile = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/hotspot/profile`, { method: 'POST', body: profForm });
      onNotify?.(`Paket "${profForm.name}" berhasil disimpan`, 'success');
      setProfForm({ originalName: '', name: '', rateLimit: '5M/10M', sharedUsers: 1, sessionTimeout: '1h', idleTimeout: '15m', price: '5000' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteProfile = async (p) => {
    if (!confirm(`Hapus paket "${p.name}"?`)) return;
    try {
      await api(`/devices/${device.id}/hotspot/profile`, { method: 'DELETE', body: { name: p.name } });
      onNotify?.(`Paket ${p.name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const submitServer = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/hotspot/server`, { method: 'POST', body: srvForm });
      onNotify?.(`Hotspot Server "${srvForm.name}" berhasil dibuat`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Hotspot, Billing Warnet & Session Manager</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Kelola paket bandwidth & harga, generate voucher billing, batas waktu/kuota, top-up sesi, dan pantau user online.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="unifi-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Online Sessions</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-1">{data.active.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">User sedang aktif</div>
        </div>
        <div className="unifi-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Users & Vouchers</span>
            <Ticket className="w-4 h-4 text-[#006fff]" />
          </div>
          <div className="text-2xl font-bold mt-1">{data.users.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Terdaftar di MikroTik</div>
        </div>
        <div className="unifi-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Paket / Profiles</span>
            <Gauge className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-1">{data.profiles.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Rate limit & durasi</div>
        </div>
        <div className="unifi-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hotspot Servers</span>
            <Server className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold mt-1">{data.servers.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Interface portal aktif</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
        {[
          { id: 'sessions', label: `Active Sessions (${data.active.length})`, icon: Activity },
          { id: 'users', label: `Kasir / Vouchers (${data.users.length})`, icon: Ticket },
          { id: 'profiles', label: `Paket & Speed Limit (${data.profiles.length})`, icon: Gauge },
          { id: 'servers', label: `Hotspot Servers (${data.servers.length})`, icon: Server },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition inline-flex items-center gap-1.5 ${
                tab === t.id ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ACTIVE SESSIONS */}
      {tab === 'sessions' && (
        <div className="unifi-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                  <th className="py-3 px-4">User / Voucher</th>
                  <th className="py-3 px-4">IP / MAC Address</th>
                  <th className="py-3 px-4">Uptime</th>
                  <th className="py-3 px-4">Sisa Waktu</th>
                  <th className="py-3 px-4">Pemakaian (RX / TX)</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.active.map((a, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                    <td className="py-2.5 px-4 font-semibold">{a.user}</td>
                    <td className="py-2.5 px-4 font-mono">
                      <div>{a.address}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">{a['mac-address']}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-600 dark:text-emerald-400">{a.uptime || '0s'}</td>
                    <td className="py-2.5 px-4 font-mono font-bold text-amber-600 dark:text-amber-400">
                      {a['session-time-left'] || 'Unlimited'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      ↓ {formatBytes(a['bytes-in'])} · ↑ {formatBytes(a['bytes-out'])}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button onClick={() => kickSession(a)} className="unifi-btn-danger py-1 px-2.5 text-[11px]">
                        <UserX className="w-3.5 h-3.5" /> Kick
                      </button>
                    </td>
                  </tr>
                ))}
                {data.active.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">Belum ada user yang sedang login ke Hotspot.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & VOUCHERS (KASIR WARNET) */}
      {tab === 'users' && (
        <div className="space-y-4">
          <form onSubmit={submitUsers} className="unifi-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Ticket className="w-4 h-4 text-[#006fff]" /> Kasir Voucher & User Hotspot
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#11151d] p-0.5 border border-slate-200 dark:border-[#242a35] text-xs">
                <button type="button" onClick={() => setUserMode('batch')} className={`px-3 py-1 rounded-md font-medium ${userMode === 'batch' ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'}`}>
                  Generate Batch Voucher
                </button>
                <button type="button" onClick={() => setUserMode('single')} className={`px-3 py-1 rounded-md font-medium ${userMode === 'single' ? 'bg-[#006fff] text-white' : 'text-slate-600 dark:text-slate-400'}`}>
                  Buat 1 User Manual
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
              {userMode === 'batch' ? (
                <>
                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Prefix Kode</label>
                    <input className="unifi-input font-mono" value={userForm.prefix} onChange={(e) => setUserForm({ ...userForm, prefix: e.target.value })} placeholder="WRN-" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Jumlah <span className="text-rose-500">*</span></label>
                    <input className="unifi-input font-mono" type="number" min={1} max={50} required value={userForm.count} onChange={(e) => setUserForm({ ...userForm, count: e.target.value })} />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Username <span className="text-rose-500">*</span></label>
                    <input className="unifi-input font-mono" required value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} placeholder="bilik-01" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Password</label>
                    <input className="unifi-input font-mono" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} placeholder="(Opsional)" />
                  </div>
                </>
              )}

              <div>
                <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Paket / Profile</label>
                <select className="unifi-input text-xs" value={userForm.profile} onChange={(e) => setUserForm({ ...userForm, profile: e.target.value })}>
                  {data.profiles.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} {p['rate-limit'] ? `(${p['rate-limit']})` : ''} {p.comment ? `- ${p.comment}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Batas Waktu (Time Limit)</label>
                <input className="unifi-input font-mono" value={userForm.limitUptime} onChange={(e) => setUserForm({ ...userForm, limitUptime: e.target.value })} placeholder="1h, 3h, 1d (kosong=unlim)" />
              </div>
              <div>
                <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Batas Kuota (Opsional)</label>
                <input className="unifi-input font-mono" value={userForm.limitBytes} onChange={(e) => setUserForm({ ...userForm, limitBytes: e.target.value })} placeholder="2G, 500M" />
              </div>
              <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
                <Plus className="w-4 h-4" /> {userMode === 'batch' ? 'Generate' : 'Buat User'}
              </button>
            </div>
          </form>

          <div className="unifi-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                    <th className="py-2.5 px-4">Username / Kode</th>
                    <th className="py-2.5 px-4">Paket</th>
                    <th className="py-2.5 px-4">Limit Waktu / Terpakai</th>
                    <th className="py-2.5 px-4">Kuota / Terpakai</th>
                    <th className="py-2.5 px-4 text-right">Billing Top-Up & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                  {data.users.map((u, idx) => (
                    <tr key={idx} className={u.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                      <td className="py-2.5 px-4 font-mono font-bold">
                        {u.name}
                        {u.password && u.password !== u.name && <span className="text-[10px] font-normal text-slate-400 ml-1">({u.password})</span>}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 font-medium">{u.profile || 'default'}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        <span className="font-semibold text-amber-600 dark:text-amber-400">{u['limit-uptime'] || 'Unlimited'}</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">({u.uptime || '0s'} used)</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {u['limit-bytes-total'] ? formatBytes(u['limit-bytes-total']) : 'Unlim'} · {formatBytes((Number(u['bytes-in'] || 0) + Number(u['bytes-out'] || 0)))}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          <button
                            onClick={() => setEditUserModal({
                              originalName: u.name,
                              name: u.name,
                              password: u.password || '',
                              profile: u.profile || 'default',
                              limitUptime: u['limit-uptime'] || '',
                              limitBytes: u['limit-bytes-total'] || '',
                              comment: u.comment || '',
                              disabled: !!u.disabled,
                            })}
                            className="unifi-btn-secondary py-1 px-2 text-[10px]"
                            title="Edit User"
                          >
                            <Pencil className="w-3 h-3 text-[#006fff]" />
                          </button>
                          <button onClick={() => topupUser(u, '1h')} className="unifi-btn-secondary py-1 px-2 text-[10px]" title="Tambah +1 Jam">
                            <Clock className="w-3 h-3 text-emerald-500" /> +1h
                          </button>
                          <button onClick={() => topupUser(u, '3h')} className="unifi-btn-secondary py-1 px-2 text-[10px]" title="Tambah +3 Jam">
                            +3h
                          </button>
                          <button onClick={() => topupUser(u, '', true)} className="unifi-btn-secondary py-1 px-2 text-[10px]" title="Reset Counter Pemakaian">
                            <Zap className="w-3 h-3 text-amber-500" /> Reset
                          </button>
                          <button onClick={() => toggleUser(u)} className="unifi-btn-secondary py-1 px-2 text-[10px]">
                            <Power className={`w-3 h-3 ${u.disabled ? 'text-emerald-500' : 'text-amber-500'}`} />
                          </button>
                          <button onClick={() => deleteUser(u)} className="unifi-btn-danger py-1 px-2">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {data.users.length === 0 && (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">Belum ada user/voucher Hotspot.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PAKET & SPEED LIMIT (USER PROFILES) */}
      {tab === 'profiles' && (
        <div className="space-y-4">
          <form onSubmit={submitProfile} className="unifi-card p-5 grid grid-cols-1 md:grid-cols-7 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Nama Paket <span className="text-rose-500">*</span></label>
              <input className="unifi-input" required placeholder="Paket-1-Jam" value={profForm.name} onChange={(e) => setProfForm({ ...profForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Speed Limit (Up/Down)</label>
              <input className="unifi-input font-mono" placeholder="5M/10M" value={profForm.rateLimit} onChange={(e) => setProfForm({ ...profForm, rateLimit: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Shared Users</label>
              <input className="unifi-input font-mono" type="number" min={1} value={profForm.sharedUsers} onChange={(e) => setProfForm({ ...profForm, sharedUsers: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Session Timeout</label>
              <input className="unifi-input font-mono" placeholder="1h" value={profForm.sessionTimeout} onChange={(e) => setProfForm({ ...profForm, sessionTimeout: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Idle Timeout</label>
              <input className="unifi-input font-mono" placeholder="15m" value={profForm.idleTimeout} onChange={(e) => setProfForm({ ...profForm, idleTimeout: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Harga (Rp)</label>
              <input className="unifi-input font-mono" placeholder="5000" value={profForm.price} onChange={(e) => setProfForm({ ...profForm, price: e.target.value })} />
            </div>
            <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
              <Save className="w-3.5 h-3.5" /> {profForm.originalName ? 'Update' : 'Simpan'}
            </button>
          </form>

          <div className="unifi-card overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                  <th className="py-2.5 px-4">Nama Paket</th>
                  <th className="py-2.5 px-4">Rate Limit (Tx/Rx)</th>
                  <th className="py-2.5 px-4">Shared Devices</th>
                  <th className="py-2.5 px-4">Session / Idle</th>
                  <th className="py-2.5 px-4">Harga / Comment</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.profiles.map((p, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-4 font-semibold">{p.name}</td>
                    <td className="py-2.5 px-4 font-mono text-emerald-600 dark:text-emerald-400">{p['rate-limit'] || 'Unlimited'}</td>
                    <td className="py-2.5 px-4 font-mono">{p['shared-users'] || 1} device</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{p['session-timeout'] || 'none'} / {p['idle-timeout'] || 'none'}</td>
                    <td className="py-2.5 px-4 font-semibold text-amber-600 dark:text-amber-400">{p.comment || '-'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => setProfForm({
                            originalName: p.name,
                            name: p.name,
                            rateLimit: p['rate-limit'] || '',
                            sharedUsers: Number(p['shared-users'] || 1),
                            sessionTimeout: p['session-timeout'] === 'none' ? '' : (p['session-timeout'] || ''),
                            idleTimeout: p['idle-timeout'] === 'none' ? '' : (p['idle-timeout'] || ''),
                            price: (p.comment || '').replace(/^Rp\s*/i, ''),
                          })}
                          className="unifi-btn-secondary py-1 px-2"
                        >
                          <Pencil className="w-3 h-3 text-[#006fff]" />
                        </button>
                        {p.name !== 'default' && (
                          <button onClick={() => deleteProfile(p)} className="unifi-btn-danger py-1 px-2">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: HOTSPOT SERVERS */}
      {tab === 'servers' && (
        <div className="space-y-4">
          <form onSubmit={submitServer} className="unifi-card p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Server Name <span className="text-rose-500">*</span></label>
              <input className="unifi-input" required value={srvForm.name} onChange={(e) => setSrvForm({ ...srvForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Interface / VLAN / Bridge <span className="text-rose-500">*</span></label>
              <select className="unifi-input text-xs" value={srvForm.interface} onChange={(e) => setSrvForm({ ...srvForm, interface: e.target.value })}>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name} ({i.type})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Address Pool (Opsional)</label>
              <select className="unifi-input text-xs" value={srvForm.addressPool} onChange={(e) => setSrvForm({ ...srvForm, addressPool: e.target.value })}>
                <option value="">-- None / Existing DHCP --</option>
                {data.pools.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.ranges})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Login Portal DNS Name</label>
              <input className="unifi-input font-mono" value={srvForm.dnsName} onChange={(e) => setSrvForm({ ...srvForm, dnsName: e.target.value })} placeholder="hotspot.local" />
            </div>
            <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
              <Plus className="w-4 h-4" /> Pasang Hotspot
            </button>
          </form>

          <div className="unifi-card overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                  <th className="py-2.5 px-4">Server Name</th>
                  <th className="py-2.5 px-4">Interface</th>
                  <th className="py-2.5 px-4">Address Pool</th>
                  <th className="py-2.5 px-4">Profile</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {data.servers.map((s, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-4 font-semibold">{s.name}</td>
                    <td className="py-2.5 px-4 font-mono">{s.interface}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{s['address-pool'] || 'none'}</td>
                    <td className="py-2.5 px-4 font-mono">{s.profile}</td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.disabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                        {s.disabled ? 'DISABLED' : 'ACTIVE'}
                      </span>
                    </td>
                  </tr>
                ))}
                {data.servers.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">Belum ada Hotspot Server aktif di router ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Hotspot User Modal */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEditUser} className="unifi-card w-full max-w-md p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit Hotspot User: {editUserModal.originalName}</h3>
              <button type="button" onClick={() => setEditUserModal(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Username</label>
                <input className="unifi-input font-mono" required value={editUserModal.name} onChange={(e) => setEditUserModal({ ...editUserModal, name: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Password</label>
                <input className="unifi-input font-mono" value={editUserModal.password} onChange={(e) => setEditUserModal({ ...editUserModal, password: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Paket / Profile</label>
              <select className="unifi-input" value={editUserModal.profile} onChange={(e) => setEditUserModal({ ...editUserModal, profile: e.target.value })}>
                {data.profiles.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Limit Waktu</label>
                <input className="unifi-input font-mono" placeholder="1h, 3h" value={editUserModal.limitUptime} onChange={(e) => setEditUserModal({ ...editUserModal, limitUptime: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Limit Kuota</label>
                <input className="unifi-input font-mono" placeholder="2G" value={editUserModal.limitBytes} onChange={(e) => setEditUserModal({ ...editUserModal, limitBytes: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditUserModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Voucher Batch Modal */}
      {printedVouchers && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="unifi-card w-full max-w-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2"><Printer className="w-4 h-4 text-[#006fff]" /> Kartu Voucher Siap Cetak ({printedVouchers.length})</h3>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className="unifi-btn-primary py-1.5 px-3 text-xs">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button type="button" onClick={() => setPrintedVouchers(null)} className="unifi-btn-secondary py-1.5 px-3 text-xs">
                  <X className="w-3.5 h-3.5" /> Tutup
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {printedVouchers.map((v, idx) => (
                <div key={idx} className="p-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-center space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">WiFi Voucher</div>
                  <div className="font-mono font-bold text-base text-[#006fff]">{v.username}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">Paket: {v.profile}</div>
                  {v.limitUptime && <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">Durasi: {v.limitUptime}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
