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
import { DEFAULT_MAX_ROOM_SIZE, MAX_ROOM_SIZE_LIMIT } from './config.js';
import { createSocketLimiter } from './socket-limits.js';
import { isValidId } from './utils.js';

const MAX_CHAT_LENGTH = 2000;

// Event payloads come straight from clients; null or non-objects must not throw inside a handler
const asObject = (value) => (value && typeof value === 'object' ? value : {});

// Lowest slot no socket in the room holds, so a slot is reused once its owner leaves
const lowestFreeSlot = (socketIds, slots) => {
    const taken = new Set(socketIds.map((id) => slots.get(id)));
    let slot = 0;
    while (taken.has(slot)) slot++;
    return slot;
};

/**
 * Register Socket.IO event handlers
 */
export function registerSocketHandlers(fastify, saveCallback, { maxRoomSize = DEFAULT_MAX_ROOM_SIZE, limits } = {}) {
    if (maxRoomSize > MAX_ROOM_SIZE_LIMIT) {
        throw new Error(`maxRoomSize must be at most ${MAX_ROOM_SIZE_LIMIT} (each player needs a unique name), got ${maxRoomSize}.`);
    }
    // Sockets whose user has muted their microphone
    const mutedSockets = new Set();

    // Slot per socket, unique within its room; the client turns it into a unique name and animal
    const socketSlots = new Map();

    fastify.io.on('connection', (socket) => {
        console.log('User connected:', socket.id);

        // Drop events over this socket's rate limits, and disconnect it if it keeps flooding
        const limiter = createSocketLimiter({ limits });
        const allow = (kind) => {
            if (limiter.take(kind)) return true;
            if (limiter.isAbusive()) socket.disconnect(true);
            return false;
        };

        // Remove the socket from whichever room it is in and notify the others
        const leaveCurrentRoom = () => {
            const roomId = findSocketRoom(socket.id);
            if (!roomId) return;

            socket.leave(roomId);
            mutedSockets.delete(socket.id);
            socketSlots.delete(socket.id);
            removeUserFromRoom(roomId, socket.id, saveCallback);
            socket.to(roomId).emit('user-left', socket.id);

            const remaining = getRoomInfo(roomId)?.userCount ?? 0;
            console.log(`Socket ${socket.id} left room ${roomId}. Remaining users: ${remaining}`);
        };

        socket.on('join-room', (data) => {
            const { roomId, userId } = asObject(data);
            if (!allow('join')) {
                socket.emit('join-rejected', { reason: 'rate-limited' });
                return;
            }
            if (!isValidId(roomId) || !isValidId(userId)) {
                console.error('join-room needs a valid roomId and userId, socket:', socket.id);
                return;
            }

            console.log(`User ${userId} (socket: ${socket.id}) joining room ${roomId}`);

            leaveCurrentRoom();

            // The newcomer offers to everyone already in the room
            const existingUsers = getRoomSockets(roomId);
            if (existingUsers.length >= maxRoomSize) {
                socket.emit('join-rejected', { reason: 'room-full', maxRoomSize });
                return;
            }

            const slot = lowestFreeSlot(existingUsers, socketSlots);
            socketSlots.set(socket.id, slot);
            socket.join(roomId);
            const slots = Object.fromEntries([...existingUsers, socket.id].map((id) => [id, socketSlots.get(id)]));
            socket.emit('player-slots', slots);
            socket.emit('existing-users', existingUsers);
            socket.emit('muted-users', existingUsers.filter((id) => mutedSockets.has(id)));
            addUserToRoom(roomId, userId, socket.id, saveCallback);
            socket.to(roomId).emit('user-joined', { id: socket.id, slot });

            console.log(`Room ${roomId} now has ${getRoomInfo(roomId).userCount} unique users`);
        });

        socket.on('leave-room', leaveCurrentRoom);
        socket.on('disconnect', leaveCurrentRoom);

        // WebRTC signaling: relay to the target peer
        for (const event of ['offer', 'answer', 'ice-candidate']) {
            socket.on(event, (data) => {
                if (!allow('signal')) return;
                const { to, ...payload } = asObject(data);

                // Only relay to a socket in the same room, never to an arbitrary room name or socket
                const roomId = findSocketRoom(socket.id);
                if (typeof to !== 'string' || !roomId || findSocketRoom(to) !== roomId) return;

                socket.to(to).emit(event, { ...payload, from: socket.id });
            });
        }

        socket.on('mute-state', (data) => {
            if (!allow('misc')) return;
            const { muted } = asObject(data);
            const roomId = findSocketRoom(socket.id);
            if (!roomId) return;

            const isMuted = muted === true;
            if (isMuted) mutedSockets.add(socket.id);
            else mutedSockets.delete(socket.id);
            socket.to(roomId).emit('mute-state', { id: socket.id, muted: isMuted });
        });

        // Latency check: client measures the time until the ack arrives
        socket.on('ping', (ack) => {
            if (!allow('misc')) return;
            if (typeof ack === 'function') ack();
        });

        socket.on('chat-message', (data) => {
            if (!allow('chat')) return;
            const { message } = asObject(data);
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
