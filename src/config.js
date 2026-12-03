/**
 * Runtime configuration, read once from environment variables and validated at startup.
 */

const PLACEHOLDER_VALUES = new Set(['change_me_to_a_strong_password', 'your_jwt_secret_here_change_this']);
const MIN_ADMIN_PASSWORD_LENGTH = 12;
const MIN_JWT_SECRET_LENGTH = 32;

// Every participant connects to every other one directly (full mesh), so cost grows quickly with room size
export const DEFAULT_MAX_ROOM_SIZE = 10;

// Each player in a room gets a unique name (adjective + animal), so the room can't hold more than that many names.
// Must match MAX_NAMED_PLAYERS in public/player-names.js (the test suite checks this).
export const MAX_ROOM_SIZE_LIMIT = 444;

function parsePort(value) {
    if (value === undefined || value === '') return 3001;
    const port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`PORT must be an integer between 1 and 65535, got "${value}".`);
    }
    return port;
}

// Accepts what Fastify's `trustProxy` accepts: true/false, a hop count, or a comma separated list of IPs/CIDRs
function parseMaxRoomSize(value) {
    if (value === undefined || value === '') return DEFAULT_MAX_ROOM_SIZE;
    const size = Number(value);
    if (!Number.isInteger(size) || size < 1) {
        throw new Error(`MAX_ROOM_SIZE must be a positive integer, got "${value}".`);
    }
    if (size > MAX_ROOM_SIZE_LIMIT) {
        throw new Error(`MAX_ROOM_SIZE must be at most ${MAX_ROOM_SIZE_LIMIT} (each player needs a unique name), got "${value}".`);
    }
    return size;
}

function parseTrustProxy(value) {
    if (value === undefined || value === '' || value === 'false') return false;
    if (value === 'true') return true;
    if (/^\d+$/.test(value)) return Number(value);
    return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function parseCorsOrigins(value) {
    if (!value) return false;
    if (value === '*') return '*';
    return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

/**
 * Build the config from an environment object. Throws a readable Error when it is unsafe or malformed.
 *
 * The analytics dashboard is optional: with no ADMIN_USERNAME / ADMIN_PASSWORD it is disabled entirely,
 * so a chat-only deployment needs no secrets.
 */
export function loadConfig(env = process.env) {
    const adminUsername = env.ADMIN_USERNAME || '';
    const adminPassword = env.ADMIN_PASSWORD || '';
    const jwtSecret = env.JWT_SECRET || '';

    const analyticsRequested = Boolean(adminUsername || adminPassword);
    if (analyticsRequested) {
        const problems = [];
        if (!adminUsername || !adminPassword) {
            problems.push('ADMIN_USERNAME and ADMIN_PASSWORD must both be set');
        }
        if (PLACEHOLDER_VALUES.has(adminPassword) || adminPassword.length < MIN_ADMIN_PASSWORD_LENGTH) {
            problems.push(`ADMIN_PASSWORD must be changed from the example and be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`);
        }
        if (PLACEHOLDER_VALUES.has(jwtSecret) || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
            problems.push(`JWT_SECRET must be changed from the example and be at least ${MIN_JWT_SECRET_LENGTH} characters (try: openssl rand -hex 32)`);
        }
        if (problems.length > 0) {
            throw new Error(`Invalid analytics configuration:\n - ${problems.join('\n - ')}\nUnset ADMIN_USERNAME and ADMIN_PASSWORD to disable the analytics dashboard.`);
        }
    }

    return {
        port: parsePort(env.PORT),
        host: env.HOST || '0.0.0.0',
        maxRoomSize: parseMaxRoomSize(env.MAX_ROOM_SIZE),
        trustProxy: parseTrustProxy(env.TRUST_PROXY),
        // false: same-origin only. '*': any origin. Otherwise a list of allowed origins.
        corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
        roomsFile: env.ROOMS_FILE || '',
        analytics: analyticsRequested ? { username: adminUsername, password: adminPassword, jwtSecret } : null
    };
}

export const config = loadConfig();
