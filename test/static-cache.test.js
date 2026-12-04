import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';

import { revalidateAlways } from '../src/static-cache.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

let fastify;

before(async () => {
    fastify = Fastify();
    await fastify.register(fastifyStatic, { root: publicDir, prefix: '/public/', ...revalidateAlways });
    fastify.get('/room', async (request, reply) => reply.type('text/html').sendFile('room.html'));
    await fastify.ready();
});

after(() => fastify.close());

// Cloudflare turns a max-age of 0 into its 4 hour default, so a deploy would not reach browsers for hours.
// "no-cache" keeps the file cacheable but makes every load check the ETag first.
describe('static file caching', () => {
    it('makes browsers and proxies revalidate scripts on every load', async () => {
        const response = await fastify.inject('/public/app.js');
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['cache-control'], 'no-cache');
        assert.ok(response.headers.etag);
    });

    it('does the same for the room page', async () => {
        const response = await fastify.inject('/room');
        assert.equal(response.headers['cache-control'], 'no-cache');
    });

    it('answers an unchanged file with a cheap 304', async () => {
        const first = await fastify.inject('/public/app.js');
        const second = await fastify.inject({
            url: '/public/app.js',
            headers: { 'if-none-match': first.headers.etag }
        });
        assert.equal(second.statusCode, 304);
        assert.equal(second.headers['cache-control'], 'no-cache');
    });
});
