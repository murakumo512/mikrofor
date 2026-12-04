# MikroFor — FortiOS-Style MikroTik Network Controller

**MikroFor** adalah web controller untuk mengelola banyak perangkat **MikroTik RouterOS (v6 & v7)** dalam satu konsol bergaya **FortiGate (FortiOS 7.6)** — lengkap dengan Firewall Policy, App Control & Drop All VPN (Cloudflare WARP, ExitLag, WireGuard/OpenVPN/L2TP/IPSec, DoH), PBR/Failover/Load Balancing PCC, SD-WAN WireGuard Hub-and-Spoke, Cisco-style Bridge/VLAN Switchport, Hotspot & Billing Warnet, CAPsMAN, IDS/IPS, Syslog Receiver, dan Multi-User RBAC per-Site.

> **Versi PDF Tutorial Lengkap:** Lihat [TUTORIAL_SETUP_MIKROFOR.pdf](./TUTORIAL_SETUP_MIKROFOR.pdf) di repository ini.

---

## Ringkasan Fitur Utama

- **1:1 FortiOS 7.6 Menu & Theme**: 8 grup menu accordion (`Dashboard`, `Network`, `Policy & Objects`, `Security Profiles`, `VPN`, `User & Authentication`, `WiFi & Switch Controller`, `Log & Report`) + 5 pilihan tema (`FortiOS 7.6`, `Jelly Pastel`, `Adminty`, `Dark Mode`, `Light Mode`).
- **Dashboard Multi-Graph & Port Manager**: Grafik telemetry real-time WebSocket yang bisa ditambah banyak & diedit per-interface, Mode Edit Layout (naik-turunkan box & grafik), Box On/Off Port langsung, dan Port Config Inspector.
- **Cisco-Style Bridge & VLAN**: Konfigurasi `switchport mode access / trunk / hybrid (native VLAN)` yang otomatis diterjemahkan ke MikroTik Bridge VLAN Filtering, serta dukungan Router-on-a-Stick (VLAN langsung di port fisik tanpa bridge).
- **SD-WAN (WireGuard Overlay) & Multi-ISP PBR**: 3-tab FortiOS (`SD-WAN Zones`, `SD-WAN Rules`, `Performance SLAs`), 1-Click Hub-and-Spoke Wizard antar 2 router, live traffic per tunnel, PBR Steering, Auto Failover, PCC Load Balancing, dan Netwatch.
- **NGFW Policy, Drop All VPN & Strict DNS Guard**: Firewall Policy top-down, katalog App Control (Streaming, Gaming, Social Media, **VPN & Proxy**: Cloudflare WARP, ExitLag, WireGuard/OpenVPN/L2TP/IPSec/Tailscale/ZeroTier, Nord/Proton/Psiphon/Tor, DoH/DoT), Virtual IPs (DNAT), Traffic Shapers (QoS), dan Strict DNS Guard per subnet.
- **Hotspot & Billing Warnet**: Generate voucher batch siap cetak, paket bandwidth & harga, batas waktu/kuota, top-up `+1h/+3h`, dan kick active sessions.
- **Multi-User RBAC Per-Site**: Role `superadmin`, `site_admin`, `operator`, dan `viewer` (Read-Only) dengan isolasi akses per Site.

---

## Bingung Arsitektur Proxmox? (1 PC Proxmox: Perlu 1 VM atau 2 VM?)

Pertanyaan paling sering muncul saat hanya punya **1 PC Baremetal dengan Proxmox**:

> *"Saya punya 1 PC, install Proxmox, lalu buat 1 VM untuk Portainer. Apakah NFS bisa langsung di VM itu juga, atau harus bikin 1 VM lagi khusus NFS?"*

### Jawaban Singkat & Rekomendasi

| Kondisi Hardware / Kebutuhan | Perlu NFS? | Arsitektur Terbaik |
|---|---|---|
| **1 PC Proxmox → 1 VM Docker/Portainer** (Single-Node) | **TIDAK PERLU NFS!** | **1 VM Ubuntu saja** (Docker + Portainer + folder lokal `/opt/mikrofor`). Lebih cepat, stabil, dan tanpa kerumitan jaringan NFS. |
| **1 PC Proxmox → 1 VM Portainer + NFS sekaligus** (Rencana nanti mau tambah VM Worker ke-2) | **Opsional** | **BISA dalam 1 VM yang sama** (install Docker + Portainer + `nfs-kernel-server` di 1 VM Ubuntu). Tidak wajib bikin VM baru. |
| **Multi-Node Docker Swarm** (2+ VM Worker di 1 atau beberapa host Proxmox) | **YA, perlu NFS** | Pisahkan **1 VM NFS Server** (Ubuntu/CasaOS/TrueNAS) + **VM Swarm Manager/Worker + Portainer** agar folder `/app/data` tersinkronisasi antar node. |

**Kesimpulan:**
- Jika kamu cuma menjalankan **1 VM Ubuntu** di 1 PC Proxmox → ikuti **Skenario A (Local Bind Mount — Tanpa NFS)**.
- Jika tetap ingin mencoba **NFS di VM yang sama** → ikuti **Skenario A + Bagian Opsional NFS di VM yang Sama**.
- Jika menggunakan **NFS Server terpisah + Docker Swarm + Portainer** → ikuti **Skenario B**.

---

## Skenario A — Setup di 1 PC Proxmox (1 VM Ubuntu + Portainer, Tanpa NFS Terpisah)

Cocok untuk 1 PC baremetal Proxmox. Paling mudah, cepat, dan minim error.

### 1. Buat 1 VM Ubuntu Server di Proxmox
- **OS**: Ubuntu Server 24.04 LTS
- **Spesifikasi minimal**: 2 vCPU, 2–4 GB RAM, 20–30 GB Disk
- **Network**: Bridge (`vmbr0`) dengan IP statis (misal `192.168.100.50/24`) yang bisa ping ke MikroTik.

### 2. Install Docker, Node.js & Portainer di VM Ubuntu
SSH ke VM Ubuntu (`ssh user@192.168.100.50`), lalu jalankan:

```bash
# 1. Update & install dependencies
sudo apt update && sudo apt install -y curl git ca-certificates

# 2. Install Docker Engine
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# 3. Install Portainer CE (Web UI di port 9443 HTTPS)
docker volume create portainer_data
docker run -d -p 8000:8000 -p 9443:9443 --name portainer --restart=always \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v portainer_data:/data \
  portainer/portainer-ce:latest
```

Akses Portainer di browser: `https://<IP-VM>:9443` dan buat akun admin Portainer.

### 3. Clone & Build MikroFor di `/opt/mikrofor`
```bash
sudo mkdir -p /opt/mikrofor
sudo chown -R $USER:$USER /opt/mikrofor
git clone https://github.com/murakumo512/mikrofor.git /opt/mikrofor
cd /opt/mikrofor

# Build frontend React (memakai Docker Node 20 agar tidak perlu install Node di host)
docker run --rm -v /opt/mikrofor:/app -w /app/client node:20-alpine sh -c "npm install && npm run build"

# Buat folder data & beri izin tulis
mkdir -p /opt/mikrofor/data/syslog
chmod -R 777 /opt/mikrofor/data
```

### 4. Deploy via Portainer Stack (Local Bind Mount)
1. Buka Portainer (`https://<IP-VM>:9443`) → pilih Environment **local** → **Stacks** → **+ Add stack**.
2. Beri nama stack: `mikrofor`.
3. Copy-paste isi file [`docker-compose.standalone.yml`](./docker-compose.standalone.yml):

```yaml
version: "3.8"

services:
  mikrofor:
    image: node:20-alpine
    container_name: mikrofor
    working_dir: /app
    restart: unless-stopped
    command: >
      sh -c "
      if [ ! -d node_modules/ssh2 ]; then
        npm install --omit=dev;
      fi &&
      npm start
      "
    environment:
      TZ: "Asia/Jakarta"
      NODE_ENV: "production"
      PORT: "8080"
      DATA_DIR: "/app/data"
      SYSLOG_DIR: "/app/data/syslog"
      SYSLOG_PORT: "5140"
      SYSLOG_PUBLIC_PORT: "514"
      ADMIN_USER: "admin"
      ADMIN_PASS: "GantiPasswordKuat123!"
      JWT_SECRET: "ganti-jwt-secret-acak-minimal-32-karakter"
      DEFAULT_GW_HOST: "192.168.88.1"
      DEFAULT_GW_PORT: "22"
      DEFAULT_GW_USER: "admin"
      DEFAULT_GW_PASS: "password-ssh-mikrotik"
      DEFAULT_ADOPT_USER: "admin"
      DEFAULT_ADOPT_PASS: "password-ssh-mikrotik"
    ports:
      - "8095:8080"
      - "514:5140/udp"
    volumes:
      - /etc/localtime:/etc/localtime:ro
      - /opt/mikrofor:/app
```

4. Klik **Deploy the stack**.
5. Tunggu ~15–30 detik (instalasi `node_modules` pertama kali), lalu buka:
   **`http://<IP-VM>:8095`**

### (Opsional) Jika Tetap Ingin Pasang NFS di VM yang Sama
Jika suatu saat kamu ingin menambah VM Worker ke-2 di Proxmox dan berbagi folder `/opt/mikrofor` dari VM ini:

```bash
sudo apt install -y nfs-kernel-server
echo "/opt/mikrofor 192.168.100.0/24(rw,sync,no_subtree_check,no_root_squash)" | sudo tee -a /etc/exports
sudo exportfs -ra
sudo systemctl enable --now nfs-kernel-server
```
> Ganti `192.168.100.0/24` dengan subnet LAN VM Proxmox kamu.

---

## Skenario B — Setup NFS Server Terpisah + Docker Swarm + Portainer

Cocok untuk lingkungan lab/production multi-node (misal 1 VM khusus Storage/NFS + 1 atau lebih VM Docker Swarm).

### Arsitektur
```text
[MikroTik Routers] <---SSH (TCP 22/custom)--- [Docker Swarm Node + Portainer]
       |                                               |
       +--- Remote Syslog (UDP 514) -------------------+
                                                       | NFSv4 Mount
                                                       v
                                          [NFS Server Terpisah]
                                    /home/mikrotik-controller (app + data)
```

### 1. Setup di VM NFS Server Terpisah (Misal IP: `192.168.200.2`)
```bash
# Install NFS Server
sudo apt update && sudo apt install -y nfs-kernel-server git curl

# Clone repo & build frontend
sudo mkdir -p /home/mikrotik-controller
sudo chown -R $USER:$USER /home/mikrotik-controller
git clone https://github.com/murakumo512/mikrofor.git /home/mikrotik-controller
cd /home/mikrotik-controller

# Build React frontend (via Node 20 / Docker)
# Jika Node.js 20 belum terinstall:
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
cd /home/mikrotik-controller/client && npm install && npm run build
cd /home/mikrotik-controller && npm install --omit=dev

# Buat folder data & pastikan permission writable oleh container
mkdir -p /home/mikrotik-controller/data/syslog
sudo chmod -R 777 /home/mikrotik-controller/data /home/mikrotik-controller/client/dist

# Konfigurasi /etc/exports (sesuaikan subnet Swarm Node kamu)
echo "/home/mikrotik-controller 192.168.0.0/16(rw,sync,no_subtree_check,no_root_squash)" | sudo tee -a /etc/exports
sudo exportfs -ra
sudo systemctl enable --now nfs-kernel-server
```

### 2. Setup di VM Docker Swarm + Portainer (Misal IP: `192.168.100.100`)
```bash
# Install Docker + nfs-common (WAJIB agar Docker bisa mount volume NFS!)
sudo apt update && sudo apt install -y curl nfs-common
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Inisialisasi Docker Swarm (jika belum)
sudo docker swarm init --advertise-addr 192.168.100.100

# Buat overlay network (sesuai docker-compose.portainer.yml)
sudo docker network create --driver overlay --attachable proxy-net

# Tes mount NFS dari Swarm node (opsional, untuk memastikan firewall tidak memblokir port 2049)
showmount -e 192.168.200.2
```

### 3. Deploy via Portainer Stack (Swarm Mode)
1. Buka Portainer → **Stacks** → **+ Add stack** → nama: `mikrofor`.
2. Gunakan isi [`docker-compose.portainer.yml`](./docker-compose.portainer.yml), lalu sesuaikan:
   - `node.hostname == <hostname-swarm-kamu>` (cek dengan `hostname` di VM Swarm)
   - `addr=192.168.200.2` → ganti dengan IP VM NFS Server kamu
   - `device: ":/home/mikrotik-controller"` → path export NFS kamu
   - `ADMIN_USER`, `ADMIN_PASS`, `JWT_SECRET`, dan `DEFAULT_GW_*`
3. Klik **Deploy the stack**.
4. Akses aplikasi di `http://192.168.100.100:8095`.

### 4. Cara Update Aplikasi di Masa Depan
- **Skenario A (Standalone)**:
  ```bash
  cd /opt/mikrofor && git pull
  docker run --rm -v /opt/mikrofor:/app -w /app/client node:20-alpine sh -c "npm install && npm run build"
  docker restart mikrofor
  ```
- **Skenario B (Swarm + NFS)**:
  - Jalankan `git pull` & `npm run build` di VM NFS (`/home/mikrotik-controller`).
  - Jika hanya mengubah frontend (`client/dist`), cukup hard-refresh browser (`Cmd+Shift+R`).
  - Jika mengubah backend (`server/`), jalankan di Swarm Manager:
    ```bash
    sudo docker service update --force mikrofor_mikrofi_controller
    ```

---

## Persiapan di Router MikroTik

Agar MikroFor bisa mengontrol router secara penuh:
1. **Aktifkan SSH** di MikroTik:
   ```routeros
   /ip service set ssh disabled=no port=22
   ```
2. **Buat user khusus controller** (group `full`):
   ```routeros
   /user add name=mikrofor password=PasswordKuat group=full
   ```
3. **(Opsional) Aktifkan Remote Syslog** (atau cukup klik tombol **Auto-Configure Syslog** di menu `Log & Report → Forward Traffic & Syslog`):
   ```routeros
   /system logging action add name=mikrofor-syslog target=remote remote=<IP-SERVER> remote-port=514
   /system logging add topics=firewall,info action=mikrofor-syslog
   ```

---

## Troubleshooting Umum

1. **Docker gagal mount NFS (`no such device` / `connection refused`)**
   - Pastikan paket `nfs-common` sudah terinstall di semua VM Docker/Swarm (`sudo apt install -y nfs-common`).
   - Pastikan port `2049/tcp` tidak diblokir firewall antara VM Docker dan VM NFS.
2. **Port `514/udp` bentrok (`address already in use`)**
   - Cek apakah `rsyslog` host memakai port 514 (`sudo ss -ulpn | grep 514`). Jika bentrok, ubah mapping port di compose menjadi `5140:5140/udp` dan arahkan `remote-port=5140` di MikroTik.
3. **Akses via HTTPS / Cloudflare Tunnel / Nginx Proxy Manager**
   - Arahkan reverse proxy ke `http://<IP-VM>:8095` dan **aktifkan WebSocket Support** agar grafik telemetry & live syslog berjalan real-time.
