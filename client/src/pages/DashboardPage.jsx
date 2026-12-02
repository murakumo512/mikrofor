import React, { useEffect, useState } from 'react';
import {
  Activity, Cpu, HardDrive, MemoryStick, RefreshCw, Users, Radio,
  ArrowDownLeft, ArrowUpRight, Server, Power, CheckCircle2, XCircle, Network,
  SlidersHorizontal, Check, Layers, Plus, Trash2, RotateCcw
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

export default function DashboardPage({ device, telemetry, onNotify, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [graphs, setGraphs] = useState(DEFAULT_GRAPHS);

  useEffect(() => {
    if (!device?.id) return;
    try {
      const saved = localStorage.getItem(`mikrofi_dash_graphs_${device.id}`);
      const parsed = saved ? JSON.parse(saved) : null;
      setGraphs(Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_GRAPHS);
    } catch {
      setGraphs(DEFAULT_GRAPHS);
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
      const res = await api(`/devices/${device.id}/overview`);
      setData(res);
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
    const actionLabel = iface.disabled ? 'ENABLE' : 'DISABLE';
    if (!confirm(`${actionLabel} interface "${iface.name}"?\n(Hati-hati: men-disable interface WAN/uplink akan memutus akses remote!)`)) {
      return;
    }
    setToggling(iface.name);
    try {
      await api(`/devices/${device.id}/interfaces/${encodeURIComponent(iface.name)}/toggle`, {
        method: 'POST',
        body: { disabled: !iface.disabled },
      });
      onNotify?.(`Interface ${iface.name} ${iface.disabled ? 'enabled' : 'disabled'}`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setToggling('');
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

  const physicalPorts = (data?.interfaces || []).filter(
    (i) => i.type === 'ether' || (i.name || '').toLowerCase().includes('sfp')
  );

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
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold tracking-tight">{probe?.identity || device.name}</h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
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

          <div className="flex items-center gap-2">
            <button onClick={() => onNavigate('capsman')} className="unifi-btn-secondary text-xs">
              <Radio className="w-3.5 h-3.5 text-[#006fff]" /> CAPsMAN
            </button>
            <button onClick={() => onNavigate('topology')} className="unifi-btn-secondary text-xs">
              <Network className="w-3.5 h-3.5 text-cyan-400" /> Topology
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
            icon={<MemoryStick className="w-4 h-4 text-violet-400" />}
            label="Memory"
            value={`${memPct}%`}
            sub={probe ? `${probe.totalMemMB - probe.freeMemMB} / ${probe.totalMemMB} MB` : '-'}
            pct={memPct}
            color="bg-violet-500"
          />
          <GaugeCard
            icon={<HardDrive className="w-4 h-4 text-cyan-400" />}
            label="Storage"
            value={`${hddPct}%`}
            sub={probe ? `${probe.freeHddMB} MB free` : '-'}
            pct={hddPct}
            color="bg-cyan-500"
          />
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#222834]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Live Throughput</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-emerald-400"><ArrowDownLeft className="w-3.5 h-3.5" /> RX</span>
                <span className="font-mono font-semibold text-sm">{formatBps(latest?.totalRxBps || 0)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-[#006fff]"><ArrowUpRight className="w-3.5 h-3.5" /> TX</span>
                <span className="font-mono font-semibold text-sm">{formatBps(latest?.totalTxBps || 0)}</span>
              </div>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#222834]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Clients & Neighbors</span>
              <Users className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold">{data?.boundLeaseCount ?? 0}</span>
              <span className="text-xs text-slate-400">DHCP active</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {data?.neighborCount ?? 0} MNDP neighbors discovered
            </div>
          </div>
        </div>
      </div>

      {/* UniFi Physical Port Panel */}
      {physicalPorts.length > 0 && (
        <div className="unifi-card p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">Port Manager (Physical Interfaces)</h3>
              <p className="text-xs text-slate-400">Hijau = Link Up, Abu = Down, Merah = Disabled. Klik port untuk Enable/Disable.</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-slate-400">
                {physicalPorts.filter((p) => p.running).length} / {physicalPorts.length} Active
              </span>
              <button
                onClick={() => onNavigate('ip')}
                className="unifi-btn-secondary py-1 px-2.5 text-[11px]"
                title="Lihat detail config Port, Bridge, & VLAN"
              >
                <Layers className="w-3.5 h-3.5 text-cyan-400" /> Port / Bridge / VLAN Config
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-9 gap-2">
            {physicalPorts.map((p) => {
              const isSfp = (p.name || '').toLowerCase().includes('sfp');
              const rate = latest?.ifaceRates?.[p.name];
              const ledColor = p.disabled
                ? 'bg-rose-500'
                : p.running
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                : 'bg-slate-600';
              return (
                <button
                  key={p.name}
                  onClick={() => toggleIface(p)}
                  disabled={toggling === p.name}
                  title={`${p.name}\nRX: ${formatBytes(p['rx-byte'])}\nTX: ${formatBytes(p['tx-byte'])}\nKlik untuk toggle`}
                  className={`group text-left p-2.5 rounded-lg border transition ${
                    p.disabled
                      ? 'bg-rose-500/5 border-rose-500/30'
                      : p.running
                      ? 'bg-emerald-500/5 border-emerald-500/30 hover:border-emerald-400'
                      : 'bg-slate-50 dark:bg-[#10141b] border-slate-200 dark:border-[#242a35] hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`w-2 h-2 rounded-full ${ledColor}`} />
                    <span className="text-[10px] font-mono uppercase text-slate-400">
                      {isSfp ? 'SFP+' : 'RJ45'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold truncate">{p.name}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                    {rate ? `↓${formatBps(rate.rxBps)}` : p.running ? 'LINK UP' : p.disabled ? 'DISABLED' : 'NO LINK'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dynamic Multi-Graph Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Live Telemetry Graphs ({graphs.length})</h3>
            <p className="text-xs text-slate-400">Tambah grafik sebanyak yang dibutuhkan untuk memantau tiap interface, VLAN, atau resource.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => addGraph('traffic')} className="unifi-btn-primary py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" /> Add Traffic Graph
            </button>
            <button type="button" onClick={() => addGraph('env')} className="unifi-btn-secondary py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5 text-violet-400" /> Add CPU/Env Graph
            </button>
            <button type="button" onClick={resetGraphs} className="unifi-btn-secondary py-1.5 px-2.5 text-xs" title="Reset ke 2 grafik default">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {graphs.map((g) => (
            <DashboardGraphCard
              key={g.id}
              graph={g}
              rawTelemetry={rawTelemetry}
              interfaces={data?.interfaces || []}
              isEditing={editingId === g.id}
              onToggleEdit={() => setEditingId((cur) => (cur === g.id ? null : g.id))}
              onChange={(patch) => updateGraph(g.id, patch)}
              onRemove={graphs.length > 1 ? () => removeGraph(g.id) : null}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DashboardGraphCard({ graph, rawTelemetry, interfaces, isEditing, onToggleEdit, onChange, onRemove }) {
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
          <p className="text-xs text-slate-400 truncate">
            {isTraffic ? (
              <>Source: <span className="font-mono text-cyan-400">{graph.iface === '__all__' ? 'All Physical Interfaces' : graph.iface}</span> · {graph.windowSize || 40} pts</>
            ) : (
              <>Scale: {graph.envScale === '100' ? '0–100%' : 'Auto'} · {graph.windowSize || 40} pts</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-xs shrink-0">
          {isTraffic ? (
            <>
              {graph.showRx !== false && <span className="flex items-center gap-1 text-emerald-400"><span className="w-2 h-2 rounded-full bg-emerald-400" /> RX</span>}
              {graph.showTx !== false && <span className="flex items-center gap-1 text-[#006fff]"><span className="w-2 h-2 rounded-full bg-[#006fff]" /> TX</span>}
            </>
          ) : (
            <>
              {graph.showCpu !== false && <span className="flex items-center gap-1 text-[#006fff]"><span className="w-2 h-2 rounded-full bg-[#006fff]" /> CPU</span>}
              {graph.showMem !== false && <span className="flex items-center gap-1 text-violet-400"><span className="w-2 h-2 rounded-full bg-violet-400" /> RAM</span>}
              {graph.showEnvRx && <span className="flex items-center gap-1 text-amber-400"><span className="w-2 h-2 rounded-full bg-amber-400" /> RX</span>}
            </>
          )}
          <button
            type="button"
            onClick={onToggleEdit}
            className={`unifi-btn-secondary py-1 px-2 text-[11px] ${isEditing ? 'ring-1 ring-[#006fff]' : ''}`}
            aria-label="Edit Graph"
          >
            {isEditing ? <Check className="w-3 h-3 text-emerald-400" /> : <SlidersHorizontal className="w-3 h-3" />}
            {isEditing ? 'Done' : 'Edit'}
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="unifi-btn-danger py-1 px-2 text-[11px]"
              title="Hapus Graph"
              aria-label="Remove Graph"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {isEditing && (
        <div className="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {isTraffic && (
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Interface Target</label>
              <select
                className="unifi-input py-1.5 text-xs font-mono"
                value={graph.iface}
                onChange={(e) => onChange({ iface: e.target.value })}
              >
                <option value="__all__">All Physical Interfaces (Total)</option>
                {interfaces.map((i) => (
                  <option key={i.name} value={i.name}>
                    {i.name} ({i.type}){i.running ? ' • UP' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Custom Title</label>
            <input
              className="unifi-input py-1.5 text-xs"
              placeholder={isTraffic ? 'Live Network Throughput' : 'CPU, Memory & Environment'}
              value={graph.title || ''}
              onChange={(e) => onChange({ title: e.target.value })}
            />
          </div>
          {isTraffic ? (
            <>
              <div className="flex items-center gap-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Unit</label>
                  <select className="unifi-input py-1 text-xs" value={graph.unit || 'Mbps'} onChange={(e) => onChange({ unit: e.target.value })}>
                    <option value="Mbps">Mbps</option>
                    <option value="Kbps">Kbps</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">History</label>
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
                  <label className="text-[11px] text-slate-400 block mb-1">Y-Axis Scale</label>
                  <select className="unifi-input py-1 text-xs" value={graph.envScale || '100'} onChange={(e) => onChange({ envScale: e.target.value })}>
                    <option value="100">Fixed 0–100%</option>
                    <option value="auto">Auto Scale</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">History</label>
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
      <div className="flex items-center justify-between text-xs text-slate-400">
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
