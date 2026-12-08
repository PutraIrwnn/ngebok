# NGEBOK — Meja Kartu Remi Tradisional

Game kartu remi **108 kartu (2 dek + 4 Joker), 4 pemain, tanpa cangkul** berbasis web & PWA (*mobile-first* Android portrait/landscape dan desktop), lengkap dengan mode Solo vs Bot bertingkat dan Multiplayer Online real-time.

## Fitur Utama

- **Solo vs Bot (4 Tingkat):** Easy, Medium, Hard, dan **Extreme (Squad Teman)** dengan persona bot unik (*Hazri*, *Ikwan*, *Yoga*, *Rizky*).
- **Multiplayer Online Real-Time:** Buat/gabung room kode 6 karakter, rotasi kursi otomatis, Voice Chat WebRTC + PTT, emote meja, serta **AFK Bot Takeover & Reconnect** agar pertandingan tetap berjalan saat pemain putus koneksi.
- **Sistem Akun, Leaderboard & Pertemanan:** Profil lokal + sinkronisasi server WebSocket (`NGB-` ID, `@username`), permintaan berteman dua arah (`incoming`/`outgoing` konfirmasi), undang teman langsung ke room mabar, dan pemulihan akun (`PIN`, pertanyaan pemulihan, backup kode `NGB1:`).
- **Akses Owner Server:** Panel inspeksi akun terdaftar, ekspor backup JSON/kode `NGB1:`, dan reset PIN teman yang terlindungi `NGEBOK_ADMIN_KEY` & `NGEBOK_ADMIN_USERS`.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Build frontend & server WebSocket produksi:

```bash
npm run build
npm run build:server
npm run start:server
```

Menjalankan unit test & E2E test:

```bash
npm test
npm run test:e2e
```

## Konfigurasi Server Produksi

- `HOST` (default `127.0.0.1`) & `PORT` (default `3001`)
- `NGEBOK_DATA_DIR` (lokasi penyimpanan `ngebok-accounts.json`, default `./data`)
- `NGEBOK_ADMIN_KEY` & `NGEBOK_ADMIN_USERS` (kunci & akun Owner untuk akses panel admin di [deploy/ecosystem.config.cjs](deploy/ecosystem.config.cjs))
