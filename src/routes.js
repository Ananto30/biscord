/**
 * HTTP Routes
 * Handles all HTTP endpoints including analytics, auth, and APIs
 */

import { getRoomInfo, getUserInfo, roomsCache, userSocketsCache } from './cache.js';
import { createToken, isAuthenticated } from './jwt.js';
import {
    checkLoginAttempts,
    getClientIP,
    LOGIN_RESET_INTERVAL,
    recordLoginAttempt
} from './rate-limit.js';
import { createTurnCredentials } from './turn.js';
import { generateRoomId } from './utils.js';

// Credentials from environment variables
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

/**
 * Register all HTTP routes
 */
export function registerRoutes(fastify) {
    // Analytics route - serve the analytics page (password protected)
    fastify.get('/analytics', async (request, reply) => {
        // Note: We serve the HTML to everyone, but the client-side JS will check for the token
        // If the client doesn't have a valid token in localStorage/sessionStorage, it will redirect to login
        return reply.type('text/html').sendFile('analytics.html');
    });

    // Analytics login page
    fastify.get('/analytics-login', async (request, reply) => {
        return reply.type('text/html').sendFile('analytics-login.html');
    });

    // Root route - redirect to a new random room
    fastify.get('/', async (request, reply) => {
        const roomId = generateRoomId();
        reply.redirect(`/${roomId}`);
    });

    // Login API endpoint for analytics
    fastify.post('/api/analytics-login', async (request, reply) => {
        const clientIP = getClientIP(request);
        const { username, password } = request.body;

        // Validate input
        if (!username || !password) {
            return reply.code(400).send({
                error: 'Missing credentials',
                message: 'Username and password are required'
            });
        }

        // Check rate limiting
        const rateLimit = checkLoginAttempts(clientIP);
        if (!rateLimit.allowed) {
            const resetTime = new Date(rateLimit.resetTime + LOGIN_RESET_INTERVAL);
            return reply.code(429).send({
                error: 'Too many login attempts',
                remaining: 0,
                resetTime: resetTime.toISOString(),
                message: `Please try again after ${resetTime.toLocaleTimeString()}`
            });
        }

        // Record this login attempt
        recordLoginAttempt(clientIP);

        if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
            return reply.code(401).send({
                error: 'Invalid credentials',
                remaining: rateLimit.remaining - 1,
                message: rateLimit.remaining - 1 > 0
                    ? `${rateLimit.remaining - 1} attempt(s) remaining`
                    : 'No attempts remaining'
            });
        }

        // Successful login - create JWT token
        const token = createToken({ username, authenticated: true });

        return reply.send({
            success: true,
            message: 'Login successful',
            token,
            expiresIn: '24h'
        });
    });

    // ICE servers for WebRTC clients (empty list of TURN servers when TURN isn't configured)
    fastify.get('/api/ice-servers', async (request, reply) => {
        const turn = createTurnCredentials();
        reply.header('Cache-Control', 'no-store');
        return reply.send({ iceServers: turn ? [turn] : [] });
    });

    // Room route - serve the room page
    fastify.get('/:roomId', async (request, reply) => {
        return reply.type('text/html').sendFile('room.html');
    });

    // API route - get room info
    fastify.get('/api/room/:roomId', async (request, reply) => {
        const { roomId } = request.params;
        const roomInfo = getRoomInfo(roomId);

        if (!roomInfo) {
            return reply.code(404).send({ error: 'Room not found' });
        }

        return reply.send(roomInfo);
    });

    // API route - list all active rooms (requires authentication)
    fastify.get('/api/rooms', async (request, reply) => {
        if (!isAuthenticated(request)) {
            return reply.code(401).send({ error: 'Unauthorized' });
        }

        const rooms = [];

        roomsCache.forEach((roomData, roomId) => {
            rooms.push({
                roomId,
                userCount: roomData.userIds.size,
                users: Array.from(roomData.userIds),
                created: roomData.metadata.created,
                lastActivity: roomData.metadata.lastActivity
            });
        });

        return reply.send({
            totalRooms: rooms.length,
            totalUsers: userSocketsCache.size,
            rooms
        });
    });

    // API route - get user statistics (requires authentication)
    fastify.get('/api/users', async (request, reply) => {
        if (!isAuthenticated(request)) {
            return reply.code(401).send({ error: 'Unauthorized' });
        }

        const users = [];

        userSocketsCache.forEach((socketIds, userId) => {
            users.push({
                userId,
                socketCount: socketIds.size,
                sockets: Array.from(socketIds)
            });
        });

        return reply.send({
            totalUsers: users.length,
            users
        });
    });

    // API route - get specific user info (requires authentication)
    fastify.get('/api/user/:userId', async (request, reply) => {
        if (!isAuthenticated(request)) {
            return reply.code(401).send({ error: 'Unauthorized' });
        }

        const { userId } = request.params;
        const userInfo = getUserInfo(userId);

        if (userInfo.socketCount === 0) {
            return reply.code(404).send({ error: 'User not found' });
        }

        return reply.send(userInfo);
    });
}
