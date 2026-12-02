import React, { useEffect, useState } from 'react';
import { Terminal, Play, History, RefreshCw } from 'lucide-react';
import { api } from '../api';

const PRESETS = [
  '/system resource print',
  '/ip address print',
  '/ip dhcp-server lease print',
  '/interface print stats',
  '/ip firewall nat print',
  '/log print where topics~"error|warning|caps"',
];

export default function TerminalAuditPage({ device, onNotify }) {
  const [cmd, setCmd] = useState('/system resource print');
  const [history, setHistory] = useState([]);
  const [running, setRunning] = useState(false);
  const [audit, setAudit] = useState([]);

  const loadAudit = async () => {
    try {
      const res = await api('/audit?limit=50');
      setAudit(res || []);
    } catch {}
  };

  useEffect(() => { loadAudit(); }, []);

  const runCmd = async (commandToRun = cmd) => {
    if (!device || !commandToRun.trim()) return;
    setRunning(true);
    try {
      const res = await api(`/devices/${device.id}/terminal`, {
        method: 'POST',
        body: { command: commandToRun },
      });
      setHistory((h) => [
        { ts: new Date().toLocaleTimeString(), cmd: commandToRun, out: res.stdout || res.stderr || '(no output)' },
        ...h,
      ]);
      loadAudit();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* RouterOS Terminal */}
      <div className="xl:col-span-7 unifi-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold text-sm flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#006fff]" /> RouterOS Web Terminal — {device?.name}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => { setCmd(p); runCmd(p); }}
              className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#10141b] hover:bg-[#006fff]/15 hover:text-[#006fff] border border-slate-200 dark:border-[#242a35] font-mono text-[11px] transition"
            >
              {p}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); runCmd(); }} className="flex gap-2">
          <input
            className="unifi-input font-mono text-xs"
            placeholder="Ketik perintah RouterOS, misal: /ip route print"
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
          />
          <button type="submit" disabled={running} className="unifi-btn-primary shrink-0">
            <Play className="w-4 h-4" /> {running ? 'Running...' : 'Run'}
          </button>
        </form>

        <div className="space-y-3 max-h-[460px] overflow-y-auto">
          {history.map((h, i) => (
            <div key={i} className="rounded-xl bg-[#0b0e14] border border-slate-800 p-3 font-mono text-xs">
              <div className="text-[#006fff] mb-1.5 flex justify-between">
                <span>[{device?.name}] &gt; {h.cmd}</span>
                <span className="text-slate-500 text-[10px]">{h.ts}</span>
              </div>
              <pre className="text-slate-200 whitespace-pre-wrap break-all text-[11px] leading-relaxed">{h.out}</pre>
            </div>
          ))}
          {history.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500 bg-[#0b0e14] rounded-xl border border-slate-800 font-mono">
              Siap menerima perintah RouterOS CLI...
            </div>
          )}
        </div>
      </div>

      {/* Enterprise Audit Log */}
      <div className="xl:col-span-5 unifi-card overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] flex items-center justify-between">
          <span className="font-semibold text-sm flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" /> Enterprise Audit Log
          </span>
          <button onClick={loadAudit} className="unifi-btn-secondary py-1 px-2 text-xs">
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
        <div className="divide-y divide-slate-200/70 dark:divide-[#202632] max-h-[560px] overflow-y-auto">
          {audit.map((a) => (
            <div key={a.id} className="p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-[#006fff]/15 text-[#006fff] mr-1.5">{a.module}</span>
                  {a.action}
                </span>
                <span className="text-[10px] font-mono text-slate-500">{new Date(a.timestamp).toLocaleTimeString()}</span>
              </div>
              <div className="text-slate-400">{a.deviceName || 'Controller'} • by {a.user}</div>
              {(a.command || a.detail) && (
                <div className="font-mono text-[10px] text-slate-500 truncate">{a.command || a.detail}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
