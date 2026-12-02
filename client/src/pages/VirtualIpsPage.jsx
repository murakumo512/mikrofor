import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, RefreshCw, Plus, Power, Trash2, Pencil, Save, X } from 'lucide-react';
import { api } from '../api';

export default function VirtualIpsPage({ device, onNotify }) {
  const [data, setData] = useState({ vips: [], interfaces: [] });
  const [loading, setLoading] = useState(true);
  const [editVip, setEditVip] = useState(null);
  const [form, setForm] = useState({
    name: '',
    inInterface: 'any',
    dstAddress: '',
    protocol: 'tcp',
    extPort: '',
    mappedIp: '',
    mappedPort: '',
    comment: '',
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/vip`);
      setData({ vips: res.vips || [], interfaces: res.interfaces || [] });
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
      await api(`/devices/${device.id}/vip`, { method: 'POST', body: form });
      onNotify?.(`Virtual IP / Port Forward (${form.extPort} → ${form.mappedIp}) berhasil ditambahkan`, 'success');
      setForm({ name: '', inInterface: 'any', dstAddress: '', protocol: 'tcp', extPort: '', mappedIp: '', mappedPort: '', comment: '' });
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggle = async (v) => {
    try {
      await api(`/devices/${device.id}/vip/toggle`, {
        method: 'PUT',
        body: { comment: v.comment, dstPort: v['dst-port'], toAddresses: v['to-addresses'], disabled: !v.disabled },
      });
      onNotify?.(`VIP ${v.disabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editVip) return;
    try {
      await api(`/devices/${device.id}/vip`, { method: 'PUT', body: editVip });
      onNotify?.('Virtual IP diperbarui', 'success');
      setEditVip(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const remove = async (v) => {
    if (!confirm(`Hapus Virtual IP ${v.comment || v['to-addresses']}?`)) return;
    try {
      await api(`/devices/${device.id}/vip`, {
        method: 'DELETE',
        body: { comment: v.comment, dstPort: v['dst-port'], toAddresses: v['to-addresses'] },
      });
      onNotify?.('Virtual IP dihapus', 'success');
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
            <ArrowRightLeft className="w-5 h-5 text-[#006fff]" /> Virtual IPs (Port Forwarding / DNAT)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            FortiGate-style Virtual IP / Destination NAT untuk meneruskan port publik (WAN) ke server internal (LAN).
          </p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <form onSubmit={submit} className="unifi-card p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">VIP Name (Opsional)</label>
          <input className="unifi-input" placeholder="Web-Server-Proxmox" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">External Interface</label>
          <select className="unifi-input text-xs" value={form.inInterface} onChange={(e) => setForm({ ...form, inInterface: e.target.value })}>
            <option value="any">Any Interface</option>
            {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name} ({i.type})</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">External IP (Opsional)</label>
          <input className="unifi-input font-mono" placeholder="Kosong = IP WAN" value={form.dstAddress} onChange={(e) => setForm({ ...form, dstAddress: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Protocol</label>
          <select className="unifi-input" value={form.protocol} onChange={(e) => setForm({ ...form, protocol: e.target.value })}>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">External Service Port <span className="text-rose-500">*</span></label>
          <input className="unifi-input font-mono" required placeholder="8080 atau 443" value={form.extPort} onChange={(e) => setForm({ ...form, extPort: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Mapped Internal IP <span className="text-rose-500">*</span></label>
          <input className="unifi-input font-mono" required placeholder="192.168.100.10" value={form.mappedIp} onChange={(e) => setForm({ ...form, mappedIp: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Mapped Port (Opsional)</label>
          <input className="unifi-input font-mono" placeholder="Sama dgn External" value={form.mappedPort} onChange={(e) => setForm({ ...form, mappedPort: e.target.value })} />
        </div>
        <button type="submit" className="unifi-btn-primary h-[38px] text-xs">
          <Plus className="w-4 h-4" /> Create Virtual IP
        </button>
      </form>

      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#242a35]">
                <th className="py-3 px-4">VIP / Comment</th>
                <th className="py-3 px-4">Interface / Ext IP</th>
                <th className="py-3 px-4">External Port</th>
                <th className="py-3 px-4">Mapped Internal IP : Port</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {data.vips.map((v, idx) => (
                <tr key={idx} className={v.disabled ? 'opacity-50' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'}>
                  <td className="py-2.5 px-4 font-semibold">{v.comment || `DNAT #${v._index}`}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                    {v['in-interface'] || 'any'}{v['dst-address'] ? ` (${v['dst-address']})` : ''}
                  </td>
                  <td className="py-2.5 px-4 font-mono">
                    <span className="uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 mr-1.5">{v.protocol || 'all'}</span>
                    {v['dst-port'] || 'all'}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {v['to-addresses'] || '-'}{v['to-ports'] ? `:${v['to-ports']}` : ''}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${v.disabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                      {v.disabled ? 'DISABLED' : 'ACTIVE'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        onClick={() => setEditVip({
                          originalComment: v.comment || '',
                          originalDstPort: v['dst-port'] || '',
                          originalToAddresses: v['to-addresses'] || '',
                          inInterface: v['in-interface'] || 'any',
                          dstAddress: v['dst-address'] || '',
                          protocol: v.protocol || 'tcp',
                          extPort: v['dst-port'] || '',
                          mappedIp: v['to-addresses'] || '',
                          mappedPort: v['to-ports'] || '',
                          comment: v.comment || '',
                          disabled: !!v.disabled,
                        })}
                        className="unifi-btn-secondary py-1 px-2"
                        title="Edit VIP"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                      </button>
                      <button onClick={() => toggle(v)} className="unifi-btn-secondary py-1 px-2">
                        <Power className={`w-3.5 h-3.5 ${v.disabled ? 'text-emerald-500' : 'text-amber-500'}`} />
                      </button>
                      <button onClick={() => remove(v)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {data.vips.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">Belum ada Virtual IP / Port Forward (DNAT).</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editVip && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="unifi-card w-full max-w-md p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit Virtual IP (Port Forward)</h3>
              <button type="button" onClick={() => setEditVip(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">External Interface</label>
              <select className="unifi-input" value={editVip.inInterface} onChange={(e) => setEditVip({ ...editVip, inInterface: e.target.value })}>
                <option value="any">Any Interface</option>
                {data.interfaces.map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Protocol</label>
                <select className="unifi-input" value={editVip.protocol} onChange={(e) => setEditVip({ ...editVip, protocol: e.target.value })}>
                  <option value="tcp">TCP</option>
                  <option value="udp">UDP</option>
                </select>
              </div>
              <div>
                <label className="text-slate-500 block mb-1">External Port</label>
                <input className="unifi-input font-mono" required value={editVip.extPort} onChange={(e) => setEditVip({ ...editVip, extPort: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Mapped Internal IP</label>
                <input className="unifi-input font-mono" required value={editVip.mappedIp} onChange={(e) => setEditVip({ ...editVip, mappedIp: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Mapped Port</label>
                <input className="unifi-input font-mono" value={editVip.mappedPort} onChange={(e) => setEditVip({ ...editVip, mappedPort: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Comment</label>
              <input className="unifi-input" value={editVip.comment} onChange={(e) => setEditVip({ ...editVip, comment: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditVip(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
