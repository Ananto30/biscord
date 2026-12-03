/**
 * Per-socket event rate limiting.
 *
 * Each kind of event gets its own token bucket: a burst allowance that refills at a steady rate. Events over the
 * limit are dropped. A socket that keeps hammering after being dropped is disconnected.
 */

export const DEFAULT_LIMITS = {
    // Joining a room (spamming it churns every peer's connections)
    join: { burst: 6, perSecond: 0.5 },
    // offer / answer / ice-candidate. Joining a full mesh legitimately sends a few hundred in a burst.
    signal: { burst: 300, perSecond: 50 },
    chat: { burst: 10, perSecond: 1 },
    // mute-state and ping
    misc: { burst: 20, perSecond: 5 }
};

// This many dropped events within STRIKE_WINDOW_MS gets the socket disconnected
export const STRIKE_LIMIT = 100;
export const STRIKE_WINDOW_MS = 60 * 1000;

export class TokenBucket {
    constructor({ burst, perSecond }, now = Date.now) {
        this.burst = burst;
        this.perSecond = perSecond;
        this.now = now;
        this.tokens = burst;
        this.updated = now();
    }

    take() {
        const time = this.now();
        this.tokens = Math.min(this.burst, this.tokens + ((time - this.updated) / 1000) * this.perSecond);
        this.updated = time;

        if (this.tokens < 1) return false;
        this.tokens -= 1;
        return true;
    }
}

/**
 * Rate limiter for a single socket.
 * `take(kind)` says whether the event may proceed; `isAbusive()` says whether the socket should be dropped.
 */
export function createSocketLimiter({ limits = DEFAULT_LIMITS, now = Date.now } = {}) {
    const buckets = Object.fromEntries(Object.entries(limits).map(([kind, limit]) => [kind, new TokenBucket(limit, now)]));
    let strikes = 0;
    let windowStart = now();

    return {
        take(kind) {
            if (buckets[kind].take()) return true;

            const time = now();
            if (time - windowStart > STRIKE_WINDOW_MS) {
                windowStart = time;
                strikes = 0;
            }
            strikes += 1;
            return false;
        },

        isAbusive() {
            return strikes >= STRIKE_LIMIT;
        }
    };
}
