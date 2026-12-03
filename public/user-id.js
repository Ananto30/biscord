// Short, shareable user ID persisted in localStorage

const USER_ID_KEY = 'webrtc_user_id';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateShortId() {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function getUserId() {
    try {
        let userId = localStorage.getItem(USER_ID_KEY);
        if (!userId) {
            userId = generateShortId();
            localStorage.setItem(USER_ID_KEY, userId);
        }
        return userId;
    } catch {
        // localStorage unavailable (e.g. private mode): fall back to a temporary ID
        return generateShortId();
    }
}
