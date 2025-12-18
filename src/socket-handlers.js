/**
 * Socket.IO Event Handlers
 * Handles WebRTC signaling, chat, and connection management
 */

import {
    addUserToRoom,
    findSocketRoom,
    getRoomInfo,
    getRoomSockets,
    removeUserFromRoom,
    socketUserCache
} from './cache.js';

// Track ICE candidate counts per connection for summary logging
const iceCandidateCounts = new Map();

/**
 * Register Socket.IO event handlers
 */
export function registerSocketHandlers(fastify, saveCallback) {
    fastify.io.on('connection', (socket) => {
        console.log('User connected:', socket.id);
        iceCandidateCounts.set(socket.id, { sent: 0, received: 0 });

        // Handle joining a room
        socket.on('join-room', (data) => {
            // Support both old format (just roomId) and new format (object with roomId and userId)
            const roomId = typeof data === 'string' ? data : data.roomId;
            const userId = typeof data === 'object' ? data.userId : null;

            if (!userId) {
                console.error('No userId provided for socket:', socket.id);
                return;
            }

            console.log(`User ${userId} (socket: ${socket.id}) joining room ${roomId}`);

            // Leave any previous rooms first
            const previousRoom = findSocketRoom(socket.id);
            if (previousRoom) {
                removeUserFromRoom(previousRoom, socket.id, saveCallback);
                // Notify others in previous room
                fastify.io.to(previousRoom).emit('user-left', socket.id);
            }

            // Join the socket.io room (for message broadcasting)
            socket.join(roomId);

            // Get existing socket IDs before adding new user
            const existingSockets = getRoomSockets(roomId);

            // Send existing sockets to the new user
            socket.emit('existing-users', existingSockets);

            // Add user to room in cache and file
            addUserToRoom(roomId, userId, socket.id, saveCallback);

            // Notify existing users about new socket
            socket.to(roomId).emit('user-joined', socket.id);

            const roomInfo = getRoomInfo(roomId);
            console.log(`Room ${roomId} now has ${roomInfo.userCount} unique users`);
        });

        // Handle leaving a room
        socket.on('leave-room', (data) => {
            // Support both old format (just roomId) and new format (object)
            const roomId = typeof data === 'string' ? data : data.roomId;
            const userId = socketUserCache.get(socket.id);

            console.log(`User ${userId} (socket: ${socket.id}) leaving room ${roomId}`);

            // Leave the socket.io room
            socket.leave(roomId);

            // Remove from cache and file
            const removed = removeUserFromRoom(roomId, socket.id, saveCallback);

            if (removed) {
                // Notify others in the room
                socket.to(roomId).emit('user-left', socket.id);

                const roomInfo = getRoomInfo(roomId);
                const remainingCount = roomInfo ? roomInfo.userCount : 0;
                console.log(`Socket ${socket.id} left room ${roomId}. Remaining users: ${remainingCount}`);
            }
        });

        // Handle WebRTC signaling - offer
        socket.on('offer', ({ offer, to }) => {
            console.log(`📞 Offer: ${socket.id} → ${to}`);
            socket.to(to).emit('offer', {
                offer,
                from: socket.id
            });
        });

        // Handle WebRTC signaling - answer
        socket.on('answer', ({ answer, to }) => {
            console.log(`📞 Answer: ${socket.id} → ${to}`);
            socket.to(to).emit('answer', {
                answer,
                from: socket.id
            });
        });

        // Handle WebRTC signaling - ICE candidate
        socket.on('ice-candidate', ({ candidate, to }) => {
            // Just count ICE candidates instead of logging each one
            const counts = iceCandidateCounts.get(socket.id);
            if (counts) counts.sent++;

            socket.to(to).emit('ice-candidate', {
                candidate,
                from: socket.id
            });
        });

        // Handle ping for latency measurement
        socket.on('ping', () => {
            socket.emit('pong');
        });

        // Handle chat message
        socket.on('chat-message', ({ message, roomId, timestamp }) => {
            console.log(`Chat message from ${socket.id} in room ${roomId}:`, message);

            // Broadcast message to all other users in the room
            socket.to(roomId).emit('chat-message', {
                message,
                from: socket.id,
                timestamp
            });
        });

        // Handle disconnection
        socket.on('disconnect', () => {
            // Log ICE candidate summary
            const counts = iceCandidateCounts.get(socket.id);
            if (counts && counts.sent > 0) {
                console.log(`🌐 ICE Summary for ${socket.id}: ${counts.sent} candidates sent`);
            }
            iceCandidateCounts.delete(socket.id);

            const userId = socketUserCache.get(socket.id);
            console.log(`Socket ${socket.id} (user: ${userId}) disconnected`);

            // Find which room the socket was in
            const roomId = findSocketRoom(socket.id);

            if (roomId) {
                // Remove socket from room
                removeUserFromRoom(roomId, socket.id, saveCallback);

                // Notify others in the room
                fastify.io.to(roomId).emit('user-left', socket.id);

                const roomInfo = getRoomInfo(roomId);
                const remainingCount = roomInfo ? roomInfo.userCount : 0;
                console.log(`Socket disconnected from room ${roomId}. Remaining users: ${remainingCount}`);
            }
        });
    });
}
