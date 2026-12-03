/**
 * TURN credentials
 * Exchanges a Cloudflare TURN key for short-lived ICE server credentials
 */

const CREDENTIAL_TTL_SECONDS = 24 * 60 * 60;
// Credentials are valid for 24h, so reusing them for an hour keeps every client well inside their lifetime
const CACHE_MS = 60 * 60 * 1000;

let cached = null; // { iceServers, fetchedAt }

export function resetTurnCache() {
    cached = null;
}

async function fetchIceServers() {
    const { TURN_KEY_ID, TURN_KEY_API_TOKEN } = process.env;
    const response = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${TURN_KEY_ID}/credentials/generate-ice-servers`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${TURN_KEY_API_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ ttl: CREDENTIAL_TTL_SECONDS })
        }
    );
    if (!response.ok) throw new Error(`Cloudflare TURN returned HTTP ${response.status}`);

    return (await response.json()).iceServers;
}

// ICE servers to hand to clients. Empty when TURN isn't configured or Cloudflare is unreachable
// and nothing is cached, so callers can still fall back to STUN.
export async function getTurnIceServers(now = Date.now()) {
    if (!process.env.TURN_KEY_ID || !process.env.TURN_KEY_API_TOKEN) return [];
    if (cached && now - cached.fetchedAt < CACHE_MS) return cached.iceServers;

    try {
        cached = { iceServers: await fetchIceServers(), fetchedAt: now };
    } catch (error) {
        console.error('Could not generate TURN credentials:', error);
    }
    return cached?.iceServers ?? [];
}
