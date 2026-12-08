# NGEBOK

**Traditional Indonesian 108-card Rummy (`2 decks + 4 Jokers`, 4 players, no draw pile)** built with a deterministic TypeScript game engine, a server-authoritative Node.js WebSocket backend, and a mobile-first Android/Desktop PWA tabletop UI.

<p>
  <a href="https://github.com/PutraIrwnn/ngebok/releases"><img src="https://img.shields.io/github/v/release/PutraIrwnn/ngebok?style=flat-square&color=1f6feb" alt="Latest Release" /></a>
  <a href="https://github.com/PutraIrwnn/ngebok/blob/main/LICENSE"><img src="https://img.shields.io/github/license/PutraIrwnn/ngebok?style=flat-square&color=2ea043" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-WebSocket-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js WebSocket" />
  <img src="https://img.shields.io/badge/Tests-Vitest_%2B_Playwright-6E9F18?style=flat-square" alt="Vitest and Playwright" />
</p>

> Live instance: [ngebok.ptradev.my.id](https://ngebok.ptradev.my.id)

---

## Screenshots

| Home Lobby | Multiplayer Desktop Table | Android Landscape Tabletop |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/home.png" alt="NGEBOK Home Lobby" width="280" /> | <img src="./docs/screenshots/table-multiplayer.png" alt="NGEBOK Multiplayer Tabletop" width="280" /> | <img src="./docs/screenshots/mobile-landscape.png" alt="NGEBOK Android Landscape Table" width="280" /> |

---

## Key Features

### Game Rules & Engine (`src/engine/`)
- **108-Card Deck & Wildcards:** 2 full decks + 4 Jokers, 21 cards dealt per seat, dynamic per-round wildcard (**Poh**) determined from the flip card, and **As Mati** locking validation.
- **Opening & Buang Murni:** Enforces opening series validity, wildcard replacement (`=`), meld attachment, BUTE penalty handling (`+50` / `-50` winner bonus), and configurable Ketua RT score limit (`100` / `150` / `200`).
- **4 Bot Difficulty Tiers:** Easy, Medium, Hard, and **Extreme (Squad Teman)** featuring custom AI personas (*Hazri*, *Ikwan*, *Yoga*, *Rizky*).

### Real-Time Multiplayer & Social (`server/` + `src/network/`)
- **Server-Authoritative Rooms:** 6-character room codes, automatic seat rotation per round, real-time state snapshots, WebRTC voice chat + push-to-talk, and table emotes.
- **AFK Bot Takeover & Seamless Reconnect:** Disconnected or backgrounded mobile players are temporarily driven by a server bot instead of being kicked, allowing instant mid-match reconnect to their seat.
- **Accounts, Friends & Recovery:** Registered `@username` and `NGB-` IDs, two-way incoming/outgoing friend confirmation, live online indicators, one-tap room invites, PIN + security question recovery, and portable `NGB1:` backup codes.
- **Fail-Closed Owner Panel:** Server-guarded inspection, JSON/code backup export, and friend PIN reset via timing-safe SHA-256 verification against `NGEBOK_ADMIN_KEY` and `NGEBOK_ADMIN_USERS`.

---

## Architecture Overview

```text
Client (React 19 + Vite + Tailwind + PWA)
  ├── Local Solo Engine  -> src/engine/ (deck, validator, moves, scoring, botAI)
  └── Online Client      -> src/network/multiplayerClient.ts (WebSocket + auto-reconnect)
                                │
                                ▼ wss://.../ws
Backend (Node.js + ws -> dist-server/server.cjs)
  ├── server/index.ts        (HTTP /health + WebSocket upgrade router)
  ├── server/roomManager.ts  (Authoritative rooms, AFK bot takeover, invites)
  └── server/accountStore.ts (Disk persistence in data/ngebok-accounts.json + Owner RBAC)
```

---

## Quick Start

```bash
git clone https://github.com/PutraIrwnn/ngebok.git
cd ngebok
npm install
npm run dev
```

### Build & Run Production Server

```bash
npm run build
npm run build:server
npm run start:server
```

### Run Automated Verification

```bash
npm test          # Vitest unit & 50-round AI fuzz invariants
npm run test:e2e  # Playwright desktop + mobile E2E suite
```

---

## Production Configuration (VPS / PM2 / Nginx)

Deployment templates live in [deploy/ecosystem.config.cjs](deploy/ecosystem.config.cjs) and [deploy/nginx-ngebok.conf](deploy/nginx-ngebok.conf).

| Env Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Bind host for Node.js HTTP/WebSocket server |
| `PORT` | `3001` | Port proxied behind Nginx (`/ws` and `/health`) |
| `NGEBOK_DATA_DIR` | `./data` | Directory storing `ngebok-accounts.json` |
| `NGEBOK_ADMIN_KEY` | unset (deny) | Secret passphrase enabling Owner account inspection/backup |
| `NGEBOK_ADMIN_USERS` | unset | Comma-separated Owner `@username` or `NGB-` ID allowlist |

---

## License

Released under the [MIT License](LICENSE).
