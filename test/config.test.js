import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadConfig } from '../src/config.js';
import { isValidId } from '../src/utils.js';

const STRONG = {
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'a-long-enough-password',
    JWT_SECRET: 'x'.repeat(32)
};

describe('config', () => {
    it('runs with no environment and keeps analytics disabled', () => {
        const config = loadConfig({});
        assert.equal(config.analytics, null);
        assert.equal(config.port, 3456);
        assert.equal(config.trustProxy, false);
        assert.equal(config.corsOrigins, false);
    });

    it('enables analytics with strong credentials', () => {
        assert.equal(loadConfig(STRONG).analytics.username, 'admin');
    });

    it('refuses the example password and secret', () => {
        assert.throws(
            () => loadConfig({ ...STRONG, ADMIN_PASSWORD: 'change_me_to_a_strong_password' }),
            /ADMIN_PASSWORD/
        );
        assert.throws(
            () => loadConfig({ ...STRONG, JWT_SECRET: 'your_jwt_secret_here_change_this' }),
            /JWT_SECRET/
        );
    });

    it('refuses short secrets and half-configured admin credentials', () => {
        assert.throws(() => loadConfig({ ...STRONG, JWT_SECRET: 'short' }), /JWT_SECRET/);
        assert.throws(() => loadConfig({ ADMIN_PASSWORD: STRONG.ADMIN_PASSWORD, JWT_SECRET: STRONG.JWT_SECRET }), /ADMIN_USERNAME/);
    });

    it('parses PORT and rejects bad values', () => {
        assert.equal(loadConfig({ PORT: '8080' }).port, 8080);
        assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT/);
        assert.throws(() => loadConfig({ PORT: '70000' }), /PORT/);
    });

    it('parses TRUST_PROXY', () => {
        assert.equal(loadConfig({ TRUST_PROXY: 'true' }).trustProxy, true);
        assert.equal(loadConfig({ TRUST_PROXY: '1' }).trustProxy, 1);
        assert.deepEqual(loadConfig({ TRUST_PROXY: '10.0.0.0/8, 127.0.0.1' }).trustProxy, ['10.0.0.0/8', '127.0.0.1']);
    });

    it('parses CORS_ORIGINS', () => {
        assert.equal(loadConfig({ CORS_ORIGINS: '*' }).corsOrigins, '*');
        assert.deepEqual(loadConfig({ CORS_ORIGINS: 'https://a.com, https://b.com' }).corsOrigins, ['https://a.com', 'https://b.com']);
    });
});

describe('isValidId', () => {
    it('accepts the IDs the app generates', () => {
        assert.ok(isValidId('9f86d081884c7d65'));
        assert.ok(isValidId('aZ09_-'));
    });

    it('rejects markup, whitespace, empty, oversized and non-string values', () => {
        for (const bad of ['<img src=x onerror=alert(1)>', 'a b', '', 'a'.repeat(65), null, undefined, 42, {}, ['a']]) {
            assert.equal(isValidId(bad), false, String(bad));
        }
    });
});

describe('MAX_ROOM_SIZE', () => {
    it('defaults to 10 and accepts positive integers', () => {
        assert.equal(loadConfig({}).maxRoomSize, 10);
        assert.equal(loadConfig({ MAX_ROOM_SIZE: '4' }).maxRoomSize, 4);
    });

    it('rejects anything else', () => {
        for (const bad of ['0', '-1', '2.5', 'many']) {
            assert.throws(() => loadConfig({ MAX_ROOM_SIZE: bad }), /MAX_ROOM_SIZE/, bad);
        }
    });

    it('caps the room at the number of unique names', () => {
        assert.equal(loadConfig({ MAX_ROOM_SIZE: '444' }).maxRoomSize, 444);
        assert.throws(() => loadConfig({ MAX_ROOM_SIZE: '445' }), /MAX_ROOM_SIZE must be at most 444/);
    });
});
