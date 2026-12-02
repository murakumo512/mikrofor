import React, { useEffect, useState } from 'react';
import { Gauge, RefreshCw, Plus, Power, Trash2, Pencil, Save } from 'lucide-react';
import { api } from '../api';

export default function TrafficShapersPage({ device, onNotify }) {
  const [data, setData] = useState({ shapers: [], subnets: [] });
  const [loading, setLoading] = useState(true);
  const [targetMode, setTargetMode] = useState('dropdown');
  const [form, setForm] = useState({
    originalName: '',
    name: '',
    target: '',
    uploadLimit: '10M',
    downloadLimit: '20M',
    priority: 8,
    comment: '',
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/shapers`);
      setData({ shapers: res.shapers || [], subnets: res.subnets || [] });
      if ((res.subnets || []).length === 0) setTargetMode('manual');
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/shapers`, { method: 'POST', body: form });
      onNotify?.(`Traffic Shaper "${form.name}" berhasil disimpan`, 'success');
      setForm({ originalName: '', name: '', target: '', uploadLimit: '10M', downloadLimit: '20M', priority: 8, comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggle = async (q) => {
    try {
      await api(`/devices/${device.id}/shapers/toggle`, { method: 'PUT', body: { name: q.name, disabled: !q.disabled } });
      onNotify?.(`Shaper ${q.name} ${q.disabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const remove = async (q) => {
    if (!confirm(`Hapus Traffic Shaper "${q.name}"?`)) return;
    try {
      await api(`/devices/${device.id}/shapers`, { method: 'DELETE', body: { name: q.name } });
      onNotify?.(`Shaper ${q.name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const editRow = (q) => {
    const [up = '10M', down = '20M'] = String(q['max-limit'] || '10M/20M').split('/');
    const prio = Number(String(q.priority || '8/8').split('/')[0]) || 8;
    setTargetMode('manual');
    setForm({
      originalName: q.name,
      name: q.name,
      target: q.target || '',
      uploadLimit: up,
      downloadLimit: down,
      priority: prio,
      comment: q.comment || '',
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Gauge className="w-5 h-5 text-[#006fff]" /> Traffic Shapers (Bandwidth QoS)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            FortiGate-style Traffic Shaping & Simple Queue untuk membatasi bandwidth Upload/Download per IP, VLAN, atau Subnet.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <form onSubmit={submit} className="unifi-card p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Shaper Name <span className="text-rose-500">*</span></label>
          <input className="unifi-input" required placeholder="Limit-Guest-WiFi" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-slate-600 dark:text-slate-400">Target IP / VLAN <span className="text-rose-500">*</span></label>
            <button type="button" onClick={() => setTargetMode((m) => (m === 'dropdown' ? 'manual' : 'dropdown'))} className="text-[10px] font-semibold text-[#006fff] hover:underline">
              {targetMode === 'dropdown' ? 'Manual' : 'VLAN'}
            </button>
          </div>
          {targetMode === 'dropdown' && data.subnets.length > 0 ? (
            <select className="unifi-input font-mono text-xs" required value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
              <option value="">-- Pilih VLAN/Subnet --</option>
              {data.subnets.map((s) => <option key={s.cidr} value={s.cidr}>{s.iface} — {s.cidr}</option>)}
            </select>
          ) : (
            <input className="unifi-input font-mono" required placeholder="192.168.10.0/24" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
          )}
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Upload Max-Limit</label>
          <input className="unifi-input font-mono" placeholder="10M" value={form.uploadLimit} onChange={(e) => setForm({ ...form, uploadLimit: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Download Max-Limit</label>
          <input className="unifi-input font-mono" placeholder="20M" value={form.downloadLimit} onChange={(e) => setForm({ ...form, downloadLimit: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Priority (1=High, 8=Low)</label>
          <input className="unifi-input font-mono" type="number" min={1} max={8} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
        </div>
        <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
          {form.originalName ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
          {form.originalName ? 'Update' : 'Add Shaper'}
        </button>
      </form>

      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                <th className="py-3 px-4">Shaper Name</th>
                <th className="py-3 px-4">Target IP / Subnet</th>
                <th className="py-3 px-4">Max Limit (Up / Down)</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {data.shapers.map((q, idx) => (
                <tr key={idx} className={q.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                  <td className="py-2.5 px-4 font-semibold">{q.name}</td>
                  <td className="py-2.5 px-4 font-mono">{q.target}</td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-emerald-600 dark:text-emerald-400">{q['max-limit'] || 'unlimited'}</td>
                  <td className="py-2.5 px-4 font-mono">{q.priority || '8/8'}</td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${q.disabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                      {q.disabled ? 'DISABLED' : 'ACTIVE'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <button onClick={() => editRow(q)} className="unifi-btn-secondary py-1 px-2" title="Edit">
                        <Pencil className="w-3 h-3 text-[#006fff]" />
                      </button>
                      <button onClick={() => toggle(q)} className="unifi-btn-secondary py-1 px-2">
                        <Power className={`w-3.5 h-3.5 ${q.disabled ? 'text-emerald-500' : 'text-amber-500'}`} />
                      </button>
                      <button onClick={() => remove(q)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {data.shapers.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">Belum ada Traffic Shaper (Simple Queue) aktif.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
