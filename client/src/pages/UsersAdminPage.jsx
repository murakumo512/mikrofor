import React, { useEffect, useState } from 'react';
import { ShieldCheck, Plus, Trash2, Pencil, Save, RefreshCw, Users } from 'lucide-react';
import { api } from '../api';

const ROLES = [
  { id: 'superadmin', label: 'Superadmin (All Sites + Manage Users)' },
  { id: 'site_admin', label: 'Site Admin (Full Control pada Site Terpilih)' },
  { id: 'operator', label: 'Operator (Operasional & Billing pada Site Terpilih)' },
  { id: 'viewer', label: 'Viewer (Read-Only Monitoring pada Site Terpilih)' },
];

export default function UsersAdminPage({ onNotify }) {
  const [users, setUsers] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    username: '',
    fullName: '',
    password: '',
    role: 'site_admin',
    selectedSites: [],
    customSite: '',
    enabled: true,
    isEdit: false,
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/users');
      setUsers(res.users || []);
      setSites(res.sites || []);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggleSite = (s) => {
    setForm((f) => ({
      ...f,
      selectedSites: f.selectedSites.includes(s)
        ? f.selectedSites.filter((x) => x !== s)
        : [...f.selectedSites, s],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const extra = form.customSite.split(',').map((x) => x.trim()).filter(Boolean);
    const finalSites = form.role === 'superadmin' ? ['*'] : Array.from(new Set([...form.selectedSites, ...extra]));
    try {
      await api('/users', {
        method: 'POST',
        body: {
          username: form.username,
          fullName: form.fullName,
          password: form.password,
          role: form.role,
          sites: finalSites,
          enabled: form.enabled,
        },
      });
      onNotify?.(`User "${form.username}" berhasil disimpan`, 'success');
      setForm({ username: '', fullName: '', password: '', role: 'site_admin', selectedSites: [], customSite: '', enabled: true, isEdit: false });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const editUser = (u) => {
    const known = (u.sites || []).filter((s) => sites.includes(s));
    const extra = (u.sites || []).filter((s) => s !== '*' && !sites.includes(s));
    setForm({
      username: u.username,
      fullName: u.fullName || '',
      password: '',
      role: u.role || 'site_admin',
      selectedSites: known,
      customSite: extra.join(', '),
      enabled: u.enabled !== false,
      isEdit: true,
    });
  };

  const removeUser = async (username) => {
    if (!confirm(`Hapus akun "${username}"?`)) return;
    try {
      await api(`/users/${encodeURIComponent(username)}`, { method: 'DELETE' });
      onNotify?.(`Akun "${username}" dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-[#006fff]" /> Admin Users, Roles & Per-Site Access (RBAC)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Buat akun login terpisah untuk tiap Site / Cabang dengan role <strong>Superadmin</strong>, <strong>Site Admin</strong>, <strong>Operator</strong>, atau <strong>Viewer (Read-Only)</strong>.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <form onSubmit={submit} className="unifi-card p-5 space-y-4">
        <div className="font-semibold text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" /> {form.isEdit ? `Edit Akun: ${form.username}` : 'Tambah Akun Login Baru'}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Username <span className="text-rose-500">*</span></label>
            <input className="unifi-input font-mono" required disabled={form.isEdit} placeholder="admin-cabang1" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Nama Lengkap</label>
            <input className="unifi-input" placeholder="Admin Lab D" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">
              Password {form.isEdit ? '(Kosong = tetap)' : <span className="text-rose-500">*</span>}
            </label>
            <input className="unifi-input" type="password" required={!form.isEdit} placeholder="••••••" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Role <span className="text-rose-500">*</span></label>
            <select className="unifi-input text-xs" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </div>
        </div>

        {form.role !== 'superadmin' && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] space-y-2.5">
            <div className="text-xs font-semibold">Pilih Site yang Diizinkan <span className="text-rose-500">*</span></div>
            <div className="flex flex-wrap gap-2">
              {sites.map((s) => (
                <label key={s} className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer inline-flex items-center gap-2 ${
                  form.selectedSites.includes(s) ? 'bg-[#006fff]/15 border-[#006fff] text-[#006fff] font-semibold' : 'border-slate-300 dark:border-slate-700'
                }`}>
                  <input type="checkbox" checked={form.selectedSites.includes(s)} onChange={() => toggleSite(s)} className="rounded" />
                  <span>{s}</span>
                </label>
              ))}
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">Atau ketik nama Site lain (pisahkan koma, opsional)</label>
              <input className="unifi-input text-xs" placeholder="Cabang-Jogja, Cabang-Solo" value={form.customSite} onChange={(e) => setForm({ ...form, customSite: e.target.value })} />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="rounded" />
            <span>Akun Aktif</span>
          </label>
          <div className="flex gap-2">
            {form.isEdit && (
              <button type="button" onClick={() => setForm({ username: '', fullName: '', password: '', role: 'site_admin', selectedSites: [], customSite: '', enabled: true, isEdit: false })} className="unifi-btn-secondary text-xs">
                Batal Edit
              </button>
            )}
            <button type="submit" className="unifi-btn-primary text-xs">
              {form.isEdit ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
              {form.isEdit ? 'Simpan Perubahan' : 'Buat Akun'}
            </button>
          </div>
        </div>
      </form>

      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 border-b border-slate-200 dark:border-[#242a35]">
                <th className="py-3 px-4">Username / Nama</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Site Access</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {users.map((u) => (
                <tr key={u.username} className={u.enabled === false ? 'opacity-50' : ''}>
                  <td className="py-2.5 px-4">
                    <div className="font-mono font-bold">{u.username}</div>
                    <div className="text-[11px] text-slate-500">{u.fullName || '-'}</div>
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      u.role === 'superadmin' ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                      : u.role === 'site_admin' ? 'bg-[#006fff]/15 text-[#006fff]'
                      : u.role === 'operator' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-slate-500/15 text-slate-500'
                    }`}>
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono">
                    {(u.sites || []).includes('*') ? 'ALL SITES (*)' : (u.sites || []).join(', ')}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.enabled !== false ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-500'}`}>
                      {u.enabled !== false ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <button onClick={() => editUser(u)} className="unifi-btn-secondary py-1 px-2" title="Edit User"><Pencil className="w-3.5 h-3.5 text-[#006fff]" /></button>
                      <button onClick={() => removeUser(u.username)} className="unifi-btn-danger py-1 px-2" title="Hapus User"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
