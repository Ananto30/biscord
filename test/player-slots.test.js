import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import Fastify from 'fastify';
import { io as connect } from 'socket.io-client';

import { registerSocketHandlers } from '../src/socket-handlers.js';
import { attachSocketIO } from '../src/socket-io.js';

let fastify;
let url;
let clients;

beforeEach(async () => {
    fastify = Fastify();
    attachSocketIO(fastify);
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

const next = (client, event, timeout = 1000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), timeout);
        client.once(event, (payload) => {
            clearTimeout(timer);
            resolve(payload);
        });
    });

async function connectClient() {
    const client = connect(url, { transports: ['websocket'] });
    clients.push(client);
    await next(client, 'connect');
    return client;
}

// Join a room and resolve with the slots the server gave the joiner, and who was already there
async function joinRoom(roomId, userId, client = null) {
    const socket = client ?? (await connectClient());
    const slots = next(socket, 'player-slots');
    const existing = next(socket, 'existing-users');
    socket.emit('join-room', { roomId, userId });
    return { client: socket, slots: await slots, existing: await existing };
}

describe('player slots', () => {
    it('gives a lone joiner slot 0, reported under its own socket id', async () => {
        const alice = await joinRoom('room-1', 'alice');

        assert.deepEqual(alice.slots, { [alice.client.id]: 0 });
    });

    it('gives a joiner the slots of everyone already in the room, and a new slot to itself', async () => {
        const alice = await joinRoom('room-1', 'alice');
        const bob = await joinRoom('room-1', 'bob');

        assert.deepEqual(bob.slots, { [alice.client.id]: 0, [bob.client.id]: 1 });
    });

    it('tells everyone already in the room the slot of a newcomer', async () => {
        const alice = await joinRoom('room-1', 'alice');
        const joined = next(alice.client, 'user-joined');

        const bob = await joinRoom('room-1', 'bob');

        assert.deepEqual(await joined, { id: bob.client.id, slot: 1 });
    });

    it('reuses the lowest free slot once its owner leaves', async () => {
        const alice = await joinRoom('room-1', 'alice');
        const bob = await joinRoom('room-1', 'bob');
        alice.client.emit('leave-room');
        await next(bob.client, 'user-left');

        const carol = await joinRoom('room-1', 'carol');

        assert.deepEqual(carol.slots, { [bob.client.id]: 1, [carol.client.id]: 0 });
    });

    it('numbers slots separately in each room', async () => {
        await joinRoom('room-1', 'alice');

        const bob = await joinRoom('room-2', 'bob');

        assert.deepEqual(bob.slots, { [bob.client.id]: 0 });
    });

    it('sends the slots before the existing users, so names are known when the roster is drawn', async () => {
        await joinRoom('room-1', 'alice');
        const order = [];
        const bob = await connectClient();
        bob.onAny((event) => order.push(event));

        bob.emit('join-room', { roomId: 'room-1', userId: 'bob' });
        await next(bob, 'muted-users');

        assert.deepEqual(order.filter((event) => ['player-slots', 'existing-users'].includes(event)), [
            'player-slots',
            'existing-users'
        ]);
    });
});
