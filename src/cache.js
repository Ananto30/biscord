/**
 * Cache Layer Management
 * Handles in-memory caching for rooms, users, and socket mappings
 */

// In-memory cache for fast access
// Structure: { roomId: { userIds: Set<userId>, metadata: {...} } }
export const roomsCache = new Map();

// Map user_id to their socket IDs
// Structure: { userId: Set<socketId> }
export const userSocketsCache = new Map();

// Map socket ID to user_id (reverse lookup)
// Structure: { socketId: userId }
export const socketUserCache = new Map();

// Map socket ID to room ID (for quick lookup)
// Structure: { socketId: roomId }
export const socketRoomCache = new Map();

// Track pending file save operations
export let roomsSaveQueued = false;

/**
 * Get all user IDs in a room
 */
export function getRoomUsers(roomId) {
    const room = roomsCache.get(roomId);
    return room ? Array.from(room.userIds) : [];
}

/**
 * Get all socket IDs for users in a room
 */
export function getRoomSockets(roomId) {
    const room = roomsCache.get(roomId);
    if (!room) return [];

    const socketIds = [];
    room.userIds.forEach(userId => {
        const sockets = userSocketsCache.get(userId);
        if (sockets) {
            socketIds.push(...Array.from(sockets));
        }
    });

    return socketIds;
}

/**
 * Add user to room
 */
export function addUserToRoom(roomId, userId, socketId, saveCallback) {
    // Create room if it doesn't exist
    if (!roomsCache.has(roomId)) {
        roomsCache.set(roomId, {
            userIds: new Set(),
            metadata: {
                created: new Date().toISOString(),
                lastActivity: new Date().toISOString()
            }
        });
    }

    const room = roomsCache.get(roomId);
    room.userIds.add(userId);
    room.metadata.lastActivity = new Date().toISOString();

    // Update user-socket mapping
    if (!userSocketsCache.has(userId)) {
        userSocketsCache.set(userId, new Set());
    }
    userSocketsCache.get(userId).add(socketId);

    // Update reverse lookups
    socketUserCache.set(socketId, userId);
    socketRoomCache.set(socketId, roomId);

    // Save asynchronously (only rooms data)
    if (saveCallback) {
        saveCallback();
    }

    console.log(`User ${userId} (socket: ${socketId}) added to room ${roomId}`);
    return room;
}

/**
 * Remove user from room
 */
export function removeUserFromRoom(roomId, socketId, saveCallback) {
    if (!roomsCache.has(roomId)) return false;

    const userId = socketUserCache.get(socketId);
    if (!userId) return false;

    // Remove socket from user mapping
    const userSockets = userSocketsCache.get(userId);
    if (userSockets) {
        userSockets.delete(socketId);

        // If user has no more sockets, remove from room
        if (userSockets.size === 0) {
            const room = roomsCache.get(roomId);
            room.userIds.delete(userId);
            userSocketsCache.delete(userId);

            console.log(`User ${userId} fully disconnected from room ${roomId}`);
        }
    }

    // Clean up reverse lookups
    socketUserCache.delete(socketId);
    socketRoomCache.delete(socketId);

    // Clean up empty rooms
    const room = roomsCache.get(roomId);
    if (room.userIds.size === 0) {
        roomsCache.delete(roomId);
        console.log(`Room ${roomId} deleted (empty)`);
    } else {
        room.metadata.lastActivity = new Date().toISOString();
    }

    // Save asynchronously (only rooms data)
    if (saveCallback) {
        saveCallback();
    }

    return true;
}

/**
 * Find which room a socket is in
 */
export function findSocketRoom(socketId) {
    return socketRoomCache.get(socketId) || null;
}

/**
 * Get room info
 */
export function getRoomInfo(roomId) {
    const room = roomsCache.get(roomId);
    if (!room) return null;

    return {
        roomId,
        userCount: room.userIds.size,
        users: Array.from(room.userIds),
        metadata: room.metadata
    };
}

/**
 * Get user info
 */
export function getUserInfo(userId) {
    const sockets = userSocketsCache.get(userId);
    return {
        userId,
        socketCount: sockets ? sockets.size : 0,
        sockets: sockets ? Array.from(sockets) : []
    };
}

/**
 * Populate cache from data object
 */
export function populateCache(data) {
    Object.entries(data).forEach(([roomId, roomData]) => {
        if (roomId.startsWith('_')) return; // Skip metadata fields

        roomsCache.set(roomId, {
            userIds: new Set(roomData.userIds || []),
            metadata: roomData.metadata || {
                created: new Date().toISOString(),
                lastActivity: new Date().toISOString()
            }
        });
    });
}

/**
 * Serialize cache to object for saving
 */
export function serializeCache() {
    const dataToSave = {};

    roomsCache.forEach((roomData, roomId) => {
        dataToSave[roomId] = {
            userIds: Array.from(roomData.userIds),
            metadata: roomData.metadata
        };
    });

    return dataToSave;
}

/**
 * Cleanup stale rooms
 */
export function cleanupStaleRooms() {
    const now = new Date();
    let cleaned = 0;

    for (const [roomId, roomData] of roomsCache.entries()) {
        // Remove rooms with no users
        if (roomData.userIds.size === 0) {
            roomsCache.delete(roomId);
            cleaned++;
            continue;
        }

        // Remove rooms inactive for more than 24 hours
        const lastActivity = new Date(roomData.metadata.lastActivity);
        const hoursSinceActivity = (now - lastActivity) / (1000 * 60 * 60);

        if (hoursSinceActivity > 24) {
            roomsCache.delete(roomId);
            cleaned++;
        }
    }

    return cleaned;
}

/**
 * Set the roomsSaveQueued flag
 */
export function setRoomsSaveQueued(value) {
    roomsSaveQueued = value;
}

/**
 * Get the roomsSaveQueued flag
 */
export function getRoomsSaveQueued() {
    return roomsSaveQueued;
}
