/**
 * HTTP Routes
 * Handles all HTTP endpoints including analytics, auth, and APIs
 */

import { timingSafeEqual } from 'crypto';
import { getRoomInfo, getUserInfo, roomsCache, userSocketsCache } from './cache.js';
import { config } from './config.js';
import { createToken, isAuthenticated } from './jwt.js';
import {
    checkLoginAttempts,
    getClientIP,
    LOGIN_RESET_INTERVAL,
    recordLoginAttempt
} from './rate-limit.js';
import { generateRoomId, ID_PATTERN } from './utils.js';

// Null when the analytics dashboard is disabled (no admin credentials configured)
const analytics = config.analytics;

function safeEqual(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Register all HTTP routes
 */
export function registerRoutes(fastify) {
    // Admin routes answer 404 when analytics is disabled
    const requireAnalytics = async (request, reply) => {
        if (!analytics) return reply.code(404).send({ error: 'Not found' });
    };

    // The analytics pages use inline scripts and load Tailwind from a CDN, so they get a looser CSP than the app
    const analyticsPage = {
        preHandler: requireAnalytics,
        helmet: {
            contentSecurityPolicy: {
                useDefaults: true,
                directives: {
                    'script-src': ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
                    'script-src-attr': ["'unsafe-inline'"],
                    'upgrade-insecure-requests': null
                }
            }
        }
    };

    // Analytics route - serve the analytics page (password protected)
    fastify.get('/analytics', analyticsPage, async (request, reply) => {
        // Note: We serve the HTML to everyone, but the client-side JS will check for the token
        // If the client doesn't have a valid token in localStorage/sessionStorage, it will redirect to login
        return reply.type('text/html').sendFile('analytics.html');
    });

    // Analytics login page
    fastify.get('/analytics-login', analyticsPage, async (request, reply) => {
        return reply.type('text/html').sendFile('analytics-login.html');
    });

    // Root route - redirect to a new random room
    fastify.get('/', async (request, reply) => {
        const roomId = generateRoomId();
        reply.redirect(`/${roomId}`);
    });

    // Login API endpoint for analytics
    fastify.post('/api/analytics-login', { preHandler: requireAnalytics }, async (request, reply) => {
        const clientIP = getClientIP(request);
        const { username, password } = request.body ?? {};

        // Validate input
        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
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

        // Evaluate both so the response time doesn't reveal which one was wrong
        const usernameOk = safeEqual(username, analytics.username);
        const passwordOk = safeEqual(password, analytics.password);
        if (!usernameOk || !passwordOk) {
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

    // Room route - serve the room page
    fastify.get(`/:roomId(${ID_PATTERN.source})`, async (request, reply) => {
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
