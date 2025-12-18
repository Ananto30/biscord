/**
 * Main Server File
 * Fastify WebRTC Server with Socket.IO
 */

import fastifyCookie from '@fastify/cookie';
import fastifySession from '@fastify/session';
import fastifyStatic from '@fastify/static';
import { randomBytes } from 'crypto';
import Fastify from 'fastify';
import fastifySocketIO from 'fastify-socket.io';
import path from 'path';
import { fileURLToPath } from 'url';

// Import modules
import { cleanupStaleRooms, roomsCache } from './src/cache.js';
import { loadRoomsData, saveRoomsDataAsync, saveRoomsDataSync } from './src/file-ops.js';
import { registerRoutes } from './src/routes.js';
import { registerSocketHandlers } from './src/socket-handlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fastify = Fastify({
    logger: true
});

// Register cookie plugin first (dependency of session)
await fastify.register(fastifyCookie);

// Register session plugin
await fastify.register(fastifySession, {
    secret: randomBytes(16).toString('hex'),
    cookie: {
        secure: false, // Set to true if using HTTPS
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
});

// Register static file serving
await fastify.register(fastifyStatic, {
    root: path.join(__dirname, 'public'),
    prefix: '/public/'
});

// Register Socket.IO
await fastify.register(fastifySocketIO, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Storage configuration
const ROOMS_FILE = path.join(__dirname, 'rooms-data.json');

// ===== INITIALIZATION =====

// Load rooms data from file
await loadRoomsData(ROOMS_FILE);

// Create a callback for save operations
const saveCallback = () => saveRoomsDataAsync(ROOMS_FILE);

// ===== ROUTE REGISTRATION =====

registerRoutes(fastify);

// ===== PERIODIC CLEANUP =====

// Periodic cleanup of old/empty rooms (runs every 5 minutes)
setInterval(async () => {
    const cleaned = cleanupStaleRooms();
    if (cleaned > 0) {
        console.log(`Cleaned up ${cleaned} stale rooms`);
        await saveRoomsDataSync(ROOMS_FILE);
    }
}, 5 * 60 * 1000); // Every 5 minutes

// ===== SOCKET.IO INITIALIZATION =====

fastify.ready((err) => {
    if (err) throw err;

    registerSocketHandlers(fastify, saveCallback);
});

// ===== SERVER START =====

const start = async () => {
    try {
        await fastify.listen({ port: 3001, host: '0.0.0.0' });
        console.log('Server is running on http://localhost:3001');
        console.log(`Active rooms: ${roomsCache.size}`);
    } catch (err) {
        fastify.log.error(err);
        process.exit(1);
    }
};

// ===== GRACEFUL SHUTDOWN =====

const gracefulShutdown = async (signal) => {
    console.log(`\n${signal} received, shutting down gracefully...`);

    // Save current state (only rooms data)
    await saveRoomsDataSync(ROOMS_FILE);
    console.log('Data saved');

    // Close server
    await fastify.close();
    console.log('Server closed');

    process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

start();
