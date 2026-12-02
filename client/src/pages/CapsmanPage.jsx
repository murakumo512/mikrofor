import React, { useEffect, useState } from 'react';
import {
  Wifi, Radio, Rocket, Copy, Download, RefreshCw, Power,
  Trash2, CheckCircle2, Terminal, Send, Signal
} from 'lucide-react';
import { api } from '../api';

export default function CapsmanPage({ device, devices, onNotify }) {
  const [mode, setMode] = useState('legacy');
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deployingCtrl, setDeployingCtrl] = useState(false);
  const [deployingAp, setDeployingAp] = useState(false);
  const [scriptTab, setScriptTab] = useState('apLegacy');
  const [scripts, setScripts] = useState(null);

  const [cfg, setCfg] = useState({
    name: 'ukdw-corp',
    ssid: 'UKDW-Enterprise',
    passphrase: 'ukdw2026secure',
    bridge: 'bridge',
    vlanId: '',
    localForwarding: true,
    country: 'indonesia',
    band: '2ghz-b/g/n',
    channelWidth: '20mhz',
    wifiBand: '2ghz-ax',
    wifiWidth: '20/40mhz',
    controllerIp: device?.host || '192.168.100.1',
    discoveryInterfaces: 'all',
    apBridge: 'bridge-cap',
    apUplink: 'ether1',
  });

  const [selectedAps, setSelectedAps] = useState({});
  const [adHocAp, setAdHocAp] = useState({ host: '', port: 22, username: 'ukdw', password: 'ukdw' });
  const [apResults, setApResults] = useState([]);

  const load = async (m = mode) => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/capsman?mode=${m}`);
      setState(res);
      if (res.bridges?.length && !res.bridges.includes(cfg.bridge)) {
        setCfg((c) => ({ ...c, bridge: res.bridges[0] }));
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCfg((c) => ({ ...c, controllerIp: device?.host || c.controllerIp }));
    load(mode);
  }, [device?.id, mode]);

  // Live preview of generated scripts whenever form changes
  useEffect(() => {
    if (!device) return;
    const t = setTimeout(async () => {
      try {
        const res = await api(`/devices/${device.id}/capsman/generate-script`, {
          method: 'POST',
          body: { ...cfg, mode },
        });
        setScripts(res);
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [cfg, mode, device?.id]);

  const toggleManager = async () => {
    const currentlyEnabled = state?.manager?.enabled === 'yes';
    try {
      await api(`/devices/${device.id}/capsman/toggle-manager`, {
        method: 'POST',
        body: { enabled: !currentlyEnabled, mode },
      });
      onNotify?.(`CAPsMAN Manager ${!currentlyEnabled ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
      load(mode);
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const handleDeployController = async (e) => {
    e.preventDefault();
    setDeployingCtrl(true);
    try {
      const res = await api(`/devices/${device.id}/capsman/deploy-controller`, {
        method: 'POST',
        body: { ...cfg, mode },
      });
      setScripts(res.scripts);
      onNotify?.(`CAPsMAN SSID "${cfg.ssid}" berhasil di-deploy ke ${device.name}!`, 'success');
      load(mode);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setDeployingCtrl(false);
    }
  };

  const handleDeployAps = async () => {
    const apDeviceIds = Object.entries(selectedAps).filter(([, v]) => v).map(([k]) => k);
    if (apDeviceIds.length === 0 && !adHocAp.host) {
      return onNotify?.('Pilih minimal 1 AP dari daftar atau masukkan IP AP manual', 'error');
    }
    setDeployingAp(true);
    setApResults([]);
    try {
      const res = await api(`/devices/${device.id}/capsman/deploy-ap`, {
        method: 'POST',
        body: {
          apDeviceIds,
          adHocAp: adHocAp.host ? adHocAp : null,
          controllerIp: cfg.controllerIp,
          apBridge: cfg.apBridge,
        },
      });
      setApResults(res.results || []);
      const okCount = (res.results || []).filter((r) => r.ok).length;
      onNotify?.(`Auto-Deploy AP selesai: ${okCount}/${(res.results || []).length} AP berhasil bergabung CAPsMAN`, 'success');
      setTimeout(() => load(mode), 2500);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setDeployingAp(false);
    }
  };

  const deleteConfig = async (name) => {
    if (!confirm(`Hapus CAPsMAN configuration ${name}?`)) return;
    try {
      await api(`/devices/${device.id}/capsman/config`, {
        method: 'DELETE',
        body: { name, mode },
      });
      onNotify?.(`Config ${name} dihapus`, 'success');
      load(mode);
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const activeScript =
    scriptTab === 'apLegacy'
      ? scripts?.apLegacyScript
      : scriptTab === 'apWifi'
      ? scripts?.apWifiScript
      : scriptTab === 'apReset'
      ? scripts?.apResetScript
      : scripts?.controllerScript;

  const copyScript = () => {
    if (!activeScript) return;
    navigator.clipboard.writeText(activeScript);
    onNotify?.('Script RouterOS disalin ke clipboard', 'success');
  };

  const downloadScript = () => {
    if (!activeScript) return;
    const blob = new Blob([activeScript], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `capsman-${scriptTab}-${cfg.name}.rsc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const managerEnabled = state?.manager?.enabled === 'yes';
  const otherDevices = (devices || []).filter((d) => d.id !== device?.id);

  return (
    <div className="space-y-5">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Enterprise CAPsMAN WiFi Controller</h2>
          <p className="text-xs text-slate-400">
            Auto-provisioning SSID ke Controller & AP secara langsung via SSH + Generator Script AP otomatis
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
            <button
              onClick={() => setMode('legacy')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition ${mode === 'legacy' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}
            >
              Legacy CAPsMAN (v6 / v7 wireless)
            </button>
            <button
              onClick={() => setMode('wifi')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition ${mode === 'wifi' ? 'bg-[#006fff] text-white' : 'text-slate-400'}`}
            >
              WiFi CAPsMAN (v7.13+ AX/QCOM)
            </button>
          </div>
          <button
            onClick={toggleManager}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition ${
              managerEnabled
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <Power className="w-3.5 h-3.5" /> Manager: {managerEnabled ? 'ENABLED' : 'DISABLED'}
          </button>
          <button onClick={() => load(mode)} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiBox label="Remote CAP APs" value={state?.remoteCaps?.length || 0} color="text-emerald-400" />
        <KpiBox label="Provisioned Radios" value={state?.interfaces?.length || 0} color="text-[#006fff]" />
        <KpiBox label="WiFi Clients" value={state?.registrations?.length || 0} color="text-cyan-400" />
        <KpiBox label="SSID Profiles" value={state?.configurations?.length || 0} color="text-violet-400" />
      </div>

      {/* Main 2-Column Enterprise Provisioning Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Controller SSID Builder */}
        <form onSubmit={handleDeployController} className="xl:col-span-5 unifi-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#006fff]" /> 1. Enterprise WiFi / SSID Config
            </div>
            <span className="text-[11px] font-mono text-slate-400">{device?.name}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Profile Name</label>
              <input className="unifi-input" required value={cfg.name} onChange={(e) => setCfg({ ...cfg, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">WiFi SSID</label>
              <input className="unifi-input font-semibold" required value={cfg.ssid} onChange={(e) => setCfg({ ...cfg, ssid: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-slate-400 block mb-1">WPA2/WPA3 Passphrase (kosongkan untuk Open WiFi)</label>
              <input className="unifi-input font-mono" value={cfg.passphrase} onChange={(e) => setCfg({ ...cfg, passphrase: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Controller Bridge</label>
              {state?.bridges?.length ? (
                <select className="unifi-input" value={cfg.bridge} onChange={(e) => setCfg({ ...cfg, bridge: e.target.value })}>
                  {state.bridges.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              ) : (
                <input className="unifi-input" value={cfg.bridge} onChange={(e) => setCfg({ ...cfg, bridge: e.target.value })} />
              )}
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">VLAN ID (Optional)</label>
              <input className="unifi-input font-mono" type="number" placeholder="e.g. 20" value={cfg.vlanId} onChange={(e) => setCfg({ ...cfg, vlanId: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Band</label>
              {mode === 'legacy' ? (
                <select className="unifi-input" value={cfg.band} onChange={(e) => setCfg({ ...cfg, band: e.target.value })}>
                  <option value="2ghz-b/g/n">2GHz B/G/N</option>
                  <option value="2ghz-onlyn">2GHz Only-N</option>
                  <option value="5ghz-a/n/ac">5GHz A/N/AC</option>
                </select>
              ) : (
                <select className="unifi-input" value={cfg.wifiBand} onChange={(e) => setCfg({ ...cfg, wifiBand: e.target.value })}>
                  <option value="2ghz-ax">2GHz AX</option>
                  <option value="2ghz-n">2GHz N</option>
                  <option value="5ghz-ax">5GHz AX</option>
                  <option value="5ghz-ac">5GHz AC</option>
                </select>
              )}
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Controller IP (untuk AP)</label>
              <input className="unifi-input font-mono" value={cfg.controllerIp} onChange={(e) => setCfg({ ...cfg, controllerIp: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">AP Bridge Name</label>
              <input className="unifi-input font-mono" value={cfg.apBridge} onChange={(e) => setCfg({ ...cfg, apBridge: e.target.value })} />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.localForwarding}
                  onChange={(e) => setCfg({ ...cfg, localForwarding: e.target.checked })}
                  className="rounded border-slate-600 text-[#006fff]"
                />
                Local Forwarding
              </label>
            </div>
          </div>

          <button type="submit" disabled={deployingCtrl} className="unifi-btn-primary w-full py-2.5">
            <Rocket className="w-4 h-4" /> {deployingCtrl ? 'Deploying to Controller...' : 'Auto-Deploy CAPsMAN to Controller'}
          </button>
        </form>

        {/* Right: Auto-Deploy to APs + Generated AP Command Studio */}
        <div className="xl:col-span-7 space-y-5">
          {/* 2. Auto-Deploy directly to APs */}
          <div className="unifi-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-400" /> 2. Auto-Deploy CAP Config Langsung ke AP (via SSH)
              </div>
              <button onClick={handleDeployAps} disabled={deployingAp} className="unifi-btn-primary text-xs">
                <Radio className="w-3.5 h-3.5" /> {deployingAp ? 'Pushing to APs...' : 'Push CAP Mode to AP'}
              </button>
            </div>

            {otherDevices.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {otherDevices.map((d) => (
                  <label
                    key={d.id}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
                      selectedAps[d.id]
                        ? 'bg-[#006fff]/15 border-[#006fff] text-[#006fff]'
                        : 'bg-slate-50 dark:bg-[#10141b] border-slate-200 dark:border-[#242a35]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!!selectedAps[d.id]}
                      onChange={(e) => setSelectedAps({ ...selectedAps, [d.id]: e.target.checked })}
                      className="rounded"
                    />
                    <span className="font-medium">{d.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">{d.host}</span>
                  </label>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <input className="unifi-input py-1.5 text-xs font-mono" placeholder="Atau IP AP (192.168.10.42)" value={adHocAp.host} onChange={(e) => setAdHocAp({ ...adHocAp, host: e.target.value })} />
              <input className="unifi-input py-1.5 text-xs font-mono" type="number" placeholder="Port (22)" value={adHocAp.port} onChange={(e) => setAdHocAp({ ...adHocAp, port: e.target.value })} />
              <input className="unifi-input py-1.5 text-xs" placeholder="User (ukdw)" value={adHocAp.username} onChange={(e) => setAdHocAp({ ...adHocAp, username: e.target.value })} />
              <input className="unifi-input py-1.5 text-xs" type="password" placeholder="Pass (ukdw)" value={adHocAp.password} onChange={(e) => setAdHocAp({ ...adHocAp, password: e.target.value })} />
            </div>

            {apResults.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {apResults.map((r, i) => (
                  <div key={i} className={`px-3 py-2 rounded-lg text-xs flex items-center justify-between ${r.ok ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                    <span><strong>{r.name}</strong> ({r.host})</span>
                    <span>{r.ok ? `OK (${r.apMode} • radios: ${(r.detectedRadios || ['wifi']).join(',')})` : r.error}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Generated AP & Controller Script Box */}
          <div className="unifi-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" /> 3. Auto-Generated RouterOS AP Commands
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={copyScript} className="unifi-btn-secondary py-1 px-2.5 text-xs">
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                <button onClick={downloadScript} className="unifi-btn-secondary py-1 px-2.5 text-xs">
                  <Download className="w-3.5 h-3.5" /> .rsc
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'apLegacy', label: 'AP Legacy (RB941/RB951/cAP)' },
                { id: 'apWifi', label: 'AP WiFi v7.13+ (AX/QCOM)' },
                { id: 'apReset', label: 'Reset Pure CAP Mode' },
                { id: 'controller', label: 'Controller Script' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setScriptTab(t.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                    scriptTab === t.id
                      ? 'bg-[#006fff] text-white'
                      : 'bg-slate-100 dark:bg-[#10141b] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <pre className="p-3.5 rounded-xl bg-[#0b0e14] text-emerald-400 font-mono text-[11px] leading-relaxed overflow-x-auto border border-slate-800 max-h-56">
              {activeScript || '# Mengenerate script RouterOS...'}
            </pre>
          </div>
        </div>
      </div>

      {/* Live CAPsMAN Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
            Active CAPsMAN Configurations ({state?.configurations?.length || 0})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">Config Name</th>
                  <th className="py-2.5 px-4">SSID</th>
                  <th className="py-2.5 px-4">Security / Datapath</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {(state?.configurations || []).map((c, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-4 font-semibold">{c.name}</td>
                    <td className="py-2.5 px-4 font-mono text-[#006fff]">{c.ssid}</td>
                    <td className="py-2.5 px-4 text-slate-400">{c.security || '-'} / {c.datapath || '-'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button onClick={() => deleteConfig(c.name)} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {(!state?.configurations || state.configurations.length === 0) && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">Belum ada SSID CAPsMAN aktif</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
            Connected Remote CAP APs ({state?.remoteCaps?.length || 0})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">Identity / Name</th>
                  <th className="py-2.5 px-4">IP Address</th>
                  <th className="py-2.5 px-4">Board</th>
                  <th className="py-2.5 px-4">Version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {(state?.remoteCaps || []).map((c, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-4 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {c.identity || c.name}
                    </td>
                    <td className="py-2.5 px-4 font-mono">{c.address}</td>
                    <td className="py-2.5 px-4">{c.board || '-'}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400">{c.version || '-'}</td>
                  </tr>
                ))}
                {(!state?.remoteCaps || state.remoteCaps.length === 0) && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">Belum ada Remote AP yang terhubung ke CAPsMAN</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Wireless Clients Registration Table */}
      {(state?.registrations?.length || 0) > 0 && (
        <div className="unifi-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm flex items-center gap-2">
            <Signal className="w-4 h-4 text-emerald-400" /> Connected WiFi Clients ({state.registrations.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                  <th className="py-2.5 px-4">MAC Address</th>
                  <th className="py-2.5 px-4">Interface / AP</th>
                  <th className="py-2.5 px-4">SSID</th>
                  <th className="py-2.5 px-4">Signal</th>
                  <th className="py-2.5 px-4">Uptime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
                {state.registrations.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{r['mac-address']}</td>
                    <td className="py-2.5 px-4">{r.interface}</td>
                    <td className="py-2.5 px-4 text-[#006fff]">{r.ssid || '-'}</td>
                    <td className="py-2.5 px-4 font-mono text-emerald-400">{r['rx-signal'] || r.signal || '-'} dBm</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400">{r.uptime || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiBox({ label, value, color }) {
  return (
    <div className="unifi-card p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
    </div>
  );
}
