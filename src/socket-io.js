/**
 * Attach Socket.IO to Fastify's HTTP server as `fastify.io` and close it with the server.
 */

import { Server } from 'socket.io';

/**
 * @param corsOrigins false for same-origin only, '*' for any origin, or a list of allowed origins
 */
export function attachSocketIO(fastify, corsOrigins = false) {
    const io = new Server(fastify.server, {
        // Signaling and chat messages are small. The 1 MB default lets a client make the server buffer far more.
        maxHttpBufferSize: 64 * 1024,
        cors: corsOrigins ? { origin: corsOrigins, methods: ['GET', 'POST'] } : undefined
    });

    fastify.decorate('io', io);
    fastify.addHook('onClose', async () => {
        await io.close();
    });

    return io;
}
