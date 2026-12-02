import React, { useEffect, useState } from 'react';
import {
  Activity, Cpu, HardDrive, MemoryStick, RefreshCw, Users, Radio,
  ArrowDownLeft, ArrowUpRight, Server, Power, Network,
  SlidersHorizontal, Check, Layers, Plus, Trash2, RotateCcw,
  ArrowUp, ArrowDown, Eye, X, Save, LayoutGrid
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import { api, formatBps, formatBytes } from '../api';

const DEFAULT_GRAPHS = [
  {
    id: 'g-traffic-1',
    kind: 'traffic',
    iface: '__all__',
    unit: 'Mbps',
    windowSize: 40,
    title: '',
    showRx: true,
    showTx: true,
  },
  {
    id: 'g-env-1',
    kind: 'env',
    windowSize: 40,
    title: '',
    showCpu: true,
    showMem: true,
    showEnvRx: false,
    envScale: '100',
  },
];

const DEFAULT_SECTIONS = ['port-switch', 'port-manager', 'graphs'];

export default function DashboardPage({ device, telemetry, onNotify, onNavigate }) {
  const [data, setData] = useState(null);
  const [netCfg, setNetCfg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editLayout, setEditLayout] = useState(false);
  const [showAllSwitchIfaces, setShowAllSwitchIfaces] = useState(false);
  const [graphs, setGraphs] = useState(DEFAULT_GRAPHS);
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  const [inspectPort, setInspectPort] = useState(null);
  const [portEdit, setPortEdit] = useState({ comment: '', mtu: '', disabled: false });
  const [savingPort, setSavingPort] = useState(false);

  useEffect(() => {
    if (!device?.id) return;
    try {
      const savedG = localStorage.getItem(`mikrofi_dash_graphs_${device.id}`);
      const parsedG = savedG ? JSON.parse(savedG) : null;
      setGraphs(Array.isArray(parsedG) && parsedG.length > 0 ? parsedG : DEFAULT_GRAPHS);
    } catch {
      setGraphs(DEFAULT_GRAPHS);
    }
    try {
      const savedS = localStorage.getItem(`mikrofi_dash_sections_${device.id}`);
      const parsedS = savedS ? JSON.parse(savedS) : null;
      if (Array.isArray(parsedS) && parsedS.length === DEFAULT_SECTIONS.length) {
        setSections(parsedS);
      } else {
        setSections(DEFAULT_SECTIONS);
      }
    } catch {
      setSections(DEFAULT_SECTIONS);
    }
    setEditingId(null);
  }, [device?.id]);

  const saveGraphs = (updater) => {
    setGraphs((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (device?.id) {
        try { localStorage.setItem(`mikrofi_dash_graphs_${device.id}`, JSON.stringify(next)); } catch {}
      }
      return next;
    });
  };

  const moveSection = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[idx], next[target]] = [next[target], next[idx]];
    setSections(next);
    if (device?.id) {
      try { localStorage.setItem(`mikrofi_dash_sections_${device.id}`, JSON.stringify(next)); } catch {}
    }
  };

  const moveGraph = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= graphs.length) return;
    saveGraphs((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const addGraph = (kind) => {
    const id = `g-${kind}-${Date.now()}`;
    const firstIface = data?.interfaces?.find((i) => i.running)?.name || '__all__';
    const newGraph = kind === 'traffic'
      ? { id, kind: 'traffic', iface: firstIface, unit: 'Mbps', windowSize: 40, title: '', showRx: true, showTx: true }
      : { id, kind: 'env', windowSize: 40, title: '', showCpu: true, showMem: true, showEnvRx: false, envScale: '100' };
    saveGraphs((prev) => [...prev, newGraph]);
    setEditingId(id);
  };

  const updateGraph = (id, patch) => {
    saveGraphs((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  };

  const removeGraph = (id) => {
    saveGraphs((prev) => prev.filter((g) => g.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const resetGraphs = () => {
    saveGraphs(DEFAULT_GRAPHS);
    setEditingId(null);
  };

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const [ovRes, cfgRes] = await Promise.allSettled([
        api(`/devices/${device.id}/overview`),
        api(`/devices/${device.id}/network-config`),
      ]);
      if (ovRes.status === 'fulfilled') setData(ovRes.value);
      else throw ovRes.reason;
      if (cfgRes.status === 'fulfilled') setNetCfg(cfgRes.value);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [device?.id]);

  const toggleIface = async (iface) => {
    const actionLabel = iface.disabled ? 'NYALAKAN (ENABLE)' : 'MATIKAN (DISABLE)';
    if (!confirm(`${actionLabel} port/interface "${iface.name}"?\n(Hati-hati: mematikan port WAN/uplink akan memutus akses remote!)`)) {
      return;
    }
    setToggling(iface.name);
    try {
      await api(`/devices/${device.id}/interfaces/${encodeURIComponent(iface.name)}/toggle`, {
        method: 'POST',
        body: { disabled: !iface.disabled },
      });
      onNotify?.(`Port ${iface.name} ${iface.disabled ? 'dinyalakan (enabled)' : 'dimatikan (disabled)'}`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setToggling('');
    }
  };

  const openPortInspector = (p) => {
    setInspectPort(p);
    setPortEdit({
      comment: p.comment || '',
      mtu: p.mtu || p['actual-mtu'] || '',
      disabled: !!p.disabled,
    });
  };

  const savePortConfig = async (e) => {
    e.preventDefault();
    if (!inspectPort) return;
    setSavingPort(true);
    try {
      await api(`/devices/${device.id}/interfaces/${encodeURIComponent(inspectPort.name)}`, {
        method: 'PUT',
        body: portEdit,
      });
      onNotify?.(`Config port ${inspectPort.name} berhasil disimpan`, 'success');
      setInspectPort(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSavingPort(false);
    }
  };

  if (!device) {
    return (
      <div className="unifi-card p-10 text-center text-slate-400">
        Pilih atau tambahkan perangkat MikroTik di menu Devices.
      </div>
    );
  }

  const probe = data?.probe;
  const latest = telemetry.length > 0 ? telemetry[telemetry.length - 1] : null;
  const cpuLoad = latest?.cpuLoad ?? probe?.cpuLoad ?? device.cpuLoad ?? 0;
  const memPct = latest?.memUsedPct ?? probe?.memUsedPct ?? device.memUsedPct ?? 0;
  const hddPct = probe?.hddUsedPct ?? 0;
  const uptime = latest?.uptime || probe?.uptime || device.uptime || '-';
  const rawTelemetry = telemetry.length ? telemetry : data?.metrics || [];

  const allInterfaces = data?.interfaces || [];
  const physicalPorts = allInterfaces.filter(
    (i) => i.type === 'ether' || (i.name || '').toLowerCase().includes('sfp')
  );
  const switchList = showAllSwitchIfaces ? allInterfaces : physicalPorts;

  const renderSection = (secKey, secIdx) => {
    const reorderBar = editLayout ? (
      <div className="inline-flex items-center gap-1 mr-2 px-1.5 py-0.5 rounded-lg bg-[#006fff]/10 border border-[#006fff]/30">
        <span className="text-[10px] font-bold text-[#006fff] px-1">POS #{secIdx + 1}</span>
        <button
          type="button"
          disabled={secIdx === 0}
          onClick={() => moveSection(secIdx, -1)}
          className="p-1 rounded hover:bg-[#006fff]/20 disabled:opacity-30"
          title="Naikkan Box"
        >
          <ArrowUp className="w-3.5 h-3.5 text-[#006fff]" />
        </button>
        <button
          type="button"
          disabled={secIdx === sections.length - 1}
          onClick={() => moveSection(secIdx, 1)}
          className="p-1 rounded hover:bg-[#006fff]/20 disabled:opacity-30"
          title="Turunkan Box"
        >
          <ArrowDown className="w-3.5 h-3.5 text-[#006fff]" />
        </button>
      </div>
    ) : null;

    if (secKey === 'port-switch') {
      return (
        <div key="port-switch" className={`unifi-card p-5 ${editLayout ? 'ring-2 ring-[#006fff]/40' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center flex-wrap gap-1">
              {reorderBar}
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Power className="w-4 h-4 text-emerald-500" /> Port Power Switch (Matikan / Nyalakan Port)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik saklar ON/OFF untuk mematikan atau menyalakan port router secara langsung.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={showAllSwitchIfaces}
                onChange={(e) => setShowAllSwitchIfaces(e.target.checked)}
                className="rounded"
              />
              <span>Tampilkan VLAN / Bridge / WG ({allInterfaces.length})</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {switchList.map((p) => {
              const isEnabled = !p.disabled;
              return (
                <div
                  key={p.name}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition ${
                    p.disabled
                      ? 'bg-rose-500/5 border-rose-500/30'
                      : p.running
                      ? 'bg-emerald-500/5 border-emerald-500/30'
                      : 'bg-slate-50 dark:bg-[#10141b] border-slate-200 dark:border-[#242a35]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate" title={p.name}>{p.name}</div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {p.disabled ? 'OFF (Disabled)' : p.running ? 'ON • Link Up' : 'ON • No Link'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={toggling === p.name}
                    onClick={() => toggleIface(p)}
                    aria-label={`Toggle ${p.name}`}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      isEnabled ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                    } ${toggling === p.name ? 'opacity-50' : ''}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        isEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (secKey === 'port-manager') {
      if (physicalPorts.length === 0) return null;
      return (
        <div key="port-manager" className={`unifi-card p-5 ${editLayout ? 'ring-2 ring-[#006fff]/40' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center flex-wrap gap-1">
              {reorderBar}
              <div>
                <h3 className="text-sm font-semibold">Port Manager & Config Inspector</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik port mana saja untuk <strong>melihat isi config lengkap</strong> (MAC, MTU, Bridge, PVID, VLAN, IP) & edit port.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {physicalPorts.filter((p) => p.running).length} / {physicalPorts.length} Active
              </span>
              <button
                onClick={() => onNavigate('ip')}
                className="unifi-btn-secondary py-1 px-2.5 text-[11px]"
                title="Lihat tabel penuh Port, Bridge, & VLAN"
              >
                <Layers className="w-3.5 h-3.5 text-cyan-500" /> Full Bridge & VLAN Table
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-9 gap-2">
            {physicalPorts.map((p) => {
              const isSfp = (p.name || '').toLowerCase().includes('sfp');
              const rate = latest?.ifaceRates?.[p.name];
              const bp = (netCfg?.bridgePorts || []).find((b) => b.interface === p.name);
              const ipCount = (netCfg?.addresses || []).filter((a) => a.interface === p.name).length;
              const ledColor = p.disabled
                ? 'bg-rose-500'
                : p.running
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                : 'bg-slate-500';
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => openPortInspector(p)}
                  title={`Klik untuk lihat isi config ${p.name}`}
                  className={`group text-left p-2.5 rounded-xl border transition ${
                    p.disabled
                      ? 'bg-rose-500/5 border-rose-500/30'
                      : p.running
                      ? 'bg-emerald-500/5 border-emerald-500/30 hover:border-emerald-400'
                      : 'bg-slate-50 dark:bg-[#10141b] border-slate-200 dark:border-[#242a35] hover:border-[#006fff]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`w-2 h-2 rounded-full ${ledColor}`} />
                    <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                      {isSfp ? 'SFP+' : 'RJ45'}
                      <Eye className="w-3 h-3 opacity-60 group-hover:opacity-100 text-[#006fff]" />
                    </span>
                  </div>
                  <div className="text-xs font-semibold truncate">{p.name}</div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {rate ? `↓${formatBps(rate.rxBps)}` : p.running ? 'LINK UP' : p.disabled ? 'DISABLED' : 'NO LINK'}
                  </div>
                  {(bp || ipCount > 0) && (
                    <div className="text-[9px] font-mono text-[#006fff] mt-1 truncate">
                      {bp ? `${bp.bridge} (V${bp.pvid || 1})` : `${ipCount} IP`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (secKey === 'graphs') {
      return (
        <div key="graphs" className={`space-y-3 ${editLayout ? 'p-3 rounded-2xl ring-2 ring-[#006fff]/40 bg-[#006fff]/[0.02]' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1">
              {reorderBar}
              <div>
                <h3 className="text-sm font-semibold">Live Telemetry Graphs ({graphs.length})</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tambah, edit, atau naik-turunkan urutan grafik untuk memantau tiap interface, VLAN, atau resource.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => addGraph('traffic')} className="unifi-btn-primary py-1.5 px-3 text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Traffic Graph
              </button>
              <button type="button" onClick={() => addGraph('env')} className="unifi-btn-secondary py-1.5 px-3 text-xs">
                <Plus className="w-3.5 h-3.5 text-violet-500" /> Add CPU/Env Graph
              </button>
              <button type="button" onClick={resetGraphs} className="unifi-btn-secondary py-1.5 px-2.5 text-xs" title="Reset ke 2 grafik default">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {graphs.map((g, gIdx) => (
              <DashboardGraphCard
                key={g.id}
                graph={g}
                index={gIdx}
                total={graphs.length}
                editLayout={editLayout}
                onMoveUp={() => moveGraph(gIdx, -1)}
                onMoveDown={() => moveGraph(gIdx, 1)}
                rawTelemetry={rawTelemetry}
                interfaces={allInterfaces}
                isEditing={editingId === g.id}
                onToggleEdit={() => setEditingId((cur) => (cur === g.id ? null : g.id))}
                onChange={(patch) => updateGraph(g.id, patch)}
                onRemove={graphs.length > 1 ? () => removeGraph(g.id) : null}
              />
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  // Details for inspected port
  const inspEth = inspectPort ? (netCfg?.ethernet || []).find((e) => e.name === inspectPort.name) : null;
  const inspBp = inspectPort ? (netCfg?.bridgePorts || []).find((b) => b.interface === inspectPort.name) : null;
  const inspAddrs = inspectPort ? (netCfg?.addresses || []).filter((a) => a.interface === inspectPort.name) : [];
  const inspSubVlans = inspectPort ? (netCfg?.vlans || []).filter((v) => v.interface === inspectPort.name) : [];
  const inspBrVlans = inspectPort
    ? (netCfg?.bridgeVlans || []).filter((bv) =>
        String(bv.tagged || '').includes(inspectPort.name) ||
        String(bv.untagged || '').includes(inspectPort.name) ||
        String(bv['current-tagged'] || '').includes(inspectPort.name) ||
        String(bv['current-untagged'] || '').includes(inspectPort.name)
      )
    : [];

  return (
    <div className="space-y-5">
      {/* Top Gateway Hero Banner */}
      <div className="unifi-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#006fff] to-cyan-500 flex items-center justify-center shadow-lg shadow-[#006fff]/20">
              <Server className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold tracking-tight">{probe?.identity || device.name}</h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Online
                </span>
                <span className="px-2 py-0.5 rounded-md text-xs font-mono bg-slate-100 dark:bg-[#222733] text-slate-600 dark:text-slate-300">
                  {probe?.board || device.board}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-500 dark:text-slate-400">
                <span>IP: <strong className="font-mono text-slate-700 dark:text-slate-200">{device.host}:{device.port}</strong></span>
                <span>RouterOS: <strong className="text-slate-700 dark:text-slate-200">{probe?.version || device.version || '-'}</strong></span>
                <span>Arch: <strong className="text-slate-700 dark:text-slate-200">{probe?.architecture || '-'}</strong></span>
                <span>Uptime: <strong className="font-mono text-slate-700 dark:text-slate-200">{uptime}</strong></span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditLayout((v) => !v)}
              className={`unifi-btn-secondary text-xs ${editLayout ? 'ring-2 ring-[#006fff]' : ''}`}
            >
              {editLayout ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <LayoutGrid className="w-3.5 h-3.5 text-[#006fff]" />}
              {editLayout ? 'Done Layout' : 'Edit Layout'}
            </button>
            <button onClick={() => onNavigate('capsman')} className="unifi-btn-secondary text-xs">
              <Radio className="w-3.5 h-3.5 text-[#006fff]" /> CAPsMAN
            </button>
            <button onClick={() => onNavigate('topology')} className="unifi-btn-secondary text-xs">
              <Network className="w-3.5 h-3.5 text-cyan-500" /> Topology
            </button>
            <button onClick={load} disabled={loading} className="unifi-btn-primary text-xs">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* KPI Resource Gauges */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5 pt-5 border-t border-slate-200/70 dark:border-[#242a35]">
          <GaugeCard
            icon={<Cpu className="w-4 h-4 text-[#006fff]" />}
            label="CPU Load"
            value={`${cpuLoad}%`}
            sub={`${probe?.cpuCount || '-'} cores @ ${probe?.cpuFrequency || '-'}`}
            pct={cpuLoad}
            color="bg-[#006fff]"
          />
          <GaugeCard
            icon={<MemoryStick className="w-4 h-4 text-violet-500" />}
            label="Memory"
            value={`${memPct}%`}
            sub={probe ? `${probe.totalMemMB - probe.freeMemMB} / ${probe.totalMemMB} MB` : '-'}
            pct={memPct}
            color="bg-violet-500"
          />
          <GaugeCard
            icon={<HardDrive className="w-4 h-4 text-cyan-500" />}
            label="Storage"
            value={`${hddPct}%`}
            sub={probe ? `${probe.freeHddMB} MB free` : '-'}
            pct={hddPct}
            color="bg-cyan-500"
          />
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#222834]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Live Throughput</span>
              <Activity className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><ArrowDownLeft className="w-3.5 h-3.5" /> RX</span>
                <span className="font-mono font-semibold text-sm">{formatBps(latest?.totalRxBps || 0)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-[#006fff]"><ArrowUpRight className="w-3.5 h-3.5" /> TX</span>
                <span className="font-mono font-semibold text-sm">{formatBps(latest?.totalTxBps || 0)}</span>
              </div>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#222834]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Clients & Neighbors</span>
              <Users className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold">{data?.boundLeaseCount ?? 0}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">DHCP active</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {data?.neighborCount ?? 0} MNDP neighbors discovered
            </div>
          </div>
        </div>
      </div>

      {/* Reorderable Dashboard Sections */}
      {sections.map((secKey, idx) => renderSection(secKey, idx))}

      {/* Port Config Inspector & Quick Edit Modal */}
      {inspectPort && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="unifi-card w-full max-w-2xl p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#242a35] pb-3">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  Port Config: <span className="font-mono text-[#006fff]">{inspectPort.name}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    inspectPort.disabled ? 'bg-rose-500/15 text-rose-500'
                    : inspectPort.running ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-500/15 text-slate-500'
                  }`}>
                    {inspectPort.disabled ? 'DISABLED' : inspectPort.running ? 'LINK UP' : 'NO LINK'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Detail konfigurasi interface, Ethernet, Bridge/PVID, VLAN, & IP</p>
              </div>
              <button type="button" onClick={() => setInspectPort(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Config Specs Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35]">
                <div className="text-[10px] text-slate-500 uppercase">Type / MAC</div>
                <div className="font-mono font-semibold mt-0.5">{inspectPort.type}</div>
                <div className="font-mono text-[11px] text-slate-500">{inspectPort['mac-address'] || '-'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35]">
                <div className="text-[10px] text-slate-500 uppercase">MTU / L2MTU</div>
                <div className="font-mono font-semibold mt-0.5">{inspectPort['actual-mtu'] || inspectPort.mtu || '-'} / {inspectPort.l2mtu || '-'}</div>
                <div className="font-mono text-[11px] text-slate-500">Speed: {inspEth?.speed || 'auto'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35]">
                <div className="text-[10px] text-slate-500 uppercase">Traffic Total</div>
                <div className="font-mono font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">↓ {formatBytes(inspectPort['rx-byte'])}</div>
                <div className="font-mono text-[11px] text-[#006fff]">↑ {formatBytes(inspectPort['tx-byte'])}</div>
              </div>
            </div>

            {/* Bridge, VLANs & IPs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35] space-y-1.5">
                <div className="font-semibold text-slate-600 dark:text-slate-300">Bridge & PVID Membership</div>
                {inspBp ? (
                  <div className="font-mono space-y-0.5">
                    <div>Bridge: <strong className="text-violet-500">{inspBp.bridge}</strong></div>
                    <div>PVID: <strong className="text-cyan-500">{inspBp.pvid || 1}</strong> · HW: {inspBp.hw || '-'}</div>
                    <div>Frame Types: {inspBp['frame-types'] || 'admit-all'}</div>
                  </div>
                ) : (
                  <div className="text-slate-500">Tidak tergabung di Bridge (Routed / Standalone port)</div>
                )}
                {inspBrVlans.length > 0 && (
                  <div className="pt-1 border-t border-slate-200/60 dark:border-[#242a35]">
                    <div className="text-[10px] uppercase text-slate-500">Bridge VLANs:</div>
                    {inspBrVlans.map((bv, i) => (
                      <div key={i} className="font-mono text-[11px]">
                        VLAN <strong>{bv['vlan-ids']}</strong> ({String(bv.tagged || '').includes(inspectPort.name) ? 'Tagged' : 'Untagged'})
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35] space-y-1.5">
                <div className="font-semibold text-slate-600 dark:text-slate-300">IP Addresses & Sub-VLANs</div>
                {inspAddrs.length > 0 ? (
                  <div className="font-mono text-emerald-600 dark:text-emerald-400 space-y-0.5">
                    {inspAddrs.map((a, i) => <div key={i}>{a.address} {a.comment ? `(${a.comment})` : ''}</div>)}
                  </div>
                ) : (
                  <div className="text-slate-500">Tidak ada IP langsung pada port ini</div>
                )}
                {inspSubVlans.length > 0 && (
                  <div className="pt-1 border-t border-slate-200/60 dark:border-[#242a35]">
                    <div className="text-[10px] uppercase text-slate-500">VLAN Interfaces di Port ini:</div>
                    {inspSubVlans.map((v, i) => (
                      <div key={i} className="font-mono text-[11px] text-[#006fff]">
                        {v.name} (ID: {v['vlan-id']})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Edit Port Form */}
            <form onSubmit={savePortConfig} className="pt-3 border-t border-slate-200 dark:border-[#242a35] space-y-3">
              <div className="font-semibold text-xs">Edit Konfigurasi Port</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Comment / Label Port</label>
                  <input className="unifi-input text-xs" placeholder="Contoh: Uplink ISP / AP Lantai 2" value={portEdit.comment} onChange={(e) => setPortEdit({ ...portEdit, comment: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">MTU</label>
                  <input className="unifi-input font-mono text-xs" value={portEdit.mtu} onChange={(e) => setPortEdit({ ...portEdit, mtu: e.target.value })} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={portEdit.disabled} onChange={(e) => setPortEdit({ ...portEdit, disabled: e.target.checked })} className="rounded" />
                  <span className="text-rose-500 font-medium">Matikan Port (Disable)</span>
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setInspectPort(null)} className="unifi-btn-secondary text-xs">Tutup</button>
                  <button type="submit" disabled={savingPort} className="unifi-btn-primary text-xs">
                    <Save className="w-3.5 h-3.5" /> {savingPort ? 'Saving...' : 'Simpan Config Port'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardGraphCard({
  graph, index, total, editLayout, onMoveUp, onMoveDown,
  rawTelemetry, interfaces, isEditing, onToggleEdit, onChange, onRemove
}) {
  const divisor = graph.unit === 'Kbps' ? 1e3 : 1e6;
  const chartData = rawTelemetry.slice(-(graph.windowSize || 40)).map((p) => {
    const ifaceRate = graph.iface && graph.iface !== '__all__' ? p.ifaceRates?.[graph.iface] : null;
    const rxBps = !graph.iface || graph.iface === '__all__' ? (p.totalRxBps || 0) : (ifaceRate?.rxBps || 0);
    const txBps = !graph.iface || graph.iface === '__all__' ? (p.totalTxBps || 0) : (ifaceRate?.txBps || 0);
    return {
      time: p.time || '',
      rxVal: Number((rxBps / divisor).toFixed(2)),
      txVal: Number((txBps / divisor).toFixed(2)),
      cpu: p.cpuLoad || 0,
      mem: p.memUsedPct || 0,
      envRxMbps: Number(((p.totalRxBps || 0) / 1e6).toFixed(2)),
    };
  });

  const isTraffic = graph.kind === 'traffic';
  const gradSuffix = graph.id.replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <div className="unifi-card p-5">
      <div className="flex items-center justify-between mb-3 gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">
            {isTraffic
              ? `${graph.title || 'Live Network Throughput'} (${graph.unit || 'Mbps'})`
              : `${graph.title || 'CPU, Memory & Environment Telemetry'}`}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {isTraffic ? (
              <>Source: <span className="font-mono text-cyan-600 dark:text-cyan-400">{graph.iface === '__all__' ? 'All Physical Interfaces' : graph.iface}</span> · {graph.windowSize || 40} pts</>
            ) : (
              <>Scale: {graph.envScale === '100' ? '0–100%' : 'Auto'} · {graph.windowSize || 40} pts</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs shrink-0">
          {editLayout && (
            <div className="inline-flex items-center gap-0.5 mr-1 px-1 py-0.5 rounded bg-[#006fff]/10">
              <button type="button" disabled={index === 0} onClick={onMoveUp} className="p-0.5 disabled:opacity-30" title="Geser Naik/Kiri">
                <ArrowUp className="w-3.5 h-3.5 text-[#006fff]" />
              </button>
              <button type="button" disabled={index === total - 1} onClick={onMoveDown} className="p-0.5 disabled:opacity-30" title="Geser Turun/Kanan">
                <ArrowDown className="w-3.5 h-3.5 text-[#006fff]" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleEdit}
            className={`unifi-btn-secondary py-1 px-2 text-[11px] ${isEditing ? 'ring-1 ring-[#006fff]' : ''}`}
            aria-label="Edit Graph"
          >
            {isEditing ? <Check className="w-3 h-3 text-emerald-500" /> : <SlidersHorizontal className="w-3 h-3" />}
            {isEditing ? 'Done' : 'Edit'}
          </button>
          {onRemove && (
            <button type="button" onClick={onRemove} className="unifi-btn-danger py-1 px-2 text-[11px]" title="Hapus Graph" aria-label="Remove Graph">
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {isEditing && (
        <div className="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {isTraffic && (
            <div>
              <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Interface Target</label>
              <select className="unifi-input py-1.5 text-xs font-mono" value={graph.iface} onChange={(e) => onChange({ iface: e.target.value })}>
                <option value="__all__">All Physical Interfaces (Total)</option>
                {interfaces.map((i) => (
                  <option key={i.name} value={i.name}>{i.name} ({i.type}){i.running ? ' • UP' : ''}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Custom Title</label>
            <input className="unifi-input py-1.5 text-xs" placeholder={isTraffic ? 'Live Network Throughput' : 'CPU, Memory & Environment'} value={graph.title || ''} onChange={(e) => onChange({ title: e.target.value })} />
          </div>
          {isTraffic ? (
            <>
              <div className="flex items-center gap-3">
                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Unit</label>
                  <select className="unifi-input py-1 text-xs" value={graph.unit || 'Mbps'} onChange={(e) => onChange({ unit: e.target.value })}>
                    <option value="Mbps">Mbps</option>
                    <option value="Kbps">Kbps</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">History</label>
                  <select className="unifi-input py-1 text-xs" value={graph.windowSize || 40} onChange={(e) => onChange({ windowSize: Number(e.target.value) })}>
                    <option value={20}>20 pts</option>
                    <option value={40}>40 pts</option>
                    <option value={60}>60 pts</option>
                  </select>
                </div>
              </div>
              <div className="flex items-end gap-4 pb-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={graph.showRx !== false} onChange={(e) => onChange({ showRx: e.target.checked })} className="rounded" />
                  <span>RX</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={graph.showTx !== false} onChange={(e) => onChange({ showTx: e.target.checked })} className="rounded" />
                  <span>TX</span>
                </label>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Y-Axis Scale</label>
                  <select className="unifi-input py-1 text-xs" value={graph.envScale || '100'} onChange={(e) => onChange({ envScale: e.target.value })}>
                    <option value="100">Fixed 0–100%</option>
                    <option value="auto">Auto Scale</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">History</label>
                  <select className="unifi-input py-1 text-xs" value={graph.windowSize || 40} onChange={(e) => onChange({ windowSize: Number(e.target.value) })}>
                    <option value={20}>20 pts</option>
                    <option value={40}>40 pts</option>
                    <option value={60}>60 pts</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={graph.showCpu !== false} onChange={(e) => onChange({ showCpu: e.target.checked })} className="rounded" />
                  <span>CPU %</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={graph.showMem !== false} onChange={(e) => onChange({ showMem: e.target.checked })} className="rounded" />
                  <span>RAM %</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={!!graph.showEnvRx} onChange={(e) => onChange({ showEnvRx: e.target.checked })} className="rounded" />
                  <span>Overlay Total RX (Mbps)</span>
                </label>
              </div>
            </>
          )}
        </div>
      )}

      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {isTraffic ? (
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id={`rxGrad-${gradSuffix}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id={`txGrad-${gradSuffix}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#006fff" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#006fff" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#242a35" opacity={0.4} />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={{ backgroundColor: '#161a22', borderColor: '#2a303c', borderRadius: 10, fontSize: 12 }} />
              {graph.showRx !== false && <Area type="monotone" dataKey="rxVal" name={`RX (${graph.unit || 'Mbps'})`} stroke="#10b981" fill={`url(#rxGrad-${gradSuffix})`} strokeWidth={2} />}
              {graph.showTx !== false && <Area type="monotone" dataKey="txVal" name={`TX (${graph.unit || 'Mbps'})`} stroke="#006fff" fill={`url(#txGrad-${gradSuffix})`} strokeWidth={2} />}
            </AreaChart>
          ) : (
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#242a35" opacity={0.4} />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis domain={graph.envScale === '100' ? [0, 100] : ['auto', 'auto']} tick={{ fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={{ backgroundColor: '#161a22', borderColor: '#2a303c', borderRadius: 10, fontSize: 12 }} />
              {graph.showCpu !== false && <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#006fff" fill="#006fff" fillOpacity={0.18} strokeWidth={2} />}
              {graph.showMem !== false && <Area type="monotone" dataKey="mem" name="RAM %" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.15} strokeWidth={2} />}
              {graph.showEnvRx && <Area type="monotone" dataKey="envRxMbps" name="Total RX (Mbps)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.12} strokeWidth={2} />}
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function GaugeCard({ icon, label, value, sub, pct, color }) {
  return (
    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#222834]">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-2xl font-bold">{value}</span>
      </div>
      <div className="w-full h-1.5 bg-slate-200 dark:bg-[#222733] rounded-full overflow-hidden mt-2">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
      </div>
      <div className="text-[11px] text-slate-500 mt-1 truncate">{sub}</div>
    </div>
  );
}
