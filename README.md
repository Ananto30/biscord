# Biscord

A lightweight, open-source Discord alternative for web-based voice chat. Create instant voice chat rooms with unique IDs, no registration required. Biscord is built with Fastify, Socket.IO, and WebRTC for real-time peer-to-peer communication.

## Features

* Voice Chat: Real-time peer-to-peer voice communication
* Room System: Automatic room creation with unique IDs
* Easy Sharing: Copy room links to invite others
* Mute Control: Toggle your microphone on/off
* Noise Cancellation: On by default. [RNNoise](https://github.com/xiph/rnnoise) (a small neural network, the open-source counterpart of Discord's Krisp) runs in your browser and strips keyboard, fan and background noise from your mic before it is sent. Switch it off in Settings to use the browser's own noise suppression instead. It needs a 48 kHz microphone and falls back to the browser's suppression if it can't run
* Participant List: See who's in the room
* Analytics Dashboard: Optional admin-only analytics page at `/analytics`
* Web-Based: No downloads or installation needed, and it works in any modern browser
* Open Source: Community-driven development, fully transparent

## Installation

### Option 1: containers (recommended)

Biscord ships a `Containerfile` and a `compose.yaml`, so any OCI-compatible runtime works: Docker, Podman, nerdctl and so on. The examples use `docker`; with Podman, substitute `podman` (for example `podman compose up -d`).

```bash
git clone https://github.com/Ananto30/biscord.git
cd biscord
docker compose up -d
```

The server starts on `http://localhost:3001`. No configuration is needed: with no admin credentials the analytics dashboard is simply turned off. To change anything, copy `.env.example` to `.env` and edit it (see [Configuration](#configuration)).

The container runs as an unprivileged user and stores nothing on disk, so there is no volume to manage. Compose needs v2.24 or newer.

Without Compose, build and run the image directly:

```bash
docker build -f Containerfile -t biscord .
docker run -d --name biscord-app -p 3001:3001 biscord
```

```bash
docker compose logs -f           # view logs
docker compose down              # stop
docker compose up -d --build     # rebuild after pulling changes
docker compose exec biscord sh   # shell inside the container
```

### Option 2: Run with Node.js

Requires Node.js 24 or newer.

```bash
git clone https://github.com/Ananto30/biscord.git
cd biscord
npm ci --omit=dev
npm start
```

Node does not read `.env` files on its own. Either export the variables, or use `node --env-file=.env server.js`. For development use `npm install` and `npm run dev` (auto-reload), and `npm test` to run the tests.

## Configuration

All settings are environment variables and all are optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Port to listen on |
| `HOST` | `0.0.0.0` | Interface to bind to |
| `MAX_ROOM_SIZE` | `10` | Most people allowed in one room (at most `444`, because every player needs a unique name). Everyone connects to everyone directly, so cost grows quickly with room size. |
| `TRUST_PROXY` | off | Set to `1` (or `true`, or a list of proxy IPs/CIDRs) when running behind a reverse proxy, so the real client IP is used for login rate limiting. Leave unset when exposed directly. |
| `CORS_ORIGINS` | same-origin only | Comma separated origins (or `*`) allowed to connect from other sites |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET` | unset | Enable the analytics dashboard. Biscord refuses to start if the password is under 12 characters, the secret is under 32 characters, or either is still the example value. |

## Running in production

Browsers only allow microphone access on HTTPS, so put Biscord behind a reverse proxy that terminates TLS and forwards WebSockets. With [Caddy](https://caddyserver.com), which gets certificates automatically and handles WebSockets without extra settings:

```
chat.example.com {
    reverse_proxy localhost:3001
}
```

Then set `TRUST_PROXY=1` in `.env`. With nginx, forward the upgrade headers:

```nginx
location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

## API

### Socket.IO events

Client to server:

* `join-room`: Join a room (`{ roomId, userId }`). Answered with `existing-users`, or `join-rejected`.
* `leave-room`: Leave the current room
* `offer` / `answer` / `ice-candidate`: WebRTC signaling, relayed to the peer in `to`
* `chat-message`: Send a chat message to the current room
* `ping`: Latency check, answered through the acknowledgement callback

Server to client:

* `existing-users`: Socket IDs already in the room
* `player-slots`: Map of socket ID to slot for everyone in the room (sent before `existing-users`). A slot is unique within a room and maps to a name and animal on the client.
* `join-rejected`: The join was refused (`{ reason: 'room-full' | 'rate-limited' }`)
* `user-joined` / `user-left`: A peer joined (`{ id, slot }`) or left (socket ID) the room
* `offer` / `answer` / `ice-candidate`: Relayed WebRTC signaling (with `from`)
* `chat-message`: Chat message from another user

## Analytics dashboard

The application includes an optional admin-only analytics dashboard at `/analytics`. It is off by default and returns 404 until you set `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `JWT_SECRET` (generate the secret with `openssl rand -hex 32`).

Logins are limited to 3 failed attempts per hour per IP address. Behind a reverse proxy, set `TRUST_PROXY` so that limit sees the real client IP.

The analytics page provides:

* Total active rooms
* Total connected users
* Room details (user count, creation time, last activity)
* User connection information

## Why no TURN or relay server

Biscord is direct peer-to-peer only. There is no TURN server, no relay and no media server, by design:

* No middleman: your voice goes straight from your browser to the other person's browser, encrypted with DTLS-SRTP. Nothing in between can carry, record or meter it.
* No cost or abuse surface: a TURN server relays other people's traffic, so a leaked credential means someone else's bandwidth bill. Biscord has no such service to leak or pay for.
* No secrets to run it: the only secrets are the admin login and JWT key.

The trade-off is that some networks can't make a direct connection. Examples are Wi-Fi with client isolation, strict firewalls, some VPNs and carrier-grade NAT. Biscord does not hide this: when a direct connection isn't possible, it tells you right away (see below) instead of failing silently.

What the servers do see:

* The Biscord server relays the small signaling messages (offers, answers, ICE candidates) and chat, never media.
* The public Google STUN servers only tell your browser its own public address. They carry no audio.

### When a direct connection can't be made

* Unsupported browser: if the browser has no WebRTC, no microphone access, or isn't on HTTPS, the Join button is disabled and a message explains why.
* Connection failed: if a direct connection to someone can't be set up within 15 seconds, or fails, a "Direct connection failed" message names who couldn't connect, and that person is marked "no direct connection" in the participant list. Try another network, turn off any VPN, or switch off client/AP isolation on the Wi-Fi.

## Security and privacy

* Peer-to-peer: All voice data is sent directly between users, and the server never handles media
* Open source: Code is transparent and auditable
* No data collection: Biscord has no accounts and doesn't store personal data. Rooms exist only in memory and disappear when the server stops.
* Environment variables: All secrets are configured via environment variables or a `.env` file (included in `.gitignore`)
* Limits: rooms hold at most `MAX_ROOM_SIZE` people. Each connection has per-event rate limits (joins, signaling, chat, mute/ping): events over the limit are dropped, and a connection that keeps flooding is disconnected. Messages over 64 KB are refused.
* Room and user IDs are limited to letters, digits, `-` and `_` (max 64 characters)

For production deployment:

* Use HTTPS/WSS (see [Running in production](#running-in-production))
* Only enable analytics if you need it, with strong credentials
* Keep Node.js and dependencies updated (`npm audit`)

## Notes

* WebRTC connections are peer-to-peer (no media goes through the server), one connection per pair of participants, which suits rooms of fewer than ~10 people (the default `MAX_ROOM_SIZE`)
* Voice is sent as Opus at 64 kbps mono
* STUN servers are used only for address discovery; there is no TURN or relay (see above)
* Rooms are automatically cleaned up when empty
* Nothing is persisted. If the server restarts, the room page shows "Server unreachable, reconnecting…", and once the server is back everyone who was in a room rejoins it automatically (the microphone stays open, so there is no new permission prompt). Expect a few seconds of silence while the direct connections are set up again.
* See [TODO.md](TODO.md) for planned work (scaling beyond mesh)

## Contributing

Contributions are welcome. Bug fixes, features, and documentation all count, so open an issue or a pull request.

## License

MIT, see [LICENSE](LICENSE).
