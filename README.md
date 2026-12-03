# Biscord

A lightweight, open-source Discord alternative for web-based voice chat. Create instant voice chat rooms with unique IDs, no registration required. Biscord is built with Fastify, Socket.IO, and WebRTC for real-time peer-to-peer communication.

## Features

* 🎙️ **Voice Chat**: Real-time peer-to-peer voice communication
* 🚪 **Room System**: Automatic room creation with unique IDs
* 🔗 **Easy Sharing**: Copy room links to invite others
* 🔇 **Mute Control**: Toggle your microphone on/off
* 👥 **Participant List**: See who's in the room
* 📊 **Analytics Dashboard**: Admin-only analytics page at `/analytics`
* 📱 **Web-Based**: No downloads or installation—works in any modern browser
* 🔓 **Open Source**: Community-driven development, fully transparent

## Installation

### Option 1: Docker Compose (Recommended) - Run It Now

Get Biscord running in seconds with Docker:

```bash
# Clone the repository
git clone https://github.com/Ananto30/biscord.git
cd biscord

# Create .env file from example
cp .env.example .env

# Edit .env with your admin credentials
nano .env  # or use your preferred editor

# Start with Docker Compose
docker-compose up -d
```

The server will start on `http://localhost:3001`

**That's it!** 

#### Docker Management

```bash
# View logs
docker-compose logs -f

# Stop the container
docker-compose down

# Rebuild the image
docker-compose up -d --build

# Access shell inside container
docker-compose exec biscord bash
```

### Option 2: Local Setup - For Development

For development or if you prefer running locally:

```bash
# Clone the repository
git clone https://github.com/Ananto30/biscord.git
cd biscord

# Install dependencies
npm install

# Create .env file from example
cp .env.example .env

# Edit .env and set your admin credentials
nano .env

# Start the server
npm start

# Or run in development mode with auto-reload
npm run dev
```

The server will start on `http://localhost:3001`

## API

### Socket.IO Events

**Client → Server:**

* `join-room`: Join a room (`{ roomId, userId }`)
* `leave-room`: Leave the current room
* `offer` / `answer` / `ice-candidate`: WebRTC signaling, relayed to the peer in `to`
* `chat-message`: Send a chat message to the current room
* `ping`: Latency check, answered through the acknowledgement callback

**Server → Client:**

* `existing-users`: Socket IDs already in the room
* `user-joined` / `user-left`: A peer joined or left the room
* `offer` / `answer` / `ice-candidate`: Relayed WebRTC signaling (with `from`)
* `chat-message`: Chat message from another user

## Analytics Dashboard

The application includes an admin-only analytics dashboard available at `/analytics`. This page displays real-time statistics about active rooms and connected users.

To access the dashboard:

1. Navigate to `/analytics`
2. You'll be prompted to log in with your admin credentials
3. Set your credentials in the `.env` file (`ADMIN_USERNAME` and `ADMIN_PASSWORD`)

⚠️ **Security**: Always change the admin credentials and use strong passwords. Use environment variables for all sensitive data—never commit credentials to version control.

The analytics page provides:

* Total active rooms
* Total connected users
* Room details (user count, creation time, last activity)
* User connection information

## Why no TURN or relay server

Biscord is **direct peer-to-peer only**. There is no TURN server, no relay and no media server, by design:

* **No middleman**: your voice goes straight from your browser to the other person's browser, encrypted with DTLS-SRTP. Nothing in between can carry, record or meter it.
* **No cost or abuse surface**: a TURN server relays other people's traffic, so a leaked credential means someone else's bandwidth bill. Biscord has no such service to leak or pay for.
* **No secrets to run it**: the only secrets are the admin login and JWT key.

The trade-off is that some networks can't make a direct connection. Examples are Wi-Fi with client isolation, strict firewalls, some VPNs and carrier-grade NAT. Biscord does not hide this: when a direct connection isn't possible, it tells you right away (see below) instead of failing silently.

What the servers do see:

* The Biscord server relays the small signaling messages (offers, answers, ICE candidates) and chat, never media.
* The public Google STUN servers only tell your browser its own public address. They carry no audio.

### When a direct connection can't be made

* **Unsupported browser**: if the browser has no WebRTC, no microphone access, or isn't on HTTPS, the Join button is disabled and a message explains why.
* **Connection failed**: if a direct connection to someone can't be set up within 15 seconds, or fails, a "Direct connection failed" message names who couldn't connect, and that person is marked "no direct connection" in the participant list. Try another network, turn off any VPN, or switch off client/AP isolation on the Wi-Fi.

## Security & Privacy

* **Peer-to-Peer**: All voice data is transmitted directly between users—the server never handles media
* **Open Source**: Code is transparent and auditable
* **No Data Collection**: Biscord doesn't collect or store personal data
* **Environment Variables**: All secrets must be configured via `.env` file (included in `.gitignore`)

For production deployment:

* Use HTTPS/WSS (SSL/TLS certificates required; browsers only allow microphone access on HTTPS)
* Set strong admin credentials
* Keep Node.js and dependencies updated

## Notes

* WebRTC connections are peer-to-peer (no media goes through the server), one connection per pair of participants, which suits rooms of fewer than ~10 people
* Voice is sent as Opus at 64 kbps mono
* STUN servers are used only for address discovery; there is no TURN or relay (see above)
* Rooms are automatically cleaned up when empty
* See [TODO.md](TODO.md) for planned work (scaling beyond mesh)

## Contributing

Contributions are welcome! Whether it's bug fixes, features, or documentation—feel free to open issues and pull requests.

## License

MIT
