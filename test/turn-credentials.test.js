import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

process.env.TURN_URLS = 'turn:turn.example.com:3478?transport=udp, turn:turn.example.com:3478?transport=tcp';
process.env.TURN_SECRET = 'test-secret';

const { createTurnCredentials } = await import('../src/turn.js');

test('mints coturn use-auth-secret credentials that expire in 6 hours', () => {
    const now = Date.UTC(2026, 0, 1);
    const { urls, username, credential } = createTurnCredentials(now);

    assert.deepEqual(urls, ['turn:turn.example.com:3478?transport=udp', 'turn:turn.example.com:3478?transport=tcp']);
    assert.equal(username, String(now / 1000 + 6 * 60 * 60));
    assert.equal(credential, createHmac('sha1', 'test-secret').update(username).digest('base64'));
});
