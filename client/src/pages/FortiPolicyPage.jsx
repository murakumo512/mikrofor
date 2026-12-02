import React, { useEffect, useState } from 'react';
import {
  Plus, Edit3, Copy, Trash2, RefreshCw, Search, Check, Ban,
  Clock, Shield, Layers, X, ArrowRight, Power, Globe, GripVertical,
  ArrowUp, ArrowDown
} from 'lucide-react';
import { api, formatBytes } from '../api';

const EMPTY_FORM = {
  id: '',
  name: '',
  incoming: 'any',
  outgoing: 'any',
  sourceIds: ['addr-all'],
  manualSources: [],
  destIds: ['addr-all'],
  manualDests: [],
  scheduleId: 'sched-always',
  serviceIds: ['svc-all'],
  action: 'deny',
  nat: false,
  selectedApps: [],
  customFqdns: [],
  appProfileId: '',
  webProfileId: '',
  dpi: true,
  blockDoh: false,
  dnsFilter: false,
  log: true,
  logMode: 'all',
  comment: '',
  enabled: true,
};

export default function FortiPolicyPage({ device, onNotify }) {
  const [data, setData] = useState({ policies: [], interfaces: [], objects: {} });
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [draggedId, setDraggedId] = useState('');
  const [dragOverId, setDragOverId] = useState('');
  const [viewMode, setViewMode] = useState('seq');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [insertMeta, setInsertMeta] = useState({ insertPosition: 'top', anchorId: '', anchorName: '' });
  const [saving, setSaving] = useState(false);

  // Inline search & manual entry states inside editor
  const [srcInput, setSrcInput] = useState('');
  const [dstInput, setDstInput] = useState('');
  const [svcSearch, setSvcSearch] = useState('');
  const [appSearch, setAppSearch] = useState('');
  const [fqdnInput, setFqdnInput] = useState('');

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/forti/policies`);
      setData(res);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const objs = data.objects || {};
  const zones = objs.zones || [];
  const addresses = objs.addresses || [];
  const services = objs.services || [];
  const schedules = objs.schedules || [];
  const profiles = objs.profiles || [];
  const appCatalog = objs.appCatalog || [];

  const getZoneOrIfLabel = (val) => {
    if (!val || val === 'any') return 'any';
    if (val.startsWith('zone:')) {
      const z = zones.find((x) => x.id === val.slice(5));
      return z ? z.name : val;
    }
    return val;
  };

  const getAddrName = (id) => addresses.find((a) => a.id === id)?.name || id;
  const getSvcName = (id) => services.find((s) => s.id === id)?.name || id;
  const getSchedName = (id) => schedules.find((s) => s.id === id)?.name || 'always';
  const getProfName = (id) => profiles.find((p) => p.id === id)?.name || '';
  const getAppName = (id) => appCatalog.find((a) => a.id === id)?.name || id;

  const resetInputs = () => {
    setSrcInput('');
    setDstInput('');
    setSvcSearch('');
    setAppSearch('');
    setFqdnInput('');
  };

  const openCreate = (pos = 'top', anchorPol = null) => {
    setForm({ ...EMPTY_FORM });
    setInsertMeta({
      insertPosition: pos,
      anchorId: anchorPol?.id || '',
      anchorName: anchorPol?.name || '',
    });
    resetInputs();
    setShowEditor(true);
  };

  const openEdit = (pol) => {
    setForm({
      ...EMPTY_FORM,
      ...pol,
      manualSources: pol.manualSources || [],
      manualDests: pol.manualDests || [],
      selectedApps: pol.selectedApps || [],
      customFqdns: pol.customFqdns || [],
    });
    setInsertMeta({ insertPosition: 'top', anchorId: '', anchorName: '' });
    resetInputs();
    setShowEditor(true);
  };

  const openClone = (pol) => {
    setForm({
      ...EMPTY_FORM,
      ...pol,
      id: '',
      name: `${pol.name} (Copy)`,
      manualSources: pol.manualSources || [],
      manualDests: pol.manualDests || [],
      selectedApps: pol.selectedApps || [],
      customFqdns: pol.customFqdns || [],
    });
    setInsertMeta({ insertPosition: 'below', anchorId: pol.id, anchorName: pol.name });
    resetInputs();
    setShowEditor(true);
  };

  const commitReorder = async (orderedIds) => {
    setReordering(true);
    try {
      await api(`/devices/${device.id}/forti/policies/reorder`, {
        method: 'PUT',
        body: { orderedIds },
      });
      onNotify?.('Urutan policy berhasil di-sync top-down ke MikroTik!', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setReordering(false);
    }
  };

  const movePolicyByDelta = (polId, delta) => {
    const ids = (data.policies || []).map((p) => p.id);
    const idx = ids.indexOf(polId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitReorder(next);
  };

  const handleDropOn = (targetId) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId('');
      setDragOverId('');
      return;
    }
    const ids = (data.policies || []).map((p) => p.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setDraggedId('');
    setDragOverId('');
    commitReorder(next);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`/devices/${device.id}/forti/policies`, {
        method: 'POST',
        body: {
          ...form,
          insertPosition: insertMeta.insertPosition,
          anchorId: insertMeta.anchorId,
        },
      });
      onNotify?.(`Firewall Policy "${form.name}" berhasil di-deploy & di-sync top-down ke ${device.name}!`, 'success');
      setShowEditor(false);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (pol) => {
    try {
      await api(`/devices/${device.id}/forti/policies/${pol.id}/toggle`, {
        method: 'PUT',
        body: { enabled: !pol.enabled },
      });
      onNotify?.(`Policy "${pol.name}" ${!pol.enabled ? 'enabled' : 'disabled'}`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleDelete = async (pol) => {
    if (!confirm(`Hapus Firewall Policy "${pol.name}" dari router?`)) return;
    try {
      await api(`/devices/${device.id}/forti/policies/${pol.id}`, { method: 'DELETE' });
      onNotify?.(`Policy "${pol.name}" dihapus`, 'success');
      if (selectedId === pol.id) setSelectedId('');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const toggleMulti = (field, id, allId, manualField) => {
    setForm((prev) => {
      const cur = prev[field] || [];
      if (id === allId) {
        return { ...prev, [field]: [allId], ...(manualField ? { [manualField]: [] } : {}) };
      }
      const withoutAll = cur.filter((x) => x !== allId);
      const exists = withoutAll.includes(id);
      const next = exists ? withoutAll.filter((x) => x !== id) : [...withoutAll, id];
      const hasManual = manualField && (prev[manualField] || []).length > 0;
      return { ...prev, [field]: next.length ? next : hasManual ? [] : [allId] };
    });
  };

  const addManualEntry = (manualField, idsField, allId, rawVal, clearFn) => {
    const val = rawVal.trim();
    if (!val) return;
    setForm((prev) => {
      const curManual = prev[manualField] || [];
      if (curManual.includes(val)) return prev;
      return {
        ...prev,
        [idsField]: (prev[idsField] || []).filter((x) => x !== allId),
        [manualField]: [...curManual, val],
      };
    });
    clearFn('');
  };

  const removeManualEntry = (manualField, idsField, allId, val) => {
    setForm((prev) => {
      const nextManual = (prev[manualField] || []).filter((x) => x !== val);
      const nextIds = prev[idsField] || [];
      return {
        ...prev,
        [manualField]: nextManual,
        [idsField]: nextIds.length === 0 && nextManual.length === 0 ? [allId] : nextIds,
      };
    });
  };

  const toggleSingleApp = (appId) => {
    setForm((prev) => {
      const cur = prev.selectedApps || [];
      const exists = cur.includes(appId);
      return {
        ...prev,
        selectedApps: exists ? cur.filter((x) => x !== appId) : [...cur, appId],
      };
    });
  };

  const addCustomFqdn = () => {
    const v = fqdnInput.trim().toLowerCase();
    if (!v) return;
    setForm((prev) => ({
      ...prev,
      customFqdns: prev.customFqdns.includes(v) ? prev.customFqdns : [...prev.customFqdns, v],
    }));
    setFqdnInput('');
  };

  const filtered = (data.policies || []).filter((p) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      getZoneOrIfLabel(p.incoming).toLowerCase().includes(q) ||
      getZoneOrIfLabel(p.outgoing).toLowerCase().includes(q) ||
      (p.comment || '').toLowerCase().includes(q)
    );
  });

  const grouped = {};
  filtered.forEach((p) => {
    const key = `${getZoneOrIfLabel(p.incoming)} → ${getZoneOrIfLabel(p.outgoing)}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(p);
  });

  const selectedPol = filtered.find((p) => p.id === selectedId);

  // Filter lists inside editor
  const filteredSrcAddrs = addresses.filter(
    (a) => !srcInput || a.name.toLowerCase().includes(srcInput.toLowerCase()) || a.value.toLowerCase().includes(srcInput.toLowerCase())
  );
  const filteredDstAddrs = addresses.filter(
    (a) => !dstInput || a.name.toLowerCase().includes(dstInput.toLowerCase()) || a.value.toLowerCase().includes(dstInput.toLowerCase())
  );
  const filteredServices = services.filter(
    (s) => !svcSearch || s.name.toLowerCase().includes(svcSearch.toLowerCase()) || (s.dstPort || '').includes(svcSearch)
  );
  const filteredApps = appCatalog.filter(
    (a) => !appSearch || a.name.toLowerCase().includes(appSearch.toLowerCase()) || a.category.toLowerCase().includes(appSearch.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* FortiGate Action Toolbar */}
      <div className="unifi-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openCreate('top')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Create New
          </button>
          <button
            onClick={() => selectedPol && openCreate('above', selectedPol)}
            disabled={!selectedPol}
            title="Tambah policy baru tepat di ATAS policy yang dipilih"
            className="unifi-btn-secondary py-1.5 px-2.5 text-xs"
          >
            <ArrowUp className="w-3.5 h-3.5 text-emerald-400" /> Insert Above
          </button>
          <button
            onClick={() => selectedPol && openCreate('below', selectedPol)}
            disabled={!selectedPol}
            title="Tambah policy baru tepat di BAWAH policy yang dipilih"
            className="unifi-btn-secondary py-1.5 px-2.5 text-xs"
          >
            <ArrowDown className="w-3.5 h-3.5 text-cyan-400" /> Insert Below
          </button>
          <button onClick={() => selectedPol && openEdit(selectedPol)} disabled={!selectedPol} className="unifi-btn-secondary py-1.5 px-3 text-xs">
            <Edit3 className="w-3.5 h-3.5" /> Edit
          </button>
          <button onClick={() => selectedPol && openClone(selectedPol)} disabled={!selectedPol} className="unifi-btn-secondary py-1.5 px-3 text-xs">
            <Copy className="w-3.5 h-3.5" /> Clone
          </button>
          <button onClick={() => selectedPol && handleDelete(selectedPol)} disabled={!selectedPol} className="unifi-btn-danger py-1.5 px-3">
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
          <div className="relative w-44 ml-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input className="unifi-input pl-8 py-1.5 text-xs" placeholder="Search policy..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#10141b] p-0.5 border border-slate-200 dark:border-[#242a35]">
            <button onClick={() => setViewMode('pair')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${viewMode === 'pair' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              Interface Pair View
            </button>
            <button onClick={() => setViewMode('seq')} className={`px-3 py-1 text-xs font-medium rounded-md transition ${viewMode === 'seq' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              By Sequence
            </button>
          </div>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary p-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top-down order hint bar */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
        <span>
          Evaluasi <strong>Top-Down (Atas → Bawah)</strong>: Drag & Drop baris atau pakai panah ↑↓ untuk mengubah prioritas. Rule <strong className="text-rose-400">DENY</strong> taruh di atas rule <strong className="text-emerald-400">ACCEPT any-to-any</strong>.
        </span>
        {reordering && <span className="text-emerald-400 font-medium animate-pulse">Syncing order to MikroTik...</span>}
      </div>

      {/* Policy Table */}
      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/80 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-2.5 px-3 w-16">Order</th>
                <th className="py-2.5 px-3">Name</th>
                {viewMode === 'seq' && <th className="py-2.5 px-3">From → To</th>}
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3">Destination</th>
                <th className="py-2.5 px-3">Schedule</th>
                <th className="py-2.5 px-3">Service</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">NAT</th>
                <th className="py-2.5 px-3">Security Profiles / Apps</th>
                <th className="py-2.5 px-3 text-right">Hits</th>
                <th className="py-2.5 px-3 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-10 text-center text-slate-400 space-y-2">
                    <div>Belum ada Firewall Policy pada <strong>{device?.name}</strong>.</div>
                    <div className="text-[11px] text-slate-500">
                      Klik <strong className="text-emerald-400">+ Create New</strong> untuk membuat policy ala FortiGate.
                    </div>
                  </td>
                </tr>
              ) : viewMode === 'pair' ? (
                Object.entries(grouped).map(([pair, items]) => (
                  <React.Fragment key={pair}>
                    <tr className="bg-slate-200/60 dark:bg-[#1e2430] text-slate-700 dark:text-slate-200 font-semibold">
                      <td colSpan={12} className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <Layers className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{pair}</span>
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-300 dark:bg-[#2c3445]">{items.length}</span>
                        </div>
                      </td>
                    </tr>
                    {items.map((p) => (
                      <PolicyRow
                        key={p.id}
                        p={p}
                        selected={selectedId === p.id}
                        isDragOver={dragOverId === p.id}
                        showPair={false}
                        getZoneOrIfLabel={getZoneOrIfLabel}
                        getAddrName={getAddrName}
                        getSvcName={getSvcName}
                        getSchedName={getSchedName}
                        getProfName={getProfName}
                        getAppName={getAppName}
                        onSelect={() => setSelectedId(p.id)}
                        onEdit={() => openEdit(p)}
                        onToggle={() => handleToggle(p)}
                        onDelete={() => handleDelete(p)}
                        onMoveUp={() => movePolicyByDelta(p.id, -1)}
                        onMoveDown={() => movePolicyByDelta(p.id, 1)}
                        onDragStart={() => setDraggedId(p.id)}
                        onDragOver={(e) => { e.preventDefault(); setDragOverId(p.id); }}
                        onDragLeave={() => setDragOverId('')}
                        onDrop={() => handleDropOn(p.id)}
                      />
                    ))}
                  </React.Fragment>
                ))
              ) : (
                filtered.map((p) => (
                  <PolicyRow
                    key={p.id}
                    p={p}
                    selected={selectedId === p.id}
                    isDragOver={dragOverId === p.id}
                    showPair={true}
                    getZoneOrIfLabel={getZoneOrIfLabel}
                    getAddrName={getAddrName}
                    getSvcName={getSvcName}
                    getSchedName={getSchedName}
                    getProfName={getProfName}
                    getAppName={getAppName}
                    onSelect={() => setSelectedId(p.id)}
                    onEdit={() => openEdit(p)}
                    onToggle={() => handleToggle(p)}
                    onDelete={() => handleDelete(p)}
                    onMoveUp={() => movePolicyByDelta(p.id, -1)}
                    onMoveDown={() => movePolicyByDelta(p.id, 1)}
                    onDragStart={() => setDraggedId(p.id)}
                    onDragOver={(e) => { e.preventDefault(); setDragOverId(p.id); }}
                    onDragLeave={() => setDragOverId('')}
                    onDrop={() => handleDropOn(p.id)}
                  />
                ))
              )}
              {filtered.length > 0 && (
                <tr className="bg-slate-100/50 dark:bg-[#0d1016] text-slate-500 text-[11px] italic">
                  <td className="py-2 px-3 font-mono">∞</td>
                  <td className="py-2 px-3 font-semibold text-slate-400">Implicit Default (RouterOS Forward)</td>
                  {viewMode === 'seq' && <td className="py-2 px-3 font-mono">any → any</td>}
                  <td className="py-2 px-3">all</td>
                  <td className="py-2 px-3">all</td>
                  <td className="py-2 px-3">always</td>
                  <td className="py-2 px-3">ALL</td>
                  <td className="py-2 px-3 font-mono">FALLTHROUGH</td>
                  <td className="py-2 px-3">—</td>
                  <td className="py-2 px-3" colSpan={3}>Jika tidak cocok rule di atas, lanjut ke rule native RouterOS</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* FortiGate Create / Edit Policy Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="unifi-card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-emerald-700 text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <Shield className="w-4 h-4" />
                {form.id
                  ? `Edit Policy — ${form.name}`
                  : insertMeta.insertPosition === 'above' && insertMeta.anchorName
                  ? `New Policy (Insert Above: ${insertMeta.anchorName})`
                  : insertMeta.insertPosition === 'below' && insertMeta.anchorName
                  ? `New Policy (Insert Below: ${insertMeta.anchorName})`
                  : 'New Firewall Policy'}
              </div>
              <button type="button" onClick={() => setShowEditor(false)} className="hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* Quick Best-Practice Templates for easy learning & deployment */}
              {!form.id && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Quick Best-Practice Templates (1-Klik Isi Otomatis)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setForm({ ...EMPTY_FORM, name: 'Block App/Game (DPI)', incoming: 'any', outgoing: 'any', action: 'deny', dpi: true, blockDoh: true, selectedApps: ['youtube', 'tiktok'] })}
                      className="px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-medium"
                    >
                      1. Block App/Game (DPI)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...EMPTY_FORM, name: 'Internet Access (LAN → WAN + NAT)', incoming: 'any', outgoing: 'any', action: 'accept', nat: true, dpi: false })}
                      className="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-medium"
                    >
                      2. Internet Access (+NAT)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...EMPTY_FORM, name: 'Isolate Inter-VLAN', incoming: 'any', outgoing: 'any', action: 'deny', nat: false, dpi: false })}
                      className="px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-medium"
                    >
                      3. Inter-VLAN Isolation
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...EMPTY_FORM, name: 'Allow Admin Services', incoming: 'any', outgoing: 'any', serviceIds: ['svc-ssh', 'svc-winbox'], action: 'accept', nat: false, dpi: false })}
                      className="px-2.5 py-1 rounded-md bg-[#006fff]/15 hover:bg-[#006fff]/25 text-[#4da1ff] border border-[#006fff]/30 font-medium"
                    >
                      4. Allow Admin Only
                    </button>
                  </div>
                </div>
              )}

              {/* Live Best-Practice Hints */}
              {form.nat && form.action === 'deny' && (
                <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px]">
                  <strong>Best Practice Tip:</strong> <code>Enable NAT</code> hanya dipakai pada policy <strong>ACCEPT</strong> menuju WAN/Internet (otomatis diabaikan pada DENY).
                </div>
              )}
              {form.incoming !== 'any' && (form.sourceIds.some((id) => id !== 'addr-all') || form.manualSources.length > 0) && (
                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px]">
                  <strong>Info Logika AND:</strong> Policy hanya cocok jika paket masuk lewat <strong>{getZoneOrIfLabel(form.incoming)}</strong> <u>DAN</u> berasal dari Source yang dipilih. Jika beda VLAN/interface, set Incoming = <code>any</code>.
                </div>
              )}

              <FormRow label="Name">
                <input className="unifi-input" required placeholder="e.g. Block YouTube Lab D / Internet Access" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </FormRow>

              <FormRow label="Incoming Interface">
                <select className="unifi-input" value={form.incoming} onChange={(e) => setForm({ ...form, incoming: e.target.value })}>
                  <option value="any">any</option>
                  <optgroup label="Zones (Interface Groups)">
                    {zones.map((z) => <option key={z.id} value={`zone:${z.id}`}>[ZONE] {z.name} ({z.interfaces.join(', ')})</option>)}
                  </optgroup>
                  <optgroup label="Router Interfaces">
                    {(data.interfaces || []).map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
                  </optgroup>
                </select>
              </FormRow>

              <FormRow label="Outgoing Interface">
                <select className="unifi-input" value={form.outgoing} onChange={(e) => setForm({ ...form, outgoing: e.target.value })}>
                  <option value="any">any</option>
                  <optgroup label="Zones (Interface Groups)">
                    {zones.map((z) => <option key={z.id} value={`zone:${z.id}`}>[ZONE] {z.name} ({z.interfaces.join(', ')})</option>)}
                  </optgroup>
                  <optgroup label="Router Interfaces">
                    {(data.interfaces || []).map((i) => <option key={i.name} value={i.name}>{i.name}</option>)}
                  </optgroup>
                </select>
              </FormRow>

              {/* SOURCE: Objects + Manual IP/Subnet/FQDN */}
              <FormRow label="Source" alignTop>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140] space-y-2">
                  {/* Manual entries chips */}
                  {form.manualSources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {form.manualSources.map((v) => (
                        <span key={v} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white font-mono text-[11px]">
                          {v}
                          <button type="button" onClick={() => removeManualEntry('manualSources', 'sourceIds', 'addr-all', v)}><X className="w-3 h-3" /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <input
                      className="unifi-input py-1 text-xs font-mono"
                      placeholder="Cari object atau ketik manual IP/Subnet (mis. 192.168.10.50 atau 10.0.0.0/24)..."
                      value={srcInput}
                      onChange={(e) => setSrcInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addManualEntry('manualSources', 'sourceIds', 'addr-all', srcInput, setSrcInput);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => addManualEntry('manualSources', 'sourceIds', 'addr-all', srcInput, setSrcInput)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 font-medium shrink-0"
                    >
                      + Manual
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {filteredSrcAddrs.map((a) => {
                      const active = form.sourceIds.includes(a.id);
                      return (
                        <button
                          type="button"
                          key={a.id}
                          onClick={() => toggleMulti('sourceIds', a.id, 'addr-all', 'manualSources')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border transition ${
                            active
                              ? 'bg-emerald-600/20 border-emerald-500 text-emerald-400'
                              : 'bg-white dark:bg-[#161a22] border-slate-300 dark:border-[#2a3140] text-slate-400 hover:text-white'
                          }`}
                        >
                          {a.type === 'fqdn' && <span className="text-[9px] text-cyan-400 mr-1">[FQDN]</span>}
                          {a.name} {a.value !== '0.0.0.0/0' && <span className="font-mono text-[10px] opacity-65">({a.value})</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </FormRow>

              {/* DESTINATION: Objects + FQDN Objects + Manual IP/Subnet/FQDN */}
              <FormRow label="Destination (IP / FQDN)" alignTop>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140] space-y-2">
                  {form.manualDests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {form.manualDests.map((v) => (
                        <span key={v} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#006fff] text-white font-mono text-[11px]">
                          {v}
                          <button type="button" onClick={() => removeManualEntry('manualDests', 'destIds', 'addr-all', v)}><X className="w-3 h-3" /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <input
                      className="unifi-input py-1 text-xs font-mono"
                      placeholder="Cari object/FQDN atau ketik manual (mis. youtube.com, 8.8.8.8, 192.168.50.0/24)..."
                      value={dstInput}
                      onChange={(e) => setDstInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addManualEntry('manualDests', 'destIds', 'addr-all', dstInput, setDstInput);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => addManualEntry('manualDests', 'destIds', 'addr-all', dstInput, setDstInput)}
                      className="px-2.5 py-1 rounded-lg bg-[#006fff]/20 hover:bg-[#006fff]/30 text-[#4da1ff] border border-[#006fff]/30 font-medium shrink-0"
                    >
                      + Manual
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {filteredDstAddrs.map((a) => {
                      const active = form.destIds.includes(a.id);
                      return (
                        <button
                          type="button"
                          key={a.id}
                          onClick={() => toggleMulti('destIds', a.id, 'addr-all', 'manualDests')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border transition ${
                            active
                              ? 'bg-[#006fff]/20 border-[#006fff] text-[#4da1ff]'
                              : 'bg-white dark:bg-[#161a22] border-slate-300 dark:border-[#2a3140] text-slate-400 hover:text-white'
                          }`}
                        >
                          {a.type === 'fqdn' && <span className="text-[9px] text-cyan-400 mr-1">[FQDN]</span>}
                          {a.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </FormRow>

              {/* Schedule */}
              <FormRow label="Schedule">
                <select className="unifi-input" value={form.scheduleId} onChange={(e) => setForm({ ...form, scheduleId: e.target.value })}>
                  {schedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.id !== 'sched-always' ? `(${s.startTime}–${s.endTime} | ${s.days.join(',')})` : '(24/7)'}
                    </option>
                  ))}
                </select>
              </FormRow>

              {/* Service with search */}
              <FormRow label="Service" alignTop>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140] space-y-2">
                  <input
                    className="unifi-input py-1 text-xs"
                    placeholder="Cari service (HTTP, SSH, RDP, port 443)..."
                    value={svcSearch}
                    onChange={(e) => setSvcSearch(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {filteredServices.map((s) => {
                      const active = form.serviceIds.includes(s.id);
                      return (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() => toggleMulti('serviceIds', s.id, 'svc-all')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border transition ${
                            active
                              ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300'
                              : 'bg-white dark:bg-[#161a22] border-slate-300 dark:border-[#2a3140] text-slate-400 hover:text-white'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </FormRow>

              {/* Action */}
              <FormRow label="Action">
                <div className="inline-flex rounded-lg overflow-hidden border border-slate-300 dark:border-[#2a3140]">
                  <button type="button" onClick={() => setForm({ ...form, action: 'accept' })} className={`px-5 py-1.5 font-bold inline-flex items-center gap-1.5 transition ${form.action === 'accept' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-[#10141b] text-slate-400'}`}>
                    <Check className="w-3.5 h-3.5" /> ACCEPT
                  </button>
                  <button type="button" onClick={() => setForm({ ...form, action: 'deny' })} className={`px-5 py-1.5 font-bold inline-flex items-center gap-1.5 transition ${form.action === 'deny' ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-[#10141b] text-slate-400'}`}>
                    <Ban className="w-3.5 h-3.5" /> DENY
                  </button>
                </div>
              </FormRow>

              {/* NAT */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#242a35]">
                <FormRow label="NAT">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.nat} onChange={(e) => setForm({ ...form, nat: e.target.checked })} className="rounded text-emerald-500" />
                    <span>Enable NAT (Use Outgoing Interface Address / Masquerade)</span>
                  </label>
                </FormRow>
              </div>

              {/* SECURITY PROFILES: 1-by-1 Searchable Application Control + Custom FQDN + Reusable Profiles */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#242a35] space-y-3">
                <div className="font-semibold text-emerald-400 uppercase text-[10px] tracking-wider">
                  Application Control (Pilih 1-per-1) & Security Profiles
                </div>

                {/* 1-by-1 Searchable App Picker */}
                <FormRow label="Applications (1-by-1)" alignTop>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140] space-y-2">
                    {form.selectedApps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {form.selectedApps.map((id) => (
                          <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-medium">
                            {getAppName(id)}
                            <button type="button" onClick={() => toggleSingleApp(id)}><X className="w-3 h-3" /></button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        className="unifi-input pl-8 py-1 text-xs"
                        placeholder="Search application (mis. YouTube, TikTok, Instagram, Roblox, VPN)..."
                        value={appSearch}
                        onChange={(e) => setAppSearch(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {filteredApps.map((app) => {
                        const active = form.selectedApps.includes(app.id);
                        return (
                          <button
                            type="button"
                            key={app.id}
                            onClick={() => toggleSingleApp(app.id)}
                            className={`px-2 py-0.5 rounded text-[11px] border transition ${
                              active
                                ? 'bg-rose-500/20 border-rose-500 text-rose-300 font-semibold'
                                : 'bg-white dark:bg-[#161a22] border-slate-300 dark:border-[#2a3140] text-slate-400 hover:text-white'
                            }`}
                          >
                            {active ? '✓ ' : '+ '}{app.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </FormRow>

                {/* Inline Custom FQDN Blocker */}
                <FormRow label="Custom FQDN Filter" alignTop>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1218] border border-slate-200 dark:border-[#2a3140] space-y-2">
                    {form.customFqdns.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {form.customFqdns.map((fq) => (
                          <span key={fq} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-600 text-white font-mono text-[11px]">
                            <Globe className="w-3 h-3" /> {fq}
                            <button type="button" onClick={() => setForm({ ...form, customFqdns: form.customFqdns.filter((x) => x !== fq) })}>
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-1.5">
                      <input
                        className="unifi-input py-1 text-xs font-mono"
                        placeholder="Tambah FQDN manual (mis. shopee.co.id, *.netflix.com)..."
                        value={fqdnInput}
                        onChange={(e) => setFqdnInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomFqdn();
                          }
                        }}
                      />
                      <button type="button" onClick={addCustomFqdn} className="px-2.5 py-1 rounded-lg bg-cyan-600/20 text-cyan-300 border border-cyan-500/30 shrink-0">
                        + FQDN
                      </button>
                    </div>
                  </div>
                </FormRow>

                {/* Optional Reusable Profiles */}
                <FormRow label="App Control Profile (Optional)">
                  <select className="unifi-input" value={form.appProfileId} onChange={(e) => setForm({ ...form, appProfileId: e.target.value })}>
                    <option value="">None (Gunakan pilihan 1-by-1 di atas)</option>
                    {profiles.filter((p) => p.type === 'app').map((p) => (
                      <option key={p.id} value={p.id}>[APP] {p.name} ({p.apps?.length || 0} apps)</option>
                    ))}
                  </select>
                </FormRow>
                <FormRow label="Web Filter Profile (Optional)">
                  <select className="unifi-input" value={form.webProfileId} onChange={(e) => setForm({ ...form, webProfileId: e.target.value })}>
                    <option value="">None</option>
                    {profiles.filter((p) => p.type === 'web').map((p) => (
                      <option key={p.id} value={p.id}>[WEB] {p.name} ({p.customDomains?.length || 0} domains)</option>
                    ))}
                  </select>
                </FormRow>
                <FormRow label="Deep Packet Inspection">
                  <div className="flex flex-col gap-1.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={form.dpi !== false} onChange={(e) => setForm({ ...form, dpi: e.target.checked })} className="rounded text-emerald-500" />
                      <span><strong>Enable DPI</strong> (Raw Prerouting Content + Layer-7 Regex + QUIC/TLS-SNI)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.blockDoh)} onChange={(e) => setForm({ ...form, blockDoh: e.target.checked })} className="rounded text-amber-500" />
                      <span><strong>Block DoH (DNS-over-HTTPS)</strong> — paksa browser/HP pakai DNS router (anti-bypass)</span>
                    </label>
                  </div>
                </FormRow>
              </div>

              {/* Logging & Enable */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#242a35] space-y-2.5">
                <FormRow label="Log Traffic">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.log} onChange={(e) => setForm({ ...form, log: e.target.checked })} className="rounded text-emerald-500" />
                    <span>Log Allowed / Denied Traffic</span>
                  </label>
                </FormRow>
                <FormRow label="Comments">
                  <input className="unifi-input" placeholder="Optional notes..." value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
                </FormRow>
                <FormRow label="Enable this policy">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="rounded text-emerald-500" />
                    <span>Policy Active</span>
                  </label>
                </FormRow>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-[#242a35] flex justify-end gap-2 bg-slate-50 dark:bg-[#11151d]">
              <button type="button" onClick={() => setShowEditor(false)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50">
                {saving ? 'Deploying to MikroTik...' : 'OK (Deploy Policy)'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function FormRow({ label, alignTop, children }) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-12 gap-2 ${alignTop ? 'items-start' : 'items-center'}`}>
      <label className={`sm:col-span-3 text-slate-400 font-medium ${alignTop ? 'pt-1.5' : ''}`}>{label}</label>
      <div className="sm:col-span-9">{children}</div>
    </div>
  );
}

function PolicyRow({
  p, selected, isDragOver, showPair, getZoneOrIfLabel, getAddrName, getSvcName, getSchedName, getProfName, getAppName,
  onSelect, onEdit, onToggle, onDelete, onMoveUp, onMoveDown, onDragStart, onDragOver, onDragLeave, onDrop
}) {
  return (
    <tr
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onSelect}
      onDoubleClick={onEdit}
      className={`cursor-pointer transition ${!p.enabled ? 'opacity-45' : ''} ${
        isDragOver ? 'border-t-2 border-t-emerald-400 bg-emerald-500/15' : selected ? 'bg-emerald-500/10' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'
      }`}
    >
      <td className="py-2.5 px-3 font-mono text-slate-400">
        <div className="flex items-center gap-1">
          <GripVertical className="w-3.5 h-3.5 text-slate-500 cursor-grab active:cursor-grabbing shrink-0" title="Drag untuk pindah urutan" />
          <span className="font-bold text-slate-300">{p.seq}</span>
        </div>
      </td>
      <td className="py-2.5 px-3 font-semibold">{p.name}</td>
      {showPair && (
        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
          {getZoneOrIfLabel(p.incoming)} <ArrowRight className="w-3 h-3 inline" /> {getZoneOrIfLabel(p.outgoing)}
        </td>
      )}
      <td className="py-2.5 px-3">
        <div className="flex flex-wrap gap-1">
          {(p.sourceIds || []).map((id) => (
            <span key={id} className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[10px]">{getAddrName(id)}</span>
          ))}
          {(p.manualSources || []).map((v) => (
            <span key={v} className="px-1.5 py-0.5 rounded bg-emerald-600/25 text-emerald-300 font-mono text-[10px]">{v}</span>
          ))}
        </div>
      </td>
      <td className="py-2.5 px-3">
        <div className="flex flex-wrap gap-1">
          {(p.destIds || []).map((id) => (
            <span key={id} className="px-1.5 py-0.5 rounded bg-[#006fff]/10 text-[#4da1ff] font-mono text-[10px]">{getAddrName(id)}</span>
          ))}
          {(p.manualDests || []).map((v) => (
            <span key={v} className="px-1.5 py-0.5 rounded bg-[#006fff]/25 text-blue-200 font-mono text-[10px]">{v}</span>
          ))}
        </div>
      </td>
      <td className="py-2.5 px-3">
        <span className="inline-flex items-center gap-1 text-slate-300">
          <Clock className="w-3 h-3 text-amber-400" /> {getSchedName(p.scheduleId)}
        </span>
      </td>
      <td className="py-2.5 px-3">
        <div className="flex flex-wrap gap-1">
          {(p.serviceIds || []).map((id) => (
            <span key={id} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#222733] font-mono text-[10px]">{getSvcName(id)}</span>
          ))}
        </div>
      </td>
      <td className="py-2.5 px-3">
        {p.action === 'accept' ? (
          <span className="inline-flex items-center gap-1 font-bold text-emerald-400"><Check className="w-3.5 h-3.5" /> ACCEPT</span>
        ) : (
          <span className="inline-flex items-center gap-1 font-bold text-rose-400"><Ban className="w-3.5 h-3.5" /> DENY</span>
        )}
      </td>
      <td className="py-2.5 px-3">
        <span className={`text-[11px] ${p.nat ? 'text-emerald-400 font-medium' : 'text-slate-500'}`}>{p.nat ? 'Enabled' : 'Disabled'}</span>
      </td>
      <td className="py-2.5 px-3">
        <div className="flex flex-wrap gap-1">
          {(p.selectedApps || []).map((a) => (
            <span key={a} className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">APP: {getAppName(a)}</span>
          ))}
          {(p.customFqdns || []).map((f) => (
            <span key={f} className="px-1.5 py-0.5 rounded bg-cyan-600 text-white text-[10px] font-mono">FQDN: {f}</span>
          ))}
          {p.appProfileId && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">PROF: {getProfName(p.appProfileId)}</span>
          )}
          {p.webProfileId && (
            <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold">WEB: {getProfName(p.webProfileId)}</span>
          )}
          {p.dpi !== false && (p.selectedApps?.length || p.customFqdns?.length || p.appProfileId || p.webProfileId) && (
            <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">DPI</span>
          )}
          {p.blockDoh && (
            <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px] font-bold">DoH-OFF</span>
          )}
          {!(p.selectedApps?.length) && !(p.customFqdns?.length) && !p.appProfileId && !p.webProfileId && (
            <span className="text-slate-500">—</span>
          )}
        </div>
      </td>
      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-400">
        {p.hits?.packets || 0} / {formatBytes(p.hits?.bytes || 0)}
      </td>
      <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex gap-1">
          <button onClick={onMoveUp} className="unifi-btn-secondary py-1 px-1" title="Move Up (Prioritas lebih tinggi)">
            <ArrowUp className="w-3 h-3" />
          </button>
          <button onClick={onMoveDown} className="unifi-btn-secondary py-1 px-1" title="Move Down">
            <ArrowDown className="w-3 h-3" />
          </button>
          <button onClick={onToggle} className="unifi-btn-secondary py-1 px-1.5" title="Enable/Disable">
            <Power className={`w-3 h-3 ${p.enabled ? 'text-emerald-400' : 'text-slate-500'}`} />
          </button>
          <button onClick={onEdit} className="unifi-btn-secondary py-1 px-1.5" title="Edit">
            <Edit3 className="w-3 h-3" />
          </button>
          <button onClick={onDelete} className="unifi-btn-danger py-1 px-1.5" title="Delete">
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </td>
    </tr>
  );
}
