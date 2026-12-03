import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

const { getTurnIceServers, resetTurnCache } = await import('../src/turn.js');

const CLOUDFLARE_RESPONSE = {
    iceServers: [
        { urls: ['stun:stun.cloudflare.com:3478'] },
        { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'user', credential: 'pass' }
    ]
};

const HOUR_MS = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 1);

let fetchMock;

beforeEach(() => {
    process.env.TURN_KEY_ID = 'key-id';
    process.env.TURN_KEY_API_TOKEN = 'key-secret';
    resetTurnCache();
    fetchMock = mock.method(globalThis, 'fetch', async () => Response.json(CLOUDFLARE_RESPONSE, { status: 201 }));
});

afterEach(() => {
    mock.restoreAll();
    delete process.env.TURN_KEY_ID;
    delete process.env.TURN_KEY_API_TOKEN;
});

test('returns no ice servers when the TURN key is not configured', async () => {
    delete process.env.TURN_KEY_ID;

    assert.deepEqual(await getTurnIceServers(NOW), []);
    assert.equal(fetchMock.mock.callCount(), 0);
});

test('requests 24h credentials from Cloudflare with the TURN key', async () => {
    assert.deepEqual(await getTurnIceServers(NOW), CLOUDFLARE_RESPONSE.iceServers);

    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer key-secret');
    assert.deepEqual(JSON.parse(options.body), { ttl: 86400 });
});

test('reuses credentials for an hour so the endpoint cannot hammer the Cloudflare API', async () => {
    await getTurnIceServers(NOW);
    await getTurnIceServers(NOW + HOUR_MS - 1);
    assert.equal(fetchMock.mock.callCount(), 1);

    await getTurnIceServers(NOW + HOUR_MS);
    assert.equal(fetchMock.mock.callCount(), 2);
});

test('falls back to the previous credentials, or none, when Cloudflare fails', async () => {
    mock.method(console, 'error', () => {});
    fetchMock.mock.mockImplementation(async () => new Response('nope', { status: 500 }));
    assert.deepEqual(await getTurnIceServers(NOW), []);

    fetchMock.mock.mockImplementationOnce(async () => Response.json(CLOUDFLARE_RESPONSE, { status: 201 }));
    await getTurnIceServers(NOW);
    assert.deepEqual(await getTurnIceServers(NOW + HOUR_MS), CLOUDFLARE_RESPONSE.iceServers);
});
