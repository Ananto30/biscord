import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import Fastify from 'fastify';
import { io as connect } from 'socket.io-client';

import { roomsCache } from '../src/cache.js';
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

async function joinRoom(roomId, userId) {
    const client = await connectClient();
    const existing = next(client, 'existing-users');
    client.emit('join-room', { roomId, userId });
    await existing;
    return client;
}

describe('join-room validation', () => {
    it('ignores markup and oversized IDs instead of creating a room', async () => {
        const client = await connectClient();
        const answered = receivesNothing(client, 'existing-users');

        client.emit('join-room', { roomId: '<img src=x onerror=alert(1)>', userId: 'alice' });
        client.emit('join-room', { roomId: 'room', userId: 'a'.repeat(65) });

        assert.equal(await answered, true);
        assert.equal(roomsCache.has('<img src=x onerror=alert(1)>'), false);
    });
});

describe('signaling relay', () => {
    it('relays to a peer in the same room, tagged with the sender', async () => {
        const alice = await joinRoom('sig-1', 'alice');
        const bob = await joinRoom('sig-1', 'bob');

        const received = next(bob, 'offer');
        alice.emit('offer', { to: bob.id, offer: { sdp: 'x' } });

        assert.deepEqual(await received, { offer: { sdp: 'x' }, from: alice.id });
    });

    it('does not relay to a peer in another room', async () => {
        const alice = await joinRoom('sig-2', 'alice');
        const mallory = await joinRoom('sig-3', 'mallory');

        const nothing = receivesNothing(mallory, 'offer');
        alice.emit('offer', { to: mallory.id, offer: {} });

        assert.equal(await nothing, true);
    });

    it('does not let a client broadcast to a room by using its name as the target', async () => {
        const alice = await joinRoom('sig-4', 'alice');
        const mallory = await joinRoom('sig-5', 'mallory');

        const nothing = receivesNothing(alice, 'offer');
        mallory.emit('offer', { to: 'sig-4', offer: {} });

        assert.equal(await nothing, true);
    });
});

describe('malformed payloads', () => {
    it('keeps the server alive and working after null and non-object payloads', async () => {
        const alice = await joinRoom('bad-1', 'alice');
        const bob = await joinRoom('bad-1', 'bob');

        for (const event of ['join-room', 'offer', 'answer', 'ice-candidate', 'mute-state', 'chat-message']) {
            alice.emit(event, null);
            alice.emit(event, 'nope');
            alice.emit(event, 42);
        }
        alice.emit('ping', 'not-a-function');

        const chat = next(bob, 'chat-message');
        alice.emit('chat-message', { message: 'still here' });
        assert.equal((await chat).message, 'still here');
    });
});
