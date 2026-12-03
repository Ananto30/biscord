import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSocketLimiter, STRIKE_LIMIT, STRIKE_WINDOW_MS, TokenBucket } from '../src/socket-limits.js';

function fakeClock(start = 1_000_000) {
    let time = start;
    const now = () => time;
    now.advance = (ms) => {
        time += ms;
    };
    return now;
}

describe('TokenBucket', () => {
    it('allows a burst, then refuses', () => {
        const bucket = new TokenBucket({ burst: 3, perSecond: 1 }, fakeClock());
        assert.deepEqual([bucket.take(), bucket.take(), bucket.take(), bucket.take()], [true, true, true, false]);
    });

    it('refills over time but never beyond the burst size', () => {
        const now = fakeClock();
        const bucket = new TokenBucket({ burst: 2, perSecond: 1 }, now);
        bucket.take();
        bucket.take();
        assert.equal(bucket.take(), false);

        now.advance(1000);
        assert.equal(bucket.take(), true);
        assert.equal(bucket.take(), false);

        now.advance(60_000);
        assert.deepEqual([bucket.take(), bucket.take(), bucket.take()], [true, true, false]);
    });

    it('supports fractional refill rates', () => {
        const now = fakeClock();
        const bucket = new TokenBucket({ burst: 1, perSecond: 0.5 }, now);
        bucket.take();
        now.advance(1000);
        assert.equal(bucket.take(), false);
        now.advance(1000);
        assert.equal(bucket.take(), true);
    });
});

describe('socket limiter', () => {
    const limits = { chat: { burst: 1, perSecond: 0.001 }, misc: { burst: 100, perSecond: 100 } };

    it('keeps each kind of event in its own bucket', () => {
        const limiter = createSocketLimiter({ limits, now: fakeClock() });
        assert.equal(limiter.take('chat'), true);
        assert.equal(limiter.take('chat'), false);
        assert.equal(limiter.take('misc'), true);
    });

    it('flags a socket as abusive after enough drops in the window', () => {
        const limiter = createSocketLimiter({ limits, now: fakeClock() });
        limiter.take('chat');
        for (let i = 0; i < STRIKE_LIMIT - 1; i++) limiter.take('chat');
        assert.equal(limiter.isAbusive(), false);
        limiter.take('chat');
        assert.equal(limiter.isAbusive(), true);
    });

    it('forgives occasional drops that are spread out', () => {
        const now = fakeClock();
        const limiter = createSocketLimiter({ limits, now });
        limiter.take('chat');
        for (let i = 0; i < STRIKE_LIMIT; i++) {
            limiter.take('chat');
            now.advance(STRIKE_WINDOW_MS / 2);
        }
        assert.equal(limiter.isAbusive(), false);
    });
});
