// Simple user ID management using localStorage
// Generates a short, shareable UUID for user tracking

const USER_ID_KEY = 'webrtc_user_id';
const USER_ID_CREATED_KEY = 'webrtc_user_id_created';

/**
 * Generate a short random ID (8 characters)
 * @returns {string} A short, URL-safe unique ID
 */
function generateShortId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    const randomValues = new Uint8Array(8);
    crypto.getRandomValues(randomValues);

    for (let i = 0; i < 8; i++) {
        result += chars[randomValues[i] % chars.length];
    }

    return result;
}

/**
 * Get or create user ID from localStorage
 * @returns {string} The user's unique ID
 */
export function getUserId() {
    try {
        // Try to get existing ID from localStorage
        let userId = localStorage.getItem(USER_ID_KEY);

        if (!userId) {
            // Generate new ID
            userId = generateShortId();
            localStorage.setItem(USER_ID_KEY, userId);
            localStorage.setItem(USER_ID_CREATED_KEY, new Date().toISOString());
        }

        return userId;
    } catch (e) {
        console.warn('Could not access localStorage, generating temporary ID:', e);
        // Fallback if localStorage is not available
        return generateShortId();
    }
}

/**
 * Get user ID creation date
 * @returns {string|null} ISO date string or null
 */
export function getUserIdCreatedDate() {
    try {
        return localStorage.getItem(USER_ID_CREATED_KEY);
    } catch (e) {
        return null;
    }
}

/**
 * Clear user ID (for testing/reset)
 */
export function clearUserId() {
    try {
        localStorage.removeItem(USER_ID_KEY);
        localStorage.removeItem(USER_ID_CREATED_KEY);
    } catch (e) {
        console.warn('Could not clear user ID from localStorage:', e);
    }
}
