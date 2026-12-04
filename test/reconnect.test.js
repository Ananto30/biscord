import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import Fastify from 'fastify';
import { io as connect } from 'socket.io-client';

import { watchConnection } from '../public/reconnect.js';
import { registerSocketHandlers } from '../src/socket-handlers.js';
import { attachSocketIO } from '../src/socket-io.js';

let servers = [];
let clients = [];

async function startServer(port = 0) {
    const fastify = Fastify();
    attachSocketIO(fastify);
    await fastify.ready();
    registerSocketHandlers(fastify);
    await fastify.listen({ port, host: '127.0.0.1' });
    servers.push(fastify);
    return fastify;
}

const portOf = (fastify) => fastify.server.address().port;

function connectClient(port) {
    const client = connect(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        reconnectionDelay: 20,
        reconnectionDelayMax: 100
    });
    clients.push(client);
    return client;
}

const until = async (condition, ms = 3000) => {
    const deadline = Date.now() + ms;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error('timed out waiting for condition');
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
};

// Watches a client and records what the watcher reported, in order
function watch(client) {
    const events = [];
    watchConnection(client, {
        onLost: () => events.push('lost'),
        onRestored: () => events.push('restored'),
        retryDelayMs: 20
    });
    return events;
}

afterEach(async () => {
    clients.forEach((client) => client.close());
    await Promise.all(servers.map((fastify) => fastify.close().catch(() => {})));
    servers = [];
    clients = [];
});

describe('watchConnection', () => {
    it('reports the loss and the recovery when the server restarts', async () => {
        const server = await startServer();
        const port = portOf(server);
        const client = connectClient(port);
        const events = watch(client);
        await until(() => client.connected);

        await server.close();
        await until(() => events.includes('lost'));
        assert.deepEqual(events, ['lost']);

        await startServer(port);
        await until(() => events.includes('restored'));
        assert.deepEqual(events, ['lost', 'restored']);
    });

    it('reconnects after the server closes the connection but stays up', async () => {
        const server = await startServer();
        const client = connectClient(portOf(server));
        const events = watch(client);
        await until(() => client.connected);

        server.io.disconnectSockets(true);

        await until(() => events.includes('restored'));
        assert.deepEqual(events, ['lost', 'restored']);
        assert.equal(client.connected, true);
    });

    it('reports a dropped network connection once and recovers', async () => {
        const server = await startServer();
        const client = connectClient(portOf(server));
        const events = watch(client);
        await until(() => client.connected);

        client.io.engine.close();

        await until(() => events.includes('restored'));
        assert.deepEqual(events, ['lost', 'restored']);
    });

    it('reports a server that was never reachable, then recovers when it appears', async () => {
        const unused = await startServer();
        const port = portOf(unused);
        await unused.close();

        const client = connectClient(port);
        const events = watch(client);
        await until(() => events.includes('lost'));
        assert.deepEqual(events, ['lost']);

        await startServer(port);
        await until(() => events.includes('restored'));
        assert.deepEqual(events, ['lost', 'restored']);
    });

    it('stays quiet on the first connect', async () => {
        const server = await startServer();
        const client = connectClient(portOf(server));
        const events = watch(client);
        await until(() => client.connected);

        assert.deepEqual(events, []);
    });
});

describe('rejoining after a server restart', () => {
    it('puts everyone back in the room they were in', async () => {
        const roomId = 'restart-room';
        const server = await startServer();
        const port = portOf(server);

        // The same glue the app uses: on restore, join the room again
        const person = (userId) => {
            const client = connectClient(port);
            const seen = new Set();
            client.on('existing-users', (ids) => ids.forEach((id) => seen.add(id)));
            client.on('user-joined', ({ id }) => seen.add(id));
            watchConnection(client, {
                onLost: () => seen.clear(),
                onRestored: () => client.emit('join-room', { roomId, userId }),
                retryDelayMs: 20
            });
            client.emit('join-room', { roomId, userId });
            return { client, seen };
        };

        const alice = person('alice');
        const bob = person('bob');
        await until(() => alice.seen.has(bob.client.id) || bob.seen.has(alice.client.id));

        await server.close();
        await startServer(port);

        await until(() => alice.client.connected && bob.client.connected);
        await until(() => alice.seen.has(bob.client.id) || bob.seen.has(alice.client.id));

        // They can talk to each other again
        const received = new Promise((resolve) => bob.client.once('chat-message', resolve));
        alice.client.emit('chat-message', { message: 'back again' });
        const { message, from } = await received;
        assert.equal(message, 'back again');
        assert.equal(from, alice.client.id);
    });
});
