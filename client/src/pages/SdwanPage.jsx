import React, { useEffect, useState } from 'react';
import {
  Waypoints, RefreshCw, Plus, Pencil, Save, X, Activity, ArrowDownLeft, ArrowUpRight,
  Copy, ShieldCheck, CheckCircle2, XCircle
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api, formatBps, formatBytes } from '../api';

export default function SdwanPage({ device, devices = [], telemetry = [], onNotify }) {
  const [data, setData] = useState({ supported: true, tunnels: [], netwatch: [], routes: [] });
  const [loading, setLoading] = useState(true);
  const [selectedTunnel, setSelectedTunnel] = useState('');
  const [showWizard, setShowWizard] = useState(false);
  const [wizResult, setWizResult] = useState(null);
  const [editModal, setEditModal] = useState(null);

  const [wiz, setWiz] = useState({
    tunnelName: 'sdwan-jogja-senayan',
    spokeDeviceId: 'manual',
    hubEndpoint: device?.host || '',
    listenPort: 51830,
    hubTunnelIp: '10.99.1.1/30',
    spokeTunnelIp: '10.99.1.2/30',
    hubLanSubnet: '192.168.10.0/24',
    spokeLanSubnet: '192.168.20.0/24',
    enableNetwatch: true,
  });

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/sdwan`);
      setData({
        supported: res.supported !== false,
        tunnels: res.tunnels || [],
        netwatch: res.netwatch || [],
        routes: res.routes || [],
      });
      if ((res.tunnels || []).length > 0 && !selectedTunnel) {
        setSelectedTunnel(res.tunnels[0].name);
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedTunnel('');
    setWiz((w) => ({ ...w, hubEndpoint: device?.host || w.hubEndpoint }));
    load();
  }, [device?.id]);

  const runWizard = async (e) => {
    e.preventDefault();
    try {
      const res = await api(`/devices/${device.id}/sdwan/hub-spoke`, { method: 'POST', body: wiz });
      onNotify?.(
        res.dualDeployed
          ? `SD-WAN "${res.tunnelName}" berhasil di-deploy otomatis ke Hub & Spoke!`
          : `SD-WAN Hub "${res.tunnelName}" siap! Copy script Spoke untuk router lawan.`,
        'success'
      );
      setShowWizard(false);
      if (res.spokeScript) setWizResult(res);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      if (editModal.kind === 'tunnel') {
        await api(`/devices/${device.id}/wireguard/interface`, { method: 'PUT', body: editModal });
        onNotify?.(`SD-WAN Tunnel "${editModal.name}" diperbarui`, 'success');
      } else {
        await api(`/devices/${device.id}/wireguard/peer`, { method: 'PUT', body: editModal });
        onNotify?.('SD-WAN Peer diperbarui', 'success');
      }
      setEditModal(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const latest = telemetry.length > 0 ? telemetry[telemetry.length - 1] : null;
  const activeTunnel = selectedTunnel || data.tunnels[0]?.name || '';
  const chartData = telemetry.slice(-40).map((p) => {
    const rate = activeTunnel ? p.ifaceRates?.[activeTunnel] : null;
    return {
      time: p.time || '',
      rxKbps: Number(((rate?.rxBps || 0) / 1e3).toFixed(1)),
      txKbps: Number(((rate?.txBps || 0) / 1e3).toFixed(1)),
    };
  });

  const otherDevices = devices.filter((d) => d.id !== device?.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Waypoints className="w-5 h-5 text-[#006fff]" /> SD-WAN Overlay & Traffic Monitor (WireGuard)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Pantau live traffic SD-WAN antar cabang (misal Jogja ↔ Senayan JKT), SLA Netwatch, edit tunnel/peer, & deploy 1-Klik Hub-and-Spoke.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowWizard(true)} className="unifi-btn-primary text-xs">
            <Plus className="w-4 h-4" /> 1-Click SD-WAN Hub-Spoke Wizard
          </button>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Live SD-WAN Tunnel Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.tunnels.map((t) => {
          const liveRate = latest?.ifaceRates?.[t.name];
          const sla = t.netwatch?.[0];
          const isSelected = activeTunnel === t.name;
          return (
            <div
              key={t.name}
              onClick={() => setSelectedTunnel(t.name)}
              className={`unifi-card p-4 space-y-3 cursor-pointer transition border-2 ${
                isSelected ? 'border-[#006fff] ring-2 ring-[#006fff]/15' : 'border-transparent'
              } ${t.disabled ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${t.disabled ? 'bg-rose-500' : t.running ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    {t.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    UDP :{t.listenPort} · {t.addresses.join(', ') || 'No IP'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditModal({
                      kind: 'tunnel',
                      originalName: t.name,
                      name: t.name,
                      listenPort: Number(t.listenPort || 51820),
                      mtu: Number(t.mtu || 1420),
                      comment: t.comment || '',
                      disabled: !!t.disabled,
                    });
                  }}
                  className="unifi-btn-secondary py-1 px-2 text-[11px]"
                  title="Edit SD-WAN Tunnel"
                >
                  <Pencil className="w-3 h-3 text-[#006fff]" /> Edit
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-[#10141b] p-2.5 rounded-xl border border-slate-200/70 dark:border-[#242a35]">
                <div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1"><ArrowDownLeft className="w-3 h-3 text-emerald-500" /> Live RX</div>
                  <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatBps(liveRate?.rxBps || 0)}</div>
                  <div className="text-[10px] font-mono text-slate-400">Total: {formatBytes(t.rxBytes)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1"><ArrowUpRight className="w-3 h-3 text-[#006fff]" /> Live TX</div>
                  <div className="font-mono font-bold text-[#006fff]">{formatBps(liveRate?.txBps || 0)}</div>
                  <div className="text-[10px] font-mono text-slate-400">Total: {formatBytes(t.txBytes)}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">Peers: <strong>{t.peers.length}</strong> · Routes: <strong>{t.routes.length}</strong></span>
                {sla ? (
                  <span className={`inline-flex items-center gap-1 font-bold ${sla.status === 'up' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                    {sla.status === 'up' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    SLA {String(sla.status || '').toUpperCase()}
                  </span>
                ) : (
                  <span className="text-slate-400">Klik untuk grafik</span>
                )}
              </div>

              {t.peers.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-[#242a35] space-y-1.5">
                  {t.peers.map((p, pi) => (
                    <div key={pi} className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{p.comment || p['endpoint-address'] || 'Peer'}</div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          {p['allowed-address']} · HS: {p['last-handshake'] || 'never'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditModal({
                            kind: 'peer',
                            originalPublicKey: p['public-key'],
                            interface: p.interface,
                            allowedAddress: p['allowed-address'] || '',
                            endpointAddress: p['endpoint-address'] || '',
                            endpointPort: p['endpoint-port'] || '',
                            persistentKeepalive: p['persistent-keepalive'] || '',
                            comment: p.comment || '',
                            disabled: !!p.disabled,
                          });
                        }}
                        className="unifi-btn-secondary py-0.5 px-1.5"
                        title="Edit SD-WAN Peer"
                      >
                        <Pencil className="w-3 h-3 text-[#006fff]" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {data.tunnels.length === 0 && (
          <div className="md:col-span-3 unifi-card p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada tunnel SD-WAN / WireGuard pada router ini. Klik <strong>1-Click SD-WAN Hub-Spoke Wizard</strong> di atas untuk membuat tunnel antar site (misal Jogja ↔ Senayan JKT).
          </div>
        )}
      </div>

      {/* Live SD-WAN Traffic Graph for Selected Tunnel */}
      {activeTunnel && (
        <div className="unifi-card p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-500" /> Live SD-WAN Tunnel Traffic: <span className="font-mono text-[#006fff]">{activeTunnel}</span> (Kbps)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Streaming real-time tiap 5 detik dari interface WireGuard terpilih</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#242a35" opacity={0.35} />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={{ backgroundColor: '#161a22', borderColor: '#2a303c', borderRadius: 10, fontSize: 12 }} />
                <Area type="monotone" dataKey="rxKbps" name="RX (Kbps)" stroke="#10b981" fill="#10b981" fillOpacity={0.2} strokeWidth={2} />
                <Area type="monotone" dataKey="txKbps" name="TX (Kbps)" stroke="#006fff" fill="#006fff" fillOpacity={0.2} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 1-Click Hub-and-Spoke Wizard Modal */}
      {showWizard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={runWizard} className="unifi-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#006fff]" /> 1-Click SD-WAN WireGuard Hub-and-Spoke
              </h3>
              <button type="button" onClick={() => setShowWizard(false)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="text-slate-500 block mb-1">Nama Tunnel SD-WAN <span className="text-rose-500">*</span></label>
                <input className="unifi-input font-mono" required value={wiz.tunnelName} onChange={(e) => setWiz({ ...wiz, tunnelName: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="text-slate-500 block mb-1">Spoke / Router Cabang Tujuan</label>
                <select className="unifi-input" value={wiz.spokeDeviceId} onChange={(e) => setWiz({ ...wiz, spokeDeviceId: e.target.value })}>
                  <option value="manual">Manual (Generate Script untuk Router Lawan)</option>
                  {otherDevices.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} ({d.host}) — Auto-Deploy 2 Arah!</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Hub Public IP / Domain <span className="text-rose-500">*</span></label>
                <input className="unifi-input font-mono" required value={wiz.hubEndpoint} onChange={(e) => setWiz({ ...wiz, hubEndpoint: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">UDP Port</label>
                <input className="unifi-input font-mono" type="number" value={wiz.listenPort} onChange={(e) => setWiz({ ...wiz, listenPort: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Hub Tunnel IP</label>
                <input className="unifi-input font-mono" value={wiz.hubTunnelIp} onChange={(e) => setWiz({ ...wiz, hubTunnelIp: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Spoke Tunnel IP</label>
                <input className="unifi-input font-mono" value={wiz.spokeTunnelIp} onChange={(e) => setWiz({ ...wiz, spokeTunnelIp: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Subnet LAN Hub (Jogja)</label>
                <input className="unifi-input font-mono" placeholder="192.168.10.0/24" value={wiz.hubLanSubnet} onChange={(e) => setWiz({ ...wiz, hubLanSubnet: e.target.value })} />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Subnet LAN Spoke (Senayan)</label>
                <input className="unifi-input font-mono" placeholder="192.168.20.0/24" value={wiz.spokeLanSubnet} onChange={(e) => setWiz({ ...wiz, spokeLanSubnet: e.target.value })} />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={wiz.enableNetwatch} onChange={(e) => setWiz({ ...wiz, enableNetwatch: e.target.checked })} className="rounded" />
              <span>Pasang Netwatch SLA Health Check otomatis</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowWizard(false)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary">Deploy SD-WAN</button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Spoke Script Result Modal */}
      {wizResult && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="unifi-card w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Script SD-WAN untuk Router Cabang (Spoke)</h3>
              <button type="button" onClick={() => setWizResult(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Paste script berikut ke Terminal RouterOS cabang (misal Senayan JKT):</p>
            <pre className="p-3 rounded-xl bg-[#0d1117] text-emerald-400 font-mono text-[11px] overflow-x-auto">{wizResult.spokeScript}</pre>
            <div className="flex justify-end gap-2">
              <button onClick={() => { navigator.clipboard.writeText(wizResult.spokeScript); onNotify?.('Script disalin', 'success'); }} className="unifi-btn-secondary text-xs">
                <Copy className="w-3.5 h-3.5" /> Copy Script
              </button>
              <button onClick={() => setWizResult(null)} className="unifi-btn-primary text-xs">Selesai</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit SD-WAN Tunnel / Peer Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit SD-WAN {editModal.kind === 'tunnel' ? 'Tunnel' : 'Peer'}</h3>
              <button type="button" onClick={() => setEditModal(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            {editModal.kind === 'tunnel' ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-500 block mb-1">Tunnel Name</label>
                  <input className="unifi-input font-mono" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">Listen Port</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.listenPort} onChange={(e) => setEditModal({ ...editModal, listenPort: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">MTU</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.mtu} onChange={(e) => setEditModal({ ...editModal, mtu: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="text-slate-500 block mb-1">Comment</label>
                  <input className="unifi-input" value={editModal.comment} onChange={(e) => setEditModal({ ...editModal, comment: e.target.value })} />
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editModal.disabled} onChange={(e) => setEditModal({ ...editModal, disabled: e.target.checked })} className="rounded" />
                  <span>Disable Tunnel</span>
                </label>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-500 block mb-1">Allowed Subnets (CIDR)</label>
                  <input className="unifi-input font-mono" required value={editModal.allowedAddress} onChange={(e) => setEditModal({ ...editModal, allowedAddress: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">Remote Endpoint IP</label>
                    <input className="unifi-input font-mono" value={editModal.endpointAddress} onChange={(e) => setEditModal({ ...editModal, endpointAddress: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Remote Port</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.endpointPort} onChange={(e) => setEditModal({ ...editModal, endpointPort: e.target.value })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">Keepalive</label>
                    <input className="unifi-input font-mono" placeholder="25s" value={editModal.persistentKeepalive} onChange={(e) => setEditModal({ ...editModal, persistentKeepalive: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Label / Site (misal Senayan JKT)</label>
                    <input className="unifi-input" value={editModal.comment} onChange={(e) => setEditModal({ ...editModal, comment: e.target.value })} />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editModal.disabled} onChange={(e) => setEditModal({ ...editModal, disabled: e.target.checked })} className="rounded" />
                  <span>Disable Peer</span>
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
