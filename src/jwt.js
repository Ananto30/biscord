/**
 * JWT Token Management
 * Handles creation and verification of JWT tokens for authentication
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { config } from './config.js';

// Only used when the analytics dashboard is enabled (see config.js)
const JWT_SECRET = config.analytics?.jwtSecret ?? '';
const JWT_EXPIRY = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Base64URL encode
 */
function base64UrlEncode(str) {
    return Buffer.from(str)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
}

/**
 * Base64URL decode
 */
function base64UrlDecode(str) {
    str += '='.repeat((4 - str.length % 4) % 4);
    return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
}

/**
 * Create JWT token
 */
export function createToken(payload) {
    const header = { alg: 'HS256', typ: 'JWT' };
    const now = Date.now();
    const tokenPayload = {
        ...payload,
        iat: Math.floor(now / 1000),
        exp: Math.floor((now + JWT_EXPIRY) / 1000)
    };

    const headerEncoded = base64UrlEncode(JSON.stringify(header));
    const payloadEncoded = base64UrlEncode(JSON.stringify(tokenPayload));

    const signature = createHmac('sha256', JWT_SECRET)
        .update(`${headerEncoded}.${payloadEncoded}`)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');

    return `${headerEncoded}.${payloadEncoded}.${signature}`;
}

/**
 * Verify JWT token
 */
export function verifyToken(token) {
    if (!JWT_SECRET) {
        return { valid: false, payload: null, error: 'Analytics is disabled' };
    }

    try {
        const [headerEncoded, payloadEncoded, signatureProvided] = token.split('.');

        if (!headerEncoded || !payloadEncoded || !signatureProvided) {
            return { valid: false, payload: null, error: 'Invalid token format' };
        }

        // Verify signature
        const signature = createHmac('sha256', JWT_SECRET)
            .update(`${headerEncoded}.${payloadEncoded}`)
            .digest('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=/g, '');

        const expected = Buffer.from(signature);
        const provided = Buffer.from(signatureProvided);
        if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
            return { valid: false, payload: null, error: 'Invalid signature' };
        }

        const header = JSON.parse(base64UrlDecode(headerEncoded));
        if (header.alg !== 'HS256') {
            return { valid: false, payload: null, error: 'Unsupported algorithm' };
        }

        // Decode payload
        const payload = JSON.parse(base64UrlDecode(payloadEncoded));

        // Check expiration
        const now = Math.floor(Date.now() / 1000);
        if (payload.exp < now) {
            return { valid: false, payload: null, error: 'Token expired' };
        }

        return { valid: true, payload, error: null };
    } catch (error) {
        return { valid: false, payload: null, error: error.message };
    }
}

/**
 * Extract token from Authorization header (Bearer token)
 */
export function extractToken(request) {
    // Only check Authorization header (Bearer token)
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7);
    }

    return null;
}

/**
 * Verify request has valid token
 */
export function isAuthenticated(request) {
    const token = extractToken(request);
    if (!token) return false;

    const result = verifyToken(token);
    return result.valid;
}
