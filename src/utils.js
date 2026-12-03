/**
 * Utility Functions
 * Common utilities used throughout the application
 */

import { randomBytes } from 'crypto';

/**
 * Generate random room ID
 */
export function generateRoomId() {
    return randomBytes(8).toString('hex');
}

// Room and user IDs end up in URLs, logs and the admin dashboard, so keep them boring
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidId(value) {
    return typeof value === 'string' && ID_PATTERN.test(value);
}
