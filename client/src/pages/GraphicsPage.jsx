import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowUpRight, Cpu, Plus, Trash2, BarChart3 } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import { api, formatBps } from '../api';

const DEFAULT_CARDS = [
  { id: 'card-total', iface: '__TOTAL__', style: 'area' },
];

export default function GraphicsPage({ device, telemetry }) {
  const storageKey = `mikrofi_graphs_${device?.id || 'default'}`;
  const [routerIfaces, setRouterIfaces] = useState([]);
  const [newIface, setNewIface] = useState('__TOTAL__');
  const [cards, setCards] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_CARDS;
    } catch {
      return DEFAULT_CARDS;
    }
  });

  // Persist modular graph cards per router
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cards));
    } catch {}
  }, [cards, storageKey]);

  // Fetch complete list of interfaces immediately from the router
  useEffect(() => {
    if (!device) return;
    api(`/devices/${device.id}/interfaces`)
      .then((res) => {
        const list = (res.interfaces || []).map((i) => ({
          name: i.name,
          type: i.type,
          running: i.running,
          disabled: i.disabled,
        }));
        setRouterIfaces(list);
        if (list.length > 0) {
          const firstRunning = list.find((i) => i.running && !i.disabled) || list[0];
          setNewIface(firstRunning.name);
        }
      })
      .catch(() => {});
  }, [device?.id]);

  // Combine router interfaces + any interfaces seen in telemetry
  const allIfaceNames = useMemo(() => {
    const set = new Set(routerIfaces.map((i) => i.name).filter(Boolean));
    telemetry.forEach((p) => {
      if (p.ifaceRates) Object.keys(p.ifaceRates).forEach((k) => set.add(k));
    });
    return Array.from(set);
  }, [routerIfaces, telemetry]);

  const latest = telemetry.length ? telemetry[telemetry.length - 1] : null;
  const activeRates = latest?.ifaceRates ? Object.entries(latest.ifaceRates) : [];

  const cpuSeries = useMemo(() => {
    return telemetry.slice(-60).map((p) => ({
      time: p.time || '',
      cpu: p.cpuLoad || 0,
      mem: p.memUsedPct || 0,
    }));
  }, [telemetry]);

  const addGraphCard = (ifaceName = newIface) => {
    setCards((prev) => [
      ...prev,
      { id: 'g-' + Date.now() + Math.random().toString(36).slice(2, 5), iface: ifaceName, style: 'area' },
    ]);
  };

  const updateCard = (id, patch) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCard = (id) => {
    setCards((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div className="space-y-5">
      {/* Header & Modular Add Graph Controls */}
      <div className="unifi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#006fff]" /> Modular Traffic Graphics & Telemetry
          </h2>
          <p className="text-xs text-slate-400">
            Pilih interface dan tambahkan beberapa grafik real-time sekaligus pada <strong>{device?.name}</strong> ({allIfaceNames.length} interfaces terdeteksi)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className="unifi-input w-64 py-1.5 text-xs"
            value={newIface}
            onChange={(e) => setNewIface(e.target.value)}
          >
            <option value="__TOTAL__">All Physical Ports (Aggregate)</option>
            {allIfaceNames.map((n) => {
              const meta = routerIfaces.find((r) => r.name === n);
              return (
                <option key={n} value={n}>
                  {n} {meta?.type ? `(${meta.type})` : ''} {meta?.running ? '●' : ''}
                </option>
              );
            })}
          </select>
          <button onClick={() => addGraphCard(newIface)} className="unifi-btn-primary py-1.5 text-xs">
            <Plus className="w-4 h-4" /> Add Graph Card
          </button>
        </div>
      </div>

      {/* Modular Grid of Traffic Graphs */}
      <div className={`grid grid-cols-1 ${cards.length > 1 ? 'xl:grid-cols-2' : ''} gap-5`}>
        {cards.map((card) => {
          const series = telemetry.slice(-60).map((p) => {
            let rxBps = p.totalRxBps || 0;
            let txBps = p.totalTxBps || 0;
            if (card.iface !== '__TOTAL__') {
              rxBps = p.ifaceRates?.[card.iface]?.rxBps || 0;
              txBps = p.ifaceRates?.[card.iface]?.txBps || 0;
            }
            return {
              time: p.time || '',
              rxMbps: Number((rxBps / 1e6).toFixed(3)),
              txMbps: Number((txBps / 1e6).toFixed(3)),
            };
          });

          const curRx = card.iface === '__TOTAL__' ? latest?.totalRxBps : latest?.ifaceRates?.[card.iface]?.rxBps;
          const curTx = card.iface === '__TOTAL__' ? latest?.totalTxBps : latest?.ifaceRates?.[card.iface]?.txBps;
          const ChartComp = card.style === 'line' ? LineChart : AreaChart;

          return (
            <div key={card.id} className="unifi-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-[#006fff] shrink-0" />
                  <select
                    className="unifi-input py-1 px-2 text-xs font-semibold max-w-[230px]"
                    value={card.iface}
                    onChange={(e) => updateCard(card.id, { iface: e.target.value })}
                  >
                    <option value="__TOTAL__">All Physical Ports (Aggregate)</option>
                    {allIfaceNames.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="text-emerald-400 flex items-center gap-0.5">
                      <ArrowDownLeft className="w-3.5 h-3.5" /> {formatBps(curRx || 0)}
                    </span>
                    <span className="text-[#006fff] flex items-center gap-0.5">
                      <ArrowUpRight className="w-3.5 h-3.5" /> {formatBps(curTx || 0)}
                    </span>
                  </div>
                  <button
                    onClick={() => updateCard(card.id, { style: card.style === 'area' ? 'line' : 'area' })}
                    className="unifi-btn-secondary py-1 px-2 text-[11px]"
                    title="Toggle Area/Line"
                  >
                    {card.style === 'area' ? 'Area' : 'Line'}
                  </button>
                  {cards.length > 1 && (
                    <button onClick={() => removeCard(card.id)} className="unifi-btn-danger py-1 px-1.5" title="Remove Graph">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <ChartComp data={series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#242a35" opacity={0.4} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} unit="M" />
                    <Tooltip contentStyle={{ backgroundColor: '#161a22', borderColor: '#2a303c', borderRadius: 10, fontSize: 12 }} />
                    {card.style === 'line' ? (
                      <>
                        <Line type="monotone" dataKey="rxMbps" name="Download RX (Mbps)" stroke="#10b981" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="txMbps" name="Upload TX (Mbps)" stroke="#006fff" strokeWidth={2} dot={false} />
                      </>
                    ) : (
                      <>
                        <Area type="monotone" dataKey="rxMbps" name="Download RX (Mbps)" stroke="#10b981" fill="#10b981" fillOpacity={0.22} strokeWidth={2} />
                        <Area type="monotone" dataKey="txMbps" name="Upload TX (Mbps)" stroke="#006fff" fill="#006fff" fillOpacity={0.22} strokeWidth={2} />
                      </>
                    )}
                  </ChartComp>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>

      {/* CPU/RAM + Live Per-Interface Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="unifi-card p-5">
          <div className="font-semibold text-sm flex items-center gap-2 mb-4">
            <Cpu className="w-4 h-4 text-violet-400" /> System CPU & Memory (%)
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={cpuSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#242a35" opacity={0.4} />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={{ backgroundColor: '#161a22', borderColor: '#2a303c', borderRadius: 10, fontSize: 12 }} />
                <Line type="monotone" dataKey="cpu" name="CPU %" stroke="#006fff" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="mem" name="RAM %" stroke="#8b5cf6" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
            <span className="font-semibold text-sm">Live Per-Interface Rates</span>
            <span className="text-[11px] text-slate-400">Klik baris untuk tambah ke grafik</span>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2 px-4">Interface</th>
                  <th className="py-2 px-4">Type</th>
                  <th className="py-2 px-4 text-right">RX</th>
                  <th className="py-2 px-4 text-right">TX</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {activeRates
                  .sort((a, b) => (b[1].rxBps + b[1].txBps) - (a[1].rxBps + a[1].txBps))
                  .map(([name, r]) => (
                    <tr
                      key={name}
                      onClick={() => addGraphCard(name)}
                      className="cursor-pointer hover:bg-[#006fff]/10 transition"
                      title="Klik untuk menambah grafik interface ini"
                    >
                      <td className="py-2 px-4 font-medium flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${r.running ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                        {name}
                      </td>
                      <td className="py-2 px-4 text-slate-400">{r.type}</td>
                      <td className="py-2 px-4 text-right font-mono text-emerald-400">{formatBps(r.rxBps)}</td>
                      <td className="py-2 px-4 text-right font-mono text-[#006fff]">{formatBps(r.txBps)}</td>
                    </tr>
                  ))}
                {activeRates.length === 0 && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">Menunggu sample telemetry (5 detik)...</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
