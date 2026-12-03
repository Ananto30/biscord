import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import Fastify from 'fastify';
import fastifySocketIO from 'fastify-socket.io';
import { io as connect } from 'socket.io-client';

import { registerSocketHandlers } from '../src/socket-handlers.js';

let fastify;
let url;
let clients;

beforeEach(async () => {
    fastify = Fastify();
    await fastify.register(fastifySocketIO);
    await fastify.ready();
    registerSocketHandlers(fastify, () => {});
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    url = `http://127.0.0.1:${fastify.server.address().port}`;
    clients = [];
});

afterEach(async () => {
    clients.forEach((client) => client.close());
    await fastify.close();
});

// Resolves with the payload of the next `event`, or rejects if it does not arrive
const next = (client, event, timeout = 1000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), timeout);
        client.once(event, (payload) => {
            clearTimeout(timer);
            resolve(payload);
        });
    });

// Resolves true if `event` does not arrive within `ms`
const receivesNothing = (client, event, ms = 150) =>
    new Promise((resolve) => {
        const onEvent = () => resolve(false);
        client.once(event, onEvent);
        setTimeout(() => {
            client.off(event, onEvent);
            resolve(true);
        }, ms);
    });

async function connectClient() {
    const client = connect(url, { transports: ['websocket'] });
    clients.push(client);
    await next(client, 'connect');
    return client;
}

// Join a room and wait until the server has answered
async function joinRoom(roomId, userId) {
    const client = await connectClient();
    const existing = next(client, 'existing-users');
    client.emit('join-room', { roomId, userId });
    await existing;
    return client;
}

// Join a room and resolve with the list of already-muted socket ids the server reports
async function mutedUsersSeenOnJoining(roomId, userId) {
    const client = await connectClient();
    const mutedUsers = next(client, 'muted-users');
    client.emit('join-room', { roomId, userId });
    return mutedUsers;
}

// Have `client` change its mute state and wait until `observer` has heard about it
async function setMuted(client, observer, muted) {
    const heard = next(observer, 'mute-state');
    client.emit('mute-state', { muted });
    await heard;
}

describe('mute state', () => {
    it('tells the others in the room when someone mutes, but not the sender', async () => {
        const alice = await joinRoom('room-1', 'alice');
        const bob = await joinRoom('room-1', 'bob');

        const heard = next(bob, 'mute-state');
        const senderHearsNothing = receivesNothing(alice, 'mute-state');
        alice.emit('mute-state', { muted: true });

        assert.deepEqual(await heard, { id: alice.id, muted: true });
        assert.equal(await senderHearsNothing, true);
    });

    it('tells the others when someone unmutes, and a newcomer then sees nobody muted', async () => {
        const alice = await joinRoom('room-1', 'alice');
        const bob = await joinRoom('room-1', 'bob');
        await setMuted(alice, bob, true);

        const heard = next(bob, 'mute-state');
        alice.emit('mute-state', { muted: false });

        assert.deepEqual(await heard, { id: alice.id, muted: false });
        assert.deepEqual(await mutedUsersSeenOnJoining('room-1', 'carol'), []);
    });

    it('tells a newcomer who in the room is already muted', async () => {
        const alice = await joinRoom('room-2', 'alice');
        const bob = await joinRoom('room-2', 'bob');
        await setMuted(alice, bob, true);

        assert.deepEqual(await mutedUsersSeenOnJoining('room-2', 'carol'), [alice.id]);
    });

    it('does not tell other rooms', async () => {
        const alice = await joinRoom('room-a', 'alice');
        const bob = await joinRoom('room-b', 'bob');

        const bobHearsNothing = receivesNothing(bob, 'mute-state');
        alice.emit('mute-state', { muted: true });

        assert.equal(await bobHearsNothing, true);
    });

    it('forgets mute state once the user leaves the room', async () => {
        const alice = await joinRoom('room-3', 'alice');
        const bob = await joinRoom('room-3', 'bob');
        await setMuted(alice, bob, true);

        // Alice leaves and rejoins the same room on the same socket
        const left = next(bob, 'user-left');
        alice.emit('leave-room');
        await left;
        const rejoined = next(bob, 'user-joined');
        alice.emit('join-room', { roomId: 'room-3', userId: 'alice' });
        await rejoined;

        assert.deepEqual(await mutedUsersSeenOnJoining('room-3', 'carol'), []);
    });

    it('forgets mute state once the user disconnects', async () => {
        const alice = await joinRoom('room-4', 'alice');
        const bob = await joinRoom('room-4', 'bob');
        await setMuted(alice, bob, true);

        const left = next(bob, 'user-left');
        alice.close();
        await left;

        assert.deepEqual(await mutedUsersSeenOnJoining('room-4', 'carol'), []);
    });
});
