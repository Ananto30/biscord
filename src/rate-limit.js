/**
 * Rate Limiting for Login
 * Tracks login attempts per IP address to prevent brute force attacks
 */

// Track login attempts per IP address
// Structure: { ipAddress: { attempts: number, resetTime: timestamp } }
const loginAttempts = new Map();

export const LOGIN_MAX_ATTEMPTS = 3;
export const LOGIN_RESET_INTERVAL = 60 * 60 * 1000; // 1 hour

/**
 * Extract client IP from request.
 * Fastify only honours X-Forwarded-For when TRUST_PROXY is configured, so clients can't spoof it by default.
 */
export function getClientIP(request) {
    return request.ip;
}

/**
 * Check if login attempt is allowed for an IP
 */
export function checkLoginAttempts(ip) {
    const now = Date.now();
    const attempt = loginAttempts.get(ip);

    if (!attempt) {
        return { allowed: true, remaining: LOGIN_MAX_ATTEMPTS };
    }

    // Reset if time window has passed
    if (now - attempt.resetTime > LOGIN_RESET_INTERVAL) {
        loginAttempts.delete(ip);
        return { allowed: true, remaining: LOGIN_MAX_ATTEMPTS };
    }

    const remaining = LOGIN_MAX_ATTEMPTS - attempt.attempts;
    return {
        allowed: remaining > 0,
        remaining: Math.max(0, remaining),
        resetTime: attempt.resetTime
    };
}

/**
 * Record a login attempt for an IP
 */
export function recordLoginAttempt(ip) {
    const now = Date.now();
    const attempt = loginAttempts.get(ip);

    if (!attempt) {
        loginAttempts.set(ip, {
            attempts: 1,
            resetTime: now
        });
    } else {
        attempt.attempts++;
    }
}
