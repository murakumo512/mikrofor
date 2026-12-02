import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, Wifi, Cable, Pin } from 'lucide-react';
import { api } from '../api';

export default function ClientsPage({ device, onNotify }) {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/clients`);
      setClients(res.clients || []);
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const makeStatic = async (c) => {
    try {
      await api(`/devices/${device.id}/dhcp/lease/make-static`, {
        method: 'POST',
        body: { macAddress: c.mac, address: c.ip },
      });
      onNotify?.(`${c.ip} dijadikan static DHCP lease`, 'success');
      load();
    } catch (e) {
      onNotify?.(e.message, 'error');
    }
  };

  const filtered = clients.filter((c) => {
    if (filter !== 'all' && c.connectionType !== filter) return false;
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      (c.hostname || '').toLowerCase().includes(q) ||
      (c.ip || '').toLowerCase().includes(q) ||
      (c.mac || '').toLowerCase().includes(q) ||
      (c.interface || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Client Devices ({filtered.length})</h2>
          <p className="text-xs text-slate-400">Gabungan DHCP Leases, ARP Table & Wireless CAPsMAN Clients</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#161a22] p-1 border border-slate-200 dark:border-[#242a35]">
            {['all', 'wired', 'wifi'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition ${
                  filter === f ? 'bg-[#006fff] text-white' : 'text-slate-400'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="unifi-input pl-8 py-1.5 text-xs" placeholder="Cari host, IP, MAC..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="unifi-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#242a35] bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-3 px-4">Client Name</th>
                <th className="py-3 px-4">Connection</th>
                <th className="py-3 px-4">IP Address</th>
                <th className="py-3 px-4">MAC Address</th>
                <th className="py-3 px-4">Interface / SSID</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {filtered.map((c, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                  <td className="py-2.5 px-4 font-semibold">{c.hostname}</td>
                  <td className="py-2.5 px-4">
                    {c.connectionType === 'wifi' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                        <Wifi className="w-3 h-3" /> WiFi {c.signal ? `${c.signal}dBm` : ''}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#006fff]/15 text-[#006fff]">
                        <Cable className="w-3 h-3" /> Wired
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono">{c.ip || '-'}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400">{c.mac}</td>
                  <td className="py-2.5 px-4 text-slate-400">{c.ssid || c.interface || c.server || '-'}</td>
                  <td className="py-2.5 px-4 text-right">
                    {c.dynamic && c.server && (
                      <button onClick={() => makeStatic(c)} className="unifi-btn-secondary py-1 px-2 text-[11px]">
                        <Pin className="w-3 h-3 text-[#006fff]" /> Fix IP
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">Tidak ada client ditemukan</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
