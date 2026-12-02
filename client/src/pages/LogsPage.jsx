import React, { useEffect, useState } from 'react';
import {
  ScrollText, Search, RefreshCw, Download, Radio, ShieldBan, X, Calendar, Server
} from 'lucide-react';
import { api } from '../api';

export default function LogsPage({ device, liveSyslogEvents = [], onNotify }) {
  const [source, setSource] = useState('syslog'); // 'syslog' | 'router' | 'audit'
  const [syslogMeta, setSyslogMeta] = useState({ running: true, publicPort: 514, storageDir: '/app/data/syslog', totalReceived: 0, availableDates: [] });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [configuring, setConfiguring] = useState(false);

  // Filters
  const [q, setQ] = useState('');
  const [severity, setSeverity] = useState('all');
  const [category, setCategory] = useState('all');
  const [date, setDate] = useState('');
  const [syslogTargetHost, setSyslogTargetHost] = useState('192.168.100.100');
  const [selectedLog, setSelectedLog] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      if (source === 'syslog') {
        const params = new URLSearchParams({ q, severity, category, date, limit: '300' });
        const res = await api(`/syslog?${params.toString()}`);
        setSyslogMeta(res);
        setLogs(res.logs || []);
      } else if (source === 'router' && device) {
        const params = new URLSearchParams({ q, limit: '250' });
        const res = await api(`/devices/${device.id}/logs/live?${params.toString()}`);
        let list = res.logs || [];
        if (severity !== 'all') list = list.filter((l) => l.severity === severity);
        if (category !== 'all') list = list.filter((l) => l.category === category);
        setLogs(list);
      } else if (source === 'audit') {
        const res = await api('/audit?limit=200');
        let list = (res || []).map((a) => ({
          id: a.id,
          timestamp: a.timestamp,
          sourceIp: a.deviceName || 'Controller',
          severity: a.status === 'error' ? 'error' : 'info',
          category: a.module || 'system',
          action: a.action,
          message: `${a.action} by ${a.user} — ${a.command || a.detail || ''}`,
        }));
        if (q) list = list.filter((l) => l.message.toLowerCase().includes(q.toLowerCase()));
        setLogs(list);
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [source, device?.id, q, severity, category, date]);

  // Merge live WebSocket syslog events in real-time when viewing today's syslog without strict date filter
  useEffect(() => {
    if (source !== 'syslog' || date || liveSyslogEvents.length === 0) return;
    const latest = liveSyslogEvents[0];
    if (!latest) return;
    if (severity !== 'all' && latest.severity !== severity) return;
    if (category !== 'all' && latest.category !== category) return;
    if (q && !`${latest.message} ${latest.srcIp} ${latest.dstIp}`.toLowerCase().includes(q.toLowerCase())) return;
    setLogs((prev) => (prev[0]?.id === latest.id ? prev : [latest, ...prev.slice(0, 299)]));
    setSyslogMeta((m) => ({ ...m, totalReceived: (m.totalReceived || 0) + 1 }));
  }, [liveSyslogEvents]);

  const configureSyslog = async () => {
    if (!device) return;
    setConfiguring(true);
    try {
      await api(`/devices/${device.id}/syslog/configure`, {
        method: 'POST',
        body: { syslogHost: syslogTargetHost, syslogPort: syslogMeta.publicPort || 514 },
      });
      onNotify?.(`Remote Syslog aktif pada ${device.name} → ${syslogTargetHost}:${syslogMeta.publicPort || 514}!`, 'success');
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setConfiguring(false);
    }
  };

  const banFromLog = async (ip) => {
    if (!device || !ip) return;
    try {
      await api(`/devices/${device.id}/ids/ban`, {
        method: 'POST',
        body: { address: ip, timeout: '1d', comment: 'Banned from SOC Log Explorer' },
      });
      onNotify?.(`IP ${ip} diblokir di IPS Blacklist pada ${device.name}`, 'success');
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const exportCsv = () => {
    const headers = ['Timestamp', 'SourceDevice', 'Severity', 'Category', 'Action', 'SrcIP', 'DstIP', 'Protocol', 'Message'];
    const rows = logs.map((l) => [
      l.timestamp, l.sourceIp, l.severity, l.category, l.action || '', l.srcIp || '', l.dstIp || '', l.protocol || '',
      `"${String(l.message || '').replace(/"/g, '""')}"`,
    ].join(','));
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mikrofi-logs-${source}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header + Syslog Collector Status */}
      <div className="unifi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-[#006fff]" /> Centralized Syslog & Detailed SOC Log Explorer
          </h2>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Syslog Collector UDP :{syslogMeta.publicPort || 514}
            </span>
            <span>Storage: <strong className="font-mono text-slate-300">NFS {syslogMeta.storageDir}</strong></span>
            <span>Total Received: <strong className="font-mono text-slate-200">{syslogMeta.totalReceived}</strong></span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            className="unifi-input py-1.5 text-xs font-mono w-36"
            value={syslogTargetHost}
            onChange={(e) => setSyslogTargetHost(e.target.value)}
            title="IP Server Swarm Syslog"
          />
          <button onClick={configureSyslog} disabled={configuring || !device} className="unifi-btn-primary py-1.5 text-xs">
            <Radio className="w-3.5 h-3.5" /> {configuring ? 'Configuring...' : `Auto-Enable Syslog di ${device?.name || 'Router'}`}
          </button>
          <button onClick={exportCsv} className="unifi-btn-secondary py-1.5 text-xs">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* Source Tabs + Search + Multi-Facet Filters */}
      <div className="unifi-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#10141b] p-0.5 border border-slate-200 dark:border-[#242a35]">
          {[
            { id: 'syslog', label: 'Centralized Syslog (NFS)' },
            { id: 'router', label: `Router Live /log (${device?.name || ''})` },
            { id: 'audit', label: 'Controller Audit' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSource(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                source === t.id ? 'bg-[#006fff] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className="unifi-input pl-8 py-1.5 text-xs"
              placeholder="Search IP, port, prefix, message, user..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="unifi-input py-1.5 text-xs w-28" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="all">All Severity</option>
            <option value="critical">Critical</option>
            <option value="error">Error</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
          <select className="unifi-input py-1.5 text-xs w-32" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Category</option>
            <option value="ips">IDS / IPS</option>
            <option value="firewall">Firewall</option>
            <option value="auth">Auth / Login</option>
            <option value="dhcp">DHCP</option>
            <option value="wireless">Wireless/CAP</option>
            <option value="wireguard">WireGuard</option>
            <option value="system">System</option>
          </select>
          {source === 'syslog' && (syslogMeta.availableDates || []).length > 0 && (
            <select className="unifi-input py-1.5 text-xs font-mono w-32" value={date} onChange={(e) => setDate(e.target.value)}>
              <option value="">Today (Live)</option>
              {syslogMeta.availableDates.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          <button onClick={load} disabled={loading} className="unifi-btn-secondary p-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Log Table + Detail Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className={`${selectedLog ? 'xl:col-span-8' : 'xl:col-span-12'} unifi-card overflow-hidden`}>
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Severity</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Device</th>
                  <th className="py-2.5 px-3">Flow (Src → Dst)</th>
                  <th className="py-2.5 px-3">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {logs.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setSelectedLog(l)}
                    className={`cursor-pointer transition ${
                      selectedLog?.id === l.id ? 'bg-[#006fff]/15' : 'hover:bg-slate-50 dark:hover:bg-[#1b202b]'
                    }`}
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {l.timestamp?.includes('T') ? new Date(l.timestamp).toLocaleTimeString('id-ID', { hour12: false }) : l.timestamp}
                    </td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded uppercase text-[10px] font-bold ${
                        l.severity === 'critical' ? 'bg-rose-500/20 text-rose-400'
                          : l.severity === 'error' ? 'bg-orange-500/20 text-orange-400'
                          : l.severity === 'warning' ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-slate-500/15 text-slate-400'
                      }`}>
                        {l.severity}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <span className="px-1.5 py-0.5 rounded bg-[#006fff]/15 text-[#4da1ff] uppercase text-[10px] font-mono">
                        {l.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">{l.sourceIp}</td>
                    <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                      {l.srcIp ? (
                        <span>
                          <span className="text-amber-300">{l.srcIp}{l.srcPort ? `:${l.srcPort}` : ''}</span>
                          {l.dstIp && <span className="text-slate-500"> → <span className="text-cyan-300">{l.dstIp}{l.dstPort ? `:${l.dstPort}` : ''}</span></span>}
                        </span>
                      ) : <span className="text-slate-600">—</span>}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] max-w-md truncate text-slate-300">{l.message}</td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-500">
                      {source === 'syslog'
                        ? 'Belum ada event Syslog masuk. Klik "Auto-Enable Syslog" di kanan atas untuk mulai streaming log dari MikroTik ke NFS.'
                        : 'Tidak ada log yang cocok dengan filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Event Inspector Drawer */}
        {selectedLog && (
          <div className="xl:col-span-4 unifi-card p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#242a35] pb-3">
              <div className="font-bold text-sm">Detailed Event Inspector</div>
              <button onClick={() => setSelectedLog(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <DetailField label="Timestamp" value={selectedLog.timestamp} mono />
              <DetailField label="Source Router" value={selectedLog.sourceIp} mono />
              <DetailField label="Severity" value={selectedLog.severity?.toUpperCase()} />
              <DetailField label="Category" value={selectedLog.category?.toUpperCase()} />
              <DetailField label="Action / Prefix" value={selectedLog.prefix || selectedLog.action || '-'} mono />
              <DetailField label="Protocol" value={selectedLog.protocol || '-'} mono />
              <DetailField label="Source IP:Port" value={selectedLog.srcIp ? `${selectedLog.srcIp}${selectedLog.srcPort ? `:${selectedLog.srcPort}` : ''}` : '-'} mono />
              <DetailField label="Dest IP:Port" value={selectedLog.dstIp ? `${selectedLog.dstIp}${selectedLog.dstPort ? `:${selectedLog.dstPort}` : ''}` : '-'} mono />
              {selectedLog.inIface && <DetailField label="In Interface" value={selectedLog.inIface} mono />}
              {selectedLog.outIface && <DetailField label="Out Interface" value={selectedLog.outIface} mono />}
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Raw Syslog Payload</div>
              <pre className="p-3 rounded-xl bg-[#0b0e14] border border-slate-800 text-[11px] font-mono text-emerald-400 whitespace-pre-wrap break-all">
                {selectedLog.message}
              </pre>
            </div>
            {selectedLog.srcIp && (
              <button
                onClick={() => banFromLog(selectedLog.srcIp)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition"
              >
                <ShieldBan className="w-4 h-4" /> Ban {selectedLog.srcIp} in IPS Blacklist
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DetailField({ label, value, mono }) {
  return (
    <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#10141b] border border-slate-200/70 dark:border-[#242a35]">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className={`text-xs font-semibold mt-0.5 truncate ${mono ? 'font-mono' : ''}`}>{value || '-'}</div>
    </div>
  );
}
