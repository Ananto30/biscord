import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { io as connect } from 'socket.io-client';

import { attachSocketIO } from '../src/socket-io.js';

const closesWithin = (promise, ms) =>
    Promise.race([
        promise.then(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), ms))
    ]);

async function startServer() {
    const fastify = Fastify();
    attachSocketIO(fastify);
    await fastify.ready();
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    return { fastify, url: `http://127.0.0.1:${fastify.server.address().port}` };
}

const connected = (client) =>
    new Promise((resolve, reject) => {
        client.once('connect', resolve);
        client.once('connect_error', reject);
    });

describe('shutdown with clients still connected', () => {
    for (const transports of [['websocket'], ['polling', 'websocket']]) {
        it(`closes promptly with a ${transports.join(' then ')} client connected`, async () => {
            const { fastify, url } = await startServer();
            const client = connect(url, { transports, reconnection: true });
            await connected(client);

            const closed = await closesWithin(fastify.close(), 2000);
            client.close();

            assert.equal(closed, true, 'fastify.close() did not finish while a client was connected');
        });
    }
});
