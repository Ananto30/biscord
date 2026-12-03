import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import Fastify from 'fastify';
import { io as connect } from 'socket.io-client';

import { registerSocketHandlers } from '../src/socket-handlers.js';
import { attachSocketIO } from '../src/socket-io.js';

let fastify;
let url;
let clients = [];

async function start(options) {
    fastify = Fastify();
    attachSocketIO(fastify);
    await fastify.ready();
    registerSocketHandlers(fastify, () => {}, options);
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    url = `http://127.0.0.1:${fastify.server.address().port}`;
}

afterEach(async () => {
    clients.forEach((client) => client.close());
    clients = [];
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
    const client = connect(url, { transports: ['websocket'], reconnection: false });
    clients.push(client);
    await next(client, 'connect');
    return client;
}

// Resolves with whichever answer the server gives to a join: 'joined' or the rejection payload
async function tryJoin(client, roomId, userId) {
    const answer = Promise.race([
        next(client, 'existing-users').then(() => 'joined'),
        next(client, 'join-rejected')
    ]);
    client.emit('join-room', { roomId, userId });
    return answer;
}

async function joinedClient(roomId, userId) {
    const client = await connectClient();
    assert.equal(await tryJoin(client, roomId, userId), 'joined');
    return client;
}

describe('room size limit', () => {
    it('rejects joins beyond the maximum and tells the client why', async () => {
        await start({ maxRoomSize: 2 });
        await joinedClient('full-1', 'alice');
        await joinedClient('full-1', 'bob');

        const carol = await connectClient();
        assert.deepEqual(await tryJoin(carol, 'full-1', 'carol'), { reason: 'room-full', maxRoomSize: 2 });
    });

    it('does not tell the people in a full room about the rejected newcomer', async () => {
        await start({ maxRoomSize: 1 });
        const alice = await joinedClient('full-2', 'alice');

        const nothing = receivesNothing(alice, 'user-joined');
        const bob = await connectClient();
        await tryJoin(bob, 'full-2', 'bob');
        assert.equal(await nothing, true);
    });

    it('counts every connection, even from the same user', async () => {
        await start({ maxRoomSize: 2 });
        await joinedClient('full-3', 'alice');
        await joinedClient('full-3', 'alice');

        const third = await connectClient();
        assert.equal((await tryJoin(third, 'full-3', 'alice')).reason, 'room-full');
    });

    it('frees the slot when someone leaves', async () => {
        await start({ maxRoomSize: 1 });
        const alice = await joinedClient('full-4', 'alice');

        const bob = await connectClient();
        assert.equal((await tryJoin(bob, 'full-4', 'bob')).reason, 'room-full');

        alice.emit('leave-room');
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equal(await tryJoin(bob, 'full-4', 'bob'), 'joined');
    });

    it('lets someone already in the room join it again', async () => {
        await start({ maxRoomSize: 1 });
        const alice = await joinedClient('full-5', 'alice');
        assert.equal(await tryJoin(alice, 'full-5', 'alice'), 'joined');
    });

    it('only limits the full room', async () => {
        await start({ maxRoomSize: 1 });
        await joinedClient('full-6', 'alice');
        await joinedClient('other-room', 'bob');
    });
});

describe('event rate limits', () => {
    it('rejects joins that come too fast', async () => {
        await start({ limits: { join: { burst: 2, perSecond: 0.001 }, signal: { burst: 10, perSecond: 10 }, chat: { burst: 10, perSecond: 10 }, misc: { burst: 10, perSecond: 10 } } });
        const client = await connectClient();

        assert.equal(await tryJoin(client, 'rate-1', 'alice'), 'joined');
        assert.equal(await tryJoin(client, 'rate-1', 'alice'), 'joined');
        assert.deepEqual(await tryJoin(client, 'rate-1', 'alice'), { reason: 'rate-limited' });
    });

    it('drops chat messages over the limit but keeps the connection', async () => {
        await start({ limits: { join: { burst: 5, perSecond: 5 }, signal: { burst: 10, perSecond: 10 }, chat: { burst: 3, perSecond: 0.001 }, misc: { burst: 10, perSecond: 10 } } });
        const alice = await joinedClient('rate-2', 'alice');
        const bob = await joinedClient('rate-2', 'bob');

        let received = 0;
        bob.on('chat-message', () => {
            received += 1;
        });
        for (let i = 0; i < 20; i++) alice.emit('chat-message', { message: `m${i}` });
        await new Promise((resolve) => setTimeout(resolve, 200));

        assert.equal(received, 3);
        assert.equal(alice.connected, true);
    });

    it('disconnects a socket that keeps flooding', async () => {
        await start({ limits: { join: { burst: 5, perSecond: 5 }, signal: { burst: 5, perSecond: 0.001 }, chat: { burst: 10, perSecond: 10 }, misc: { burst: 10, perSecond: 10 } } });
        const alice = await joinedClient('rate-3', 'alice');
        const bob = await joinedClient('rate-3', 'bob');

        const closed = next(alice, 'disconnect');
        for (let i = 0; i < 300; i++) alice.emit('ice-candidate', { to: bob.id, candidate: {} });

        await closed;
        assert.equal(bob.connected, true);
    });

    it('lets the normal signaling burst of joining a full room through', async () => {
        await start({ maxRoomSize: 10 });
        const alice = await joinedClient('rate-4', 'alice');
        const bob = await joinedClient('rate-4', 'bob');

        let received = 0;
        bob.on('ice-candidate', () => {
            received += 1;
        });
        for (let i = 0; i < 200; i++) alice.emit('ice-candidate', { to: bob.id, candidate: {} });
        await new Promise((resolve) => setTimeout(resolve, 300));

        assert.equal(received, 200);
    });
});
