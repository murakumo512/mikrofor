import React, { useEffect, useState } from 'react';
import { Shield, Plus, Trash2, RefreshCw, Copy, QrCode, KeyRound, X, Pencil, Save } from 'lucide-react';
import { api } from '../api';

export default function WireguardPage({ device, onNotify }) {
  const [data, setData] = useState({ supported: true, interfaces: [], peers: [] });
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(null);
  const [ifForm, setIfForm] = useState({ name: 'wg-enterprise', listenPort: 51820, mtu: 1420, ipAddress: '10.66.66.1/24', comment: '' });
  const [peerForm, setPeerForm] = useState({
    interface: '',
    allowedAddress: '10.66.66.2/32',
    endpointHost: '',
    dns: '1.1.1.1',
    clientAllowedIps: '0.0.0.0/0, ::/0',
    publicKey: '',
    comment: 'Laptop Admin',
  });
  const [generatedClient, setGeneratedClient] = useState(null);

  const load = async () => {
    if (!device) return;
    setLoading(true);
    try {
      const res = await api(`/devices/${device.id}/wireguard`);
      setData(res);
      if (res.interfaces?.length) {
        setPeerForm((f) => ({
          ...f,
          interface: f.interface || res.interfaces[0].name,
          endpointHost: f.endpointHost || device.host,
        }));
      }
    } catch (e) {
      onNotify?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [device?.id]);

  const addInterface = async (e) => {
    e.preventDefault();
    try {
      await api(`/devices/${device.id}/wireguard/interface`, { method: 'POST', body: ifForm });
      onNotify?.(`WireGuard interface ${ifForm.name} dibuat`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deleteInterface = async (name) => {
    if (!confirm(`Hapus WireGuard interface ${name}?`)) return;
    try {
      await api(`/devices/${device.id}/wireguard/interface`, { method: 'DELETE', body: { name } });
      onNotify?.(`WireGuard ${name} dihapus`, 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const addPeer = async (e) => {
    e.preventDefault();
    const selectedWg = data.interfaces.find((w) => w.name === peerForm.interface);
    try {
      const res = await api(`/devices/${device.id}/wireguard/peer`, {
        method: 'POST',
        body: {
          ...peerForm,
          endpointPort: selectedWg?.['listen-port'] || 51820,
          serverPublicKey: selectedWg?.['public-key'] || '',
        },
      });
      onNotify?.('WireGuard Peer berhasil ditambahkan', 'success');
      if (res.clientConfig) {
        setGeneratedClient(res);
      }
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const deletePeer = async (publicKey) => {
    if (!confirm('Hapus peer WireGuard ini?')) return;
    try {
      await api(`/devices/${device.id}/wireguard/peer`, { method: 'DELETE', body: { publicKey } });
      onNotify?.('Peer dihapus', 'success');
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      if (editModal.kind === 'interface') {
        await api(`/devices/${device.id}/wireguard/interface`, { method: 'PUT', body: editModal });
        onNotify?.(`WireGuard interface "${editModal.name}" diperbarui`, 'success');
      } else {
        await api(`/devices/${device.id}/wireguard/peer`, { method: 'PUT', body: editModal });
        onNotify?.('WireGuard peer diperbarui', 'success');
      }
      setEditModal(null);
      load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const copyText = (txt) => {
    navigator.clipboard.writeText(txt);
    onNotify?.('Disalin ke clipboard', 'success');
  };

  if (!data.supported) {
    return (
      <div className="unifi-card p-8 text-center space-y-2">
        <Shield className="w-10 h-10 text-amber-400 mx-auto" />
        <h3 className="font-bold">WireGuard Membutuhkan RouterOS v7+</h3>
        <p className="text-xs text-slate-400">
          Perangkat {device?.name} menjalankan RouterOS {data.version}. Pilih perangkat RouterOS v7 (seperti CCR2004) untuk mengelola WireGuard VPN.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">WireGuard Enterprise VPN</h2>
          <p className="text-xs text-slate-400">Kelola tunnel WireGuard, peers, dan auto-generate Client Config + QR Code</p>
        </div>
        <button onClick={load} disabled={loading} className="unifi-btn-secondary text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Interfaces Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={addInterface} className="unifi-card p-5 space-y-3">
          <div className="font-semibold text-sm flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#006fff]" /> New WireGuard Server
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Interface Name</label>
            <input className="unifi-input" required value={ifForm.name} onChange={(e) => setIfForm({ ...ifForm, name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Listen Port</label>
              <input className="unifi-input font-mono" type="number" value={ifForm.listenPort} onChange={(e) => setIfForm({ ...ifForm, listenPort: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">MTU</label>
              <input className="unifi-input font-mono" type="number" value={ifForm.mtu} onChange={(e) => setIfForm({ ...ifForm, mtu: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">VPN IP / Subnet (Optional)</label>
            <input className="unifi-input font-mono" placeholder="10.66.66.1/24" value={ifForm.ipAddress} onChange={(e) => setIfForm({ ...ifForm, ipAddress: e.target.value })} />
          </div>
          <button type="submit" className="unifi-btn-primary w-full">
            <Plus className="w-4 h-4" /> Create Interface
          </button>
        </form>

        <div className="lg:col-span-2 unifi-card p-5 space-y-3">
          <div className="font-semibold text-sm">Active WireGuard Interfaces ({data.interfaces.length})</div>
          <div className="space-y-3">
            {data.interfaces.map((w, i) => (
              <div key={i} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#10141b] border border-slate-200 dark:border-[#242a35] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{w.name}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-mono">
                      UDP :{w['listen-port']}
                    </span>
                    {w.ipAddresses?.map((ip) => (
                      <span key={ip} className="px-2 py-0.5 rounded bg-[#006fff]/15 text-[#006fff] text-[10px] font-mono">{ip}</span>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate flex items-center gap-1.5">
                    <KeyRound className="w-3 h-3 shrink-0" />
                    <span className="truncate">{w['public-key']}</span>
                    <button onClick={() => copyText(w['public-key'])} className="text-[#006fff] hover:underline shrink-0">Copy</button>
                  </div>
                </div>
                <div className="inline-flex gap-1.5">
                  <button
                    onClick={() => setEditModal({
                      kind: 'interface',
                      originalName: w.name,
                      name: w.name,
                      listenPort: Number(w['listen-port'] || 51820),
                      mtu: Number(w.mtu || 1420),
                      comment: w.comment || '',
                      disabled: !!w.disabled,
                    })}
                    className="unifi-btn-secondary py-1.5 px-2.5 text-xs"
                    title="Edit WireGuard Interface"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#006fff]" /> Edit
                  </button>
                  <button onClick={() => deleteInterface(w.name)} className="unifi-btn-danger">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
            {data.interfaces.length === 0 && (
              <div className="text-xs text-slate-500 py-8 text-center">Belum ada interface WireGuard</div>
            )}
          </div>
        </div>
      </div>

      {/* Add Peer with Auto QR */}
      <form onSubmit={addPeer} className="unifi-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold text-sm flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-400" /> Add Client Peer (Auto-Generate Keypair & QR Code)
            </div>
            <p className="text-xs text-slate-400">Kosongkan Public Key untuk auto-generate keypair + file .conf + QR code HP/Laptop</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div>
            <label className="text-xs text-slate-400 block mb-1">WG Interface</label>
            <select className="unifi-input" value={peerForm.interface} onChange={(e) => setPeerForm({ ...peerForm, interface: e.target.value })}>
              {data.interfaces.map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Client IP (/32)</label>
            <input className="unifi-input font-mono" required placeholder="192.168.222.10/32" value={peerForm.allowedAddress} onChange={(e) => setPeerForm({ ...peerForm, allowedAddress: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Public Endpoint IP</label>
            <input className="unifi-input font-mono" placeholder="222.124.22.44" value={peerForm.endpointHost} onChange={(e) => setPeerForm({ ...peerForm, endpointHost: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Client Name / Note</label>
            <input className="unifi-input" placeholder="iPhone Riel" value={peerForm.comment} onChange={(e) => setPeerForm({ ...peerForm, comment: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Public Key (Auto if empty)</label>
            <input className="unifi-input font-mono" placeholder="Auto-generate" value={peerForm.publicKey} onChange={(e) => setPeerForm({ ...peerForm, publicKey: e.target.value })} />
          </div>
          <button type="submit" className="unifi-btn-primary h-[38px]">
            <Plus className="w-4 h-4" /> Add Peer
          </button>
        </div>
      </form>

      {/* Peers Table */}
      <div className="unifi-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#242a35] font-semibold text-sm">
          WireGuard Peers ({data.peers.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-[#11151d] text-left text-slate-400">
                <th className="py-2.5 px-4">Interface</th>
                <th className="py-2.5 px-4">Comment / Name</th>
                <th className="py-2.5 px-4">Allowed Address</th>
                <th className="py-2.5 px-4">Public Key</th>
                <th className="py-2.5 px-4">Last Handshake</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#202632]">
              {data.peers.map((p, i) => (
                <tr key={i} className="hover:bg-slate-50 dark:hover:bg-[#1b202b]">
                  <td className="py-2.5 px-4 font-semibold">{p.interface}</td>
                  <td className="py-2.5 px-4">{p.comment || '-'}</td>
                  <td className="py-2.5 px-4 font-mono text-[#006fff]">{p['allowed-address']}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400 max-w-[200px] truncate">{p['public-key']}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400">{p['last-handshake'] || 'never'}</td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        onClick={() => setEditModal({
                          kind: 'peer',
                          originalPublicKey: p['public-key'],
                          interface: p.interface,
                          allowedAddress: p['allowed-address'] || '',
                          endpointAddress: p['endpoint-address'] || '',
                          endpointPort: p['endpoint-port'] || '',
                          persistentKeepalive: p['persistent-keepalive'] || '',
                          comment: p.comment || '',
                          disabled: !!p.disabled,
                        })}
                        className="unifi-btn-secondary py-1 px-2"
                        title="Edit Peer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#006fff]" />
                      </button>
                      <button onClick={() => deletePeer(p['public-key'])} className="unifi-btn-danger py-1 px-2">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {data.peers.length === 0 && (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Belum ada peer WireGuard</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit WireGuard Interface / Peer Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="unifi-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit WireGuard {editModal.kind === 'interface' ? 'Interface' : 'Peer'}</h3>
              <button type="button" onClick={() => setEditModal(null)} className="text-slate-400 hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            {editModal.kind === 'interface' ? (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Interface Name</label>
                  <input className="unifi-input" required value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Listen Port</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.listenPort} onChange={(e) => setEditModal({ ...editModal, listenPort: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">MTU</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.mtu} onChange={(e) => setEditModal({ ...editModal, mtu: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Comment</label>
                  <input className="unifi-input" value={editModal.comment} onChange={(e) => setEditModal({ ...editModal, comment: e.target.value })} />
                </div>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editModal.disabled} onChange={(e) => setEditModal({ ...editModal, disabled: e.target.checked })} className="rounded" />
                  <span>Disable WireGuard Interface</span>
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">WG Interface</label>
                  <select className="unifi-input" value={editModal.interface} onChange={(e) => setEditModal({ ...editModal, interface: e.target.value })}>
                    {data.interfaces.map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Allowed Address</label>
                  <input className="unifi-input font-mono" required value={editModal.allowedAddress} onChange={(e) => setEditModal({ ...editModal, allowedAddress: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Endpoint Address (Opsional)</label>
                    <input className="unifi-input font-mono" value={editModal.endpointAddress} onChange={(e) => setEditModal({ ...editModal, endpointAddress: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Endpoint Port</label>
                    <input className="unifi-input font-mono" type="number" value={editModal.endpointPort} onChange={(e) => setEditModal({ ...editModal, endpointPort: e.target.value })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Persistent Keepalive</label>
                    <input className="unifi-input font-mono" placeholder="25s" value={editModal.persistentKeepalive} onChange={(e) => setEditModal({ ...editModal, persistentKeepalive: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Comment / Name</label>
                    <input className="unifi-input" value={editModal.comment} onChange={(e) => setEditModal({ ...editModal, comment: e.target.value })} />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={editModal.disabled} onChange={(e) => setEditModal({ ...editModal, disabled: e.target.checked })} className="rounded" />
                  <span>Disable Peer</span>
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditModal(null)} className="unifi-btn-secondary">Cancel</button>
              <button type="submit" className="unifi-btn-primary"><Save className="w-3.5 h-3.5" /> Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Generated Client QR & Config Modal */}
      {generatedClient && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="unifi-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">WireGuard Client Profile Siap Pakai</h3>
              <button onClick={() => setGeneratedClient(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 items-center">
              {generatedClient.qrDataUrl && (
                <img src={generatedClient.qrDataUrl} alt="WireGuard QR" className="w-44 h-44 rounded-xl bg-white p-2 shrink-0" />
              )}
              <pre className="flex-1 w-full p-3 rounded-xl bg-[#0b0e14] text-emerald-400 font-mono text-[11px] overflow-x-auto border border-slate-800">
                {generatedClient.clientConfig}
              </pre>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => copyText(generatedClient.clientConfig)} className="unifi-btn-secondary">
                <Copy className="w-4 h-4" /> Copy Config
              </button>
              <button onClick={() => setGeneratedClient(null)} className="unifi-btn-primary">Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
