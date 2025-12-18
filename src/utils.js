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
