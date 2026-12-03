import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
    addUserToRoom,
    getRoomSockets,
    removeUserFromRoom,
    roomsCache,
    socketRoomCache,
    socketUserCache,
    userSocketsCache
} from '../src/cache.js';

afterEach(() => {
    roomsCache.clear();
    userSocketsCache.clear();
    socketUserCache.clear();
    socketRoomCache.clear();
});

describe('getRoomSockets', () => {
    it('returns only the sockets in the requested room when one user is in two rooms', () => {
        addUserToRoom('room-a', 'alice', 'socket-a');
        addUserToRoom('room-b', 'alice', 'socket-b');

        assert.deepEqual(getRoomSockets('room-a'), ['socket-a']);
        assert.deepEqual(getRoomSockets('room-b'), ['socket-b']);
    });

    it('returns every socket of a user who has several tabs in the same room', () => {
        addUserToRoom('room-a', 'alice', 'tab-1');
        addUserToRoom('room-a', 'alice', 'tab-2');

        assert.deepEqual(getRoomSockets('room-a').sort(), ['tab-1', 'tab-2']);
    });

    it('returns nothing for an unknown room', () => {
        assert.deepEqual(getRoomSockets('missing'), []);
    });

    it('drops a socket from the room it left, even if the user stays in another room', () => {
        addUserToRoom('room-a', 'alice', 'socket-a');
        addUserToRoom('room-b', 'alice', 'socket-b');

        removeUserFromRoom('room-a', 'socket-a');

        assert.deepEqual(getRoomSockets('room-b'), ['socket-b']);
    });
});
