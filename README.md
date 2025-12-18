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

* `join-room`: Join a specific room
* `offer`: Send WebRTC offer to peer
* `answer`: Send WebRTC answer to peer
* `ice-candidate`: Send ICE candidate to peer

**Server → Client:**

* `existing-users`: List of users already in the room
* `user-joined`: New user joined the room
* `user-left`: User left the room
* `offer`: Receive WebRTC offer
* `answer`: Receive WebRTC answer
* `ice-candidate`: Receive ICE candidate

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

## Security & Privacy

* **Peer-to-Peer**: All voice data is transmitted directly between users—the server never handles media
* **Open Source**: Code is transparent and auditable
* **No Data Collection**: Biscord doesn't collect or store personal data
* **Environment Variables**: All secrets must be configured via `.env` file (included in `.gitignore`)

For production deployment:

* Use HTTPS/WSS (SSL/TLS certificates required)
* Set strong admin credentials
* Consider adding TURN servers for better connectivity
* Keep Node.js and dependencies updated

## Notes

* WebRTC connections are peer-to-peer (no media goes through the server)
* STUN servers are used for NAT traversal
* For production, consider adding TURN servers for better connectivity
* Each room can support multiple participants
* Rooms are automatically cleaned up when empty

## Contributing

Contributions are welcome! Whether it's bug fixes, features, or documentation—feel free to open issues and pull requests.

## License

MIT
