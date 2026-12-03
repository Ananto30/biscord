/**
 * Socket.IO Event Handlers
 * Handles WebRTC signaling, chat, and connection management
 */

import {
    addUserToRoom,
    findSocketRoom,
    getRoomInfo,
    getRoomSockets,
    removeUserFromRoom
} from './cache.js';

const MAX_CHAT_LENGTH = 2000;

/**
 * Register Socket.IO event handlers
 */
export function registerSocketHandlers(fastify, saveCallback) {
    // Sockets whose user has muted their microphone
    const mutedSockets = new Set();

    fastify.io.on('connection', (socket) => {
        console.log('User connected:', socket.id);

        // Remove the socket from whichever room it is in and notify the others
        const leaveCurrentRoom = () => {
            const roomId = findSocketRoom(socket.id);
            if (!roomId) return;

            socket.leave(roomId);
            mutedSockets.delete(socket.id);
            removeUserFromRoom(roomId, socket.id, saveCallback);
            socket.to(roomId).emit('user-left', socket.id);

            const remaining = getRoomInfo(roomId)?.userCount ?? 0;
            console.log(`Socket ${socket.id} left room ${roomId}. Remaining users: ${remaining}`);
        };

        socket.on('join-room', ({ roomId, userId } = {}) => {
            if (!roomId || !userId) {
                console.error('join-room needs roomId and userId, socket:', socket.id);
                return;
            }

            console.log(`User ${userId} (socket: ${socket.id}) joining room ${roomId}`);

            leaveCurrentRoom();
            socket.join(roomId);

            // The newcomer offers to everyone already in the room
            const existingUsers = getRoomSockets(roomId);
            socket.emit('existing-users', existingUsers);
            socket.emit('muted-users', existingUsers.filter((id) => mutedSockets.has(id)));
            addUserToRoom(roomId, userId, socket.id, saveCallback);
            socket.to(roomId).emit('user-joined', socket.id);

            console.log(`Room ${roomId} now has ${getRoomInfo(roomId).userCount} unique users`);
        });

        socket.on('leave-room', leaveCurrentRoom);
        socket.on('disconnect', leaveCurrentRoom);

        // WebRTC signaling: relay to the target peer
        for (const event of ['offer', 'answer', 'ice-candidate']) {
            socket.on(event, ({ to, ...payload } = {}) => {
                socket.to(to).emit(event, { ...payload, from: socket.id });
            });
        }

        socket.on('mute-state', ({ muted } = {}) => {
            const roomId = findSocketRoom(socket.id);
            if (!roomId) return;

            const isMuted = muted === true;
            if (isMuted) mutedSockets.add(socket.id);
            else mutedSockets.delete(socket.id);
            socket.to(roomId).emit('mute-state', { id: socket.id, muted: isMuted });
        });

        // Latency check: client measures the time until the ack arrives
        socket.on('ping', (ack) => ack?.());

        socket.on('chat-message', ({ message } = {}) => {
            const roomId = findSocketRoom(socket.id);
            if (!roomId || typeof message !== 'string') return;

            socket.to(roomId).emit('chat-message', {
                message: message.slice(0, MAX_CHAT_LENGTH),
                from: socket.id,
                timestamp: new Date().toISOString()
            });
        });
    });
}
