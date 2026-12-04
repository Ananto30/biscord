/**
 * Main Server File
 * Fastify WebRTC Server with Socket.IO
 */

import fastifyHelmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import path from 'path';
import { fileURLToPath } from 'url';

// Import modules
import { cleanupStaleRooms, roomsCache } from './src/cache.js';
import { config } from './src/config.js';
import { revalidateAlways } from './src/static-cache.js';
import { registerRoutes } from './src/routes.js';
import { attachSocketIO } from './src/socket-io.js';
import { registerSocketHandlers } from './src/socket-handlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fastify = Fastify({
    logger: true,
    // Only trust X-Forwarded-For when explicitly running behind a reverse proxy (TRUST_PROXY)
    trustProxy: config.trustProxy
});

// Security headers. The room page needs nothing beyond its own files, so the default strict CSP applies.
// The analytics pages use inline scripts, so only they get a relaxed policy.
// HTTPS itself is the reverse proxy's job: forcing upgrades here would break plain-HTTP LAN and localhost installs,
// and includeSubDomains would affect the operator's other sites.
await fastify.register(fastifyHelmet, {
    contentSecurityPolicy: {
        directives: {
            // 'wasm-unsafe-eval' lets the noise cancellation worklet compile its WebAssembly, and nothing else
            'script-src': ["'self'", "'wasm-unsafe-eval'"],
            'script-src-attr': ["'none'"],
            'upgrade-insecure-requests': null
        }
    },
    strictTransportSecurity: { maxAge: 15552000, includeSubDomains: false }
});

// Register static file serving
await fastify.register(fastifyStatic, {
    root: path.join(__dirname, 'public'),
    prefix: '/public/',
    ...revalidateAlways
});

// Noise cancellation (RNNoise) files, served straight from the npm package instead of copying them into public/
await fastify.register(fastifyStatic, {
    root: path.join(__dirname, 'node_modules/@sapphi-red/web-noise-suppressor/dist'),
    prefix: '/vendor/noise-suppressor/',
    decorateReply: false,
    ...revalidateAlways
});

// Socket.IO shares Fastify's HTTP server. Without CORS_ORIGINS only same-origin pages can connect.
attachSocketIO(fastify, config.corsOrigins);

// ===== ROUTE REGISTRATION =====

registerRoutes(fastify);

// ===== PERIODIC CLEANUP =====

// Periodic cleanup of old/empty rooms (runs every 5 minutes)
setInterval(() => {
    const cleaned = cleanupStaleRooms();
    if (cleaned > 0) {
        console.log(`Cleaned up ${cleaned} stale rooms`);
    }
}, 5 * 60 * 1000); // Every 5 minutes

// ===== SOCKET.IO INITIALIZATION =====

fastify.ready((err) => {
    if (err) throw err;

    registerSocketHandlers(fastify, { maxRoomSize: config.maxRoomSize });
});

// ===== SERVER START =====

const start = async () => {
    try {
        await fastify.listen({ port: config.port, host: config.host });
        console.log(`Server is running on http://${config.host}:${config.port}`);
        console.log(`Analytics dashboard: ${config.analytics ? 'enabled at /analytics' : 'disabled (no admin credentials set)'}`);
        console.log(`Max room size: ${config.maxRoomSize}`);
        console.log(`Active rooms: ${roomsCache.size}`);
    } catch (err) {
        fastify.log.error(err);
        process.exit(1);
    }
};

// ===== GRACEFUL SHUTDOWN =====

const gracefulShutdown = async (signal) => {
    console.log(`\n${signal} received, shutting down gracefully...`);

    // Close server (this disconnects every client; their browsers reconnect and rejoin when the server is back)
    await fastify.close();
    console.log('Server closed');

    process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

start();
