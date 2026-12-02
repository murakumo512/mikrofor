import React, { useEffect, useState } from 'react';
import {
  Plus, Trash2, Layers, MapPin, Server, Clock, ShieldCheck, X, Search
} from 'lucide-react';
import { api } from '../api';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export default function FortiObjectsPage({ device, initialSection = 'addresses', onNotify }) {
  const [section, setSection] = useState(initialSection);
  const [objs, setObjs] = useState({ zones: [], addresses: [], services: [], schedules: [], profiles: [], appCatalog: [] });
  const [ifaces, setIfaces] = useState([]);
  const [search, setSearch] = useState('');
  const [addrTypeFilter, setAddrTypeFilter] = useState('all'); // 'all' | 'subnet' | 'fqdn'
  const [profAppSearch, setProfAppSearch] = useState('');
  const [modal, setModal] = useState(null); // 'zone' | 'address' | 'service' | 'schedule' | 'profile'
  const [form, setForm] = useState({});

  useEffect(() => { setSection(initialSection); }, [initialSection]);

  const load = async () => {
    try {
      const o = await api(`/forti/objects?deviceId=${encodeURIComponent(device?.id || '')}`);
      setObjs(o);
      if (device) {
        const res = await api(`/devices/${device.id}/interfaces`).catch(() => ({ interfaces: [] }));
        setIfaces(res.interfaces || []);
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const saveObject = async (collection, payload) => {
    try {
      const enriched = { ...payload };
      if (collection === 'zones') enriched.deviceId = device?.id || 'global';
      if (collection === 'addresses') {
        enriched.deviceId = payload.type === 'fqdn' ? 'global' : (device?.id || 'global');
      }
      await api(`/forti/objects/${collection}`, { method: 'POST', body: enriched });
      onNotify?.(`Object "${payload.name}" disimpan`, 'success');
      setModal(null);
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const deleteObj = async (collection, id, name) => {
    if (!confirm(`Hapus object "${name}"?`)) return;
    try {
      await api(`/forti/objects/${collection}/${id}`, { method: 'DELETE' });
      onNotify?.(`Object "${name}" dihapus`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
          {[
            { id: 'addresses', label: 'Addresses & Zones', icon: MapPin },
            { id: 'services', label: 'Services', icon: Server },
            { id: 'schedules', label: 'Schedules (Time)', icon: Clock },
            { id: 'profiles', label: 'Security Profiles', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  section === t.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
        <div className="relative w-56">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="unifi-input pl-8 py-1.5 text-xs" placeholder="Search objects..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {/* 1. ADDRESSES & ZONES */}
      {section === 'addresses' && (
        <div className="space-y-5">
          {/* Zones */}
          <div className="unifi-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" /> Interface Zones ({objs.zones.length})
              </div>
              <button
                onClick={() => { setForm({ name: '', interfaces: [], comment: '' }); setModal('zone'); }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Create Zone
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4">
              {objs.zones.map((z) => (
                <div key={z.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] flex flex-col justify-between gap-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-sm text-emerald-400">{z.name}</div>
                      <div className="text-[11px] text-slate-400">{z.comment || 'Zone'}</div>
                    </div>
                    <button onClick={() => deleteObj('zones', z.id, z.name)} className="text-rose-400 hover:text-rose-300">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(z.interfaces || []).map((i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-slate-200 dark:bg-[#1b2230] text-[10px] font-mono">{i}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Address Objects */}
          <div className="unifi-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="font-semibold text-sm">Address & FQDN Objects ({objs.addresses.length})</div>
                <div className="inline-flex rounded-md bg-slate-100 dark:bg-[#10141b] p-0.5 border border-slate-200 dark:border-[#242a35] text-[11px]">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'subnet', label: 'IP / Subnet' },
                    { id: 'fqdn', label: 'FQDN' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setAddrTypeFilter(f.id)}
                      className={`px-2 py-0.5 rounded transition ${addrTypeFilter === f.id ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setForm({ name: '', type: 'fqdn', value: '', zone: 'ZONE-WAN', comment: '' }); setModal('address'); }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Create FQDN
                </button>
                <button
                  onClick={() => { setForm({ name: '', type: 'subnet', value: '', zone: 'any', comment: '' }); setModal('address'); }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Address
                </button>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">IP / Subnet / FQDN</th>
                  <th className="py-2.5 px-4">Zone</th>
                  <th className="py-2.5 px-4">Comment</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {objs.addresses
                  .filter((a) => {
                    if (addrTypeFilter === 'fqdn' && a.type !== 'fqdn') return false;
                    if (addrTypeFilter === 'subnet' && a.type === 'fqdn') return false;
                    if (!search) return true;
                    return a.name.toLowerCase().includes(search.toLowerCase()) || a.value.toLowerCase().includes(search.toLowerCase());
                  })
                  .map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                      <td className="py-2.5 px-4 font-semibold">{a.name}</td>
                      <td className="py-2.5 px-4 uppercase font-mono text-[10px] text-cyan-400">{a.type}</td>
                      <td className="py-2.5 px-4 font-mono">{a.value}</td>
                      <td className="py-2.5 px-4 text-slate-400">{a.zone || 'any'}</td>
                      <td className="py-2.5 px-4 text-slate-400">{a.comment || '-'}</td>
                      <td className="py-2.5 px-4 text-right">
                        {!a.builtin && (
                          <button onClick={() => deleteObj('addresses', a.id, a.name)} className="unifi-btn-danger py-1 px-2">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. SERVICES (Exact FortiGate Service Table) */}
      {section === 'services' && (
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
            <div className="font-semibold text-sm">Service Objects ({objs.services.length})</div>
            <button
              onClick={() => { setForm({ name: '', category: 'Custom', protocol: 'tcp', dstPort: '', comment: '' }); setModal('service'); }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Service
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-2.5 px-4">Name</th>
                <th className="py-2.5 px-4">Details</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Protocol</th>
                <th className="py-2.5 px-4">Comment</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {objs.services
                .filter((s) => !search || s.name.toLowerCase().includes(search.toLowerCase()) || (s.dstPort || '').includes(search))
                .map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                    <td className="py-2.5 px-4 font-semibold">{s.name}</td>
                    <td className="py-2.5 px-4 font-mono text-emerald-400">
                      {s.protocol === 'any' ? 'ALL' : `${s.protocol.toUpperCase()}${s.dstPort ? `/${s.dstPort}` : ''}`}
                    </td>
                    <td className="py-2.5 px-4 text-slate-400">{s.category}</td>
                    <td className="py-2.5 px-4 font-mono uppercase">{s.protocol}</td>
                    <td className="py-2.5 px-4 text-slate-400">{s.comment || '-'}</td>
                    <td className="py-2.5 px-4 text-right">
                      {!s.builtin && (
                        <button onClick={() => deleteObj('services', s.id, s.name)} className="unifi-btn-danger py-1 px-2">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. SCHEDULES (Policy Time Templates: Jam Berapa Sampai Jam Berapa) */}
      {section === 'schedules' && (
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
            <div>
              <div className="font-semibold text-sm">Schedules / Time Policy Templates ({objs.schedules.length})</div>
              <div className="text-[11px] text-slate-400">Atur rentang jam & hari agar policy otomatis aktif hanya di waktu tertentu</div>
            </div>
            <button
              onClick={() => {
                setForm({ name: '', startTime: '08:00:00', endTime: '17:00:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], comment: '' });
                setModal('schedule');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Create Schedule
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-2.5 px-4">Schedule Name</th>
                <th className="py-2.5 px-4">Time Window</th>
                <th className="py-2.5 px-4">Active Days</th>
                <th className="py-2.5 px-4">Comment</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {objs.schedules.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                  <td className="py-2.5 px-4 font-semibold flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-amber-400" /> {s.name}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-emerald-400">{s.startTime} — {s.endTime}</td>
                  <td className="py-2.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      {(s.days || []).map((d) => (
                        <span key={d} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#222733] uppercase text-[10px] font-mono">{d}</span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-400">{s.comment || '-'}</td>
                  <td className="py-2.5 px-4 text-right">
                    {!s.builtin && (
                      <button onClick={() => deleteObj('schedules', s.id, s.name)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. SECURITY PROFILES (APP CONTROL & WEB FILTER) */}
      {section === 'profiles' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-sm">Security Profiles (App Control & Web Filter)</div>
              <div className="text-xs text-slate-400">Profile reusable yang bisa ditempel ke Firewall Policy mana saja</div>
            </div>
            <button
              onClick={() => { setForm({ name: '', type: 'app', apps: [], customDomainsText: '', comment: '' }); setModal('profile'); }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Create Security Profile
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {objs.profiles.map((p) => (
              <div key={p.id} className="unifi-card p-4 space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase text-white ${p.type === 'app' ? 'bg-emerald-600' : 'bg-cyan-600'}`}>
                        {p.type}
                      </span>
                      <span className="font-bold text-sm">{p.name}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">{p.comment}</div>
                  </div>
                  <button onClick={() => deleteObj('profiles', p.id, p.name)} className="unifi-btn-danger p-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {(p.apps || []).map((a) => (
                    <span key={a} className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 text-[10px] font-mono">{a}</span>
                  ))}
                  {(p.customDomains || []).map((d) => (
                    <span key={d} className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-[10px] font-mono">{d}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODALS */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (modal === 'zone') saveObject('zones', form);
              if (modal === 'address') saveObject('addresses', form);
              if (modal === 'service') saveObject('services', form);
              if (modal === 'schedule') saveObject('schedules', form);
              if (modal === 'profile') {
                const customDomains = String(form.customDomainsText || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
                saveObject('profiles', { ...form, customDomains });
              }
            }}
            className="unifi-card w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3 bg-emerald-700 text-white font-bold text-sm flex justify-between items-center">
              <span className="capitalize">Create New {modal}</span>
              <button type="button" onClick={() => setModal(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Name</label>
                <input className="unifi-input" required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>

              {modal === 'zone' && (
                <div>
                  <label className="text-slate-400 block mb-1">Member Interfaces</label>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140]">
                    {ifaces.map((i) => {
                      const sel = (form.interfaces || []).includes(i.name);
                      return (
                        <button
                          type="button"
                          key={i.name}
                          onClick={() => {
                            const cur = form.interfaces || [];
                            setForm({ ...form, interfaces: sel ? cur.filter((x) => x !== i.name) : [...cur, i.name] });
                          }}
                          className={`px-2 py-1 rounded text-[11px] border ${sel ? 'bg-emerald-600/20 border-emerald-500 text-emerald-400' : 'border-slate-700 text-slate-400'}`}
                        >
                          {i.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {modal === 'address' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-400 block mb-1">Type</label>
                      <select className="unifi-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                        <option value="subnet">Subnet / CIDR</option>
                        <option value="ip">Single IP</option>
                        <option value="range">IP Range</option>
                        <option value="fqdn">FQDN / Domain</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">Zone</label>
                      <select className="unifi-input" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })}>
                        <option value="any">any</option>
                        {objs.zones.map((z) => <option key={z.id} value={z.name}>{z.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Value (e.g. 192.168.10.0/24 atau 192.168.10.10-192.168.10.50 atau youtube.com)</label>
                    <input className="unifi-input font-mono" required value={form.value || ''} onChange={(e) => setForm({ ...form, value: e.target.value })} />
                  </div>
                </>
              )}

              {modal === 'service' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1">Category</label>
                    <input className="unifi-input" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Protocol</label>
                    <select className="unifi-input" value={form.protocol} onChange={(e) => setForm({ ...form, protocol: e.target.value })}>
                      <option value="tcp">TCP</option>
                      <option value="udp">UDP</option>
                      <option value="icmp">ICMP</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Dst Port(s)</label>
                    <input className="unifi-input font-mono" placeholder="8080,8443" value={form.dstPort || ''} onChange={(e) => setForm({ ...form, dstPort: e.target.value })} />
                  </div>
                </div>
              )}

              {modal === 'schedule' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-400 block mb-1">Start Time (HH:MM:SS)</label>
                      <input className="unifi-input font-mono" required value={form.startTime || ''} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">End Time (HH:MM:SS)</label>
                      <input className="unifi-input font-mono" required value={form.endTime || ''} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                    </div>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Days of Week</label>
                    <div className="flex flex-wrap gap-1.5">
                      {DAYS.map((d) => {
                        const sel = (form.days || []).includes(d);
                        return (
                          <button
                            type="button"
                            key={d}
                            onClick={() => {
                              const cur = form.days || [];
                              setForm({ ...form, days: sel ? cur.filter((x) => x !== d) : [...cur, d] });
                            }}
                            className={`px-2.5 py-1 rounded uppercase font-mono text-[11px] border ${sel ? 'bg-emerald-600 text-white border-emerald-500' : 'border-slate-700 text-slate-400'}`}
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {modal === 'profile' && (
                <>
                  <div>
                    <label className="text-slate-400 block mb-1">Profile Type</label>
                    <select className="unifi-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                      <option value="app">Application Control (APP)</option>
                      <option value="web">Web Filter (WEB)</option>
                    </select>
                  </div>
                  {form.type === 'app' && (
                    <div className="space-y-1.5">
                      <label className="text-slate-400 block">Select Applications to Block (1-by-1)</label>
                      <input
                        className="unifi-input py-1 text-xs"
                        placeholder="Search application (YouTube, TikTok, Roblox...)"
                        value={profAppSearch}
                        onChange={(e) => setProfAppSearch(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140]">
                        {(objs.appCatalog || [])
                          .filter((a) => !profAppSearch || a.name.toLowerCase().includes(profAppSearch.toLowerCase()) || a.category.toLowerCase().includes(profAppSearch.toLowerCase()))
                          .map((a) => {
                            const sel = (form.apps || []).includes(a.id);
                            return (
                              <button
                                type="button"
                                key={a.id}
                                onClick={() => {
                                  const cur = form.apps || [];
                                  setForm({ ...form, apps: sel ? cur.filter((x) => x !== a.id) : [...cur, a.id] });
                                }}
                                className={`px-2 py-1 rounded text-[11px] border ${sel ? 'bg-rose-500/20 border-rose-500 text-rose-400' : 'border-slate-700 text-slate-400'}`}
                              >
                                {sel ? '✓ ' : '+ '}{a.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                  <div>
                    <label className="text-slate-400 block mb-1">Custom Domains (comma separated)</label>
                    <input className="unifi-input font-mono" placeholder="shopee.co.id, tiktok.com" value={form.customDomainsText || ''} onChange={(e) => setForm({ ...form, customDomainsText: e.target.value })} />
                  </div>
                </>
              )}

              <div>
                <label className="text-slate-400 block mb-1">Comment</label>
                <input className="unifi-input" value={form.comment || ''} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-[#242a35] flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white">Save Object</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
