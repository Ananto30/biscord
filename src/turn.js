/**
 * TURN credentials
 * Mints short-lived credentials for coturn's use-auth-secret mode
 */

import { createHmac } from 'node:crypto';

const TURN_URLS = (process.env.TURN_URLS ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
const TURN_SECRET = process.env.TURN_SECRET;
const TURN_CREDENTIAL_TTL_SECONDS = 6 * 60 * 60;

// Returns null when TURN isn't configured
export function createTurnCredentials(now = Date.now()) {
    if (!TURN_SECRET || TURN_URLS.length === 0) return null;

    const username = String(Math.floor(now / 1000) + TURN_CREDENTIAL_TTL_SECONDS);
    const credential = createHmac('sha1', TURN_SECRET).update(username).digest('base64');
    return { urls: TURN_URLS, username, credential };
}
