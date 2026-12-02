import React, { useEffect, useState } from 'react';
import { RefreshCw, Server, Router, Wifi, Laptop, Globe } from 'lucide-react';
import { api } from '../api';

export default function TopologyPage({ device, onNotify }) {
  const [topo, setTopo] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/topology`);
      setTopo(res);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  // Group neighbors by interface
  const groupedNeighbors = {};
  (topo?.neighbors || []).forEach((n) => {
    const k = n.interface || 'Other';
    if (!groupedNeighbors[k]) groupedNeighbors[k] = [];
    groupedNeighbors[k].push(n);
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">Network Topology Map</h2>
          <p className="text-xs text-slate-400">Auto-discovered dari MNDP Neighbors, CAPsMAN Remote APs & Active DHCP Leases</p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Map
        </button>
      </div>

      {!topo ? (
        <div className="unifi-card p-10 text-center text-slate-400">Memuat topologi jaringan...</div>
      ) : (
        <div className="unifi-card p-6 overflow-x-auto">
          <div className="min-w-[720px] flex flex-col items-center">
            {/* Internet Cloud */}
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-medium">
              <Globe className="w-4 h-4" /> WAN / Internet Uplink
            </div>
            <div className="w-px h-7 bg-gradient-to-b from-cyan-500/60 to-[#006fff]" />

            {/* Root Gateway Node */}
            <div className="px-6 py-4 rounded-2xl bg-gradient-to-br from-[#006fff]/15 to-cyan-500/10 border-2 border-[#006fff] shadow-lg shadow-[#006fff]/15 text-center min-w-[260px]">
              <div className="flex items-center justify-center gap-2 text-[#006fff] font-bold">
                <Server className="w-5 h-5" /> {topo.root.name}
              </div>
              <div className="text-xs text-slate-400 mt-1 font-mono">{topo.root.board} • {topo.root.host}</div>
              <div className="flex items-center justify-center gap-3 mt-2 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">v{topo.root.version}</span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">CPU {topo.root.cpuLoad}%</span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">RAM {topo.root.memUsedPct}%</span>
              </div>
            </div>

            <div className="w-px h-8 bg-slate-700" />

            {/* Branches */}
            <div className="w-full border-t border-slate-700/80 pt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Object.entries(groupedNeighbors).map(([iface, nodes]) => (
                <div key={iface} className="rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] p-4">
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200 dark:border-[#242a35]">
                    <span className="text-xs font-semibold text-[#006fff]">{iface}</span>
                    <span className="text-[11px] font-mono text-slate-400">{nodes.length} node(s)</span>
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {nodes.map((n, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-white dark:bg-[#161a22] border border-slate-200/70 dark:border-[#262d3a] flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                          {(n.running || '').includes('capsman') ? <Wifi className="w-4 h-4" /> : <Router className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{n.identity || n.address4 || 'Device'}</div>
                          <div className="text-[11px] font-mono text-slate-400 truncate">
                            {n.address4 || n['mac-address'] || '-'} • {n.board || n.platform || ''}
                          </div>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 shrink-0">
                          {(n.version || '').split(' ')[0] || 'UP'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* CAPsMAN Remote APs */}
              {topo.remoteCaps?.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#10141b] border border-emerald-500/30 p-4">
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200 dark:border-[#242a35]">
                    <span className="text-xs font-semibold text-emerald-400">CAPsMAN Managed APs</span>
                    <span className="text-[11px] font-mono text-slate-400">{topo.remoteCaps.length} AP</span>
                  </div>
                  <div className="space-y-2">
                    {topo.remoteCaps.map((c, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-white dark:bg-[#161a22] border border-emerald-500/20 flex items-center gap-3">
                        <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{c.identity || c.name}</div>
                          <div className="text-[11px] font-mono text-slate-400 truncate">{c.address} • {c.board || 'CAP'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Clients Summary */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] p-4">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200 dark:border-[#242a35]">
                  <span className="text-xs font-semibold text-amber-400">Active DHCP Clients</span>
                  <span className="text-[11px] font-mono text-slate-400">{topo.leases?.length || 0} shown</span>
                </div>
                <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                  {(topo.leases || []).slice(0, 20).map((l, i) => (
                    <div key={i} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#161a22] border border-slate-200/70 dark:border-[#242a35] flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Laptop className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{l['host-name'] || l.comment || l['mac-address']}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 ml-2">{l['active-address'] || l.address}</span>
                    </div>
                  ))}
                  {(!topo.leases || topo.leases.length === 0) && (
                    <div className="text-xs text-slate-500 py-4 text-center">Tidak ada lease aktif pada perangkat ini.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
