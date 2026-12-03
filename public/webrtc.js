// WebRTC peer connection management (full mesh, one connection per peer)
import { startSpeakingDetector, stopSpeakingDetector } from './audio.js';
import { getSharedState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';

const STUN_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

const configuration = {
    iceServers: STUN_SERVERS,
    bundlePolicy: 'max-bundle'
};

// Fetch short-lived TURN credentials from the server. Without TURN, peers behind strict NATs
// connect for signaling but never exchange audio, so fall back to STUN only if it's unavailable.
export async function loadIceServers() {
    try {
        const response = await fetch('/api/ice-servers', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { iceServers } = await response.json();
        configuration.iceServers = [...STUN_SERVERS, ...iceServers];
    } catch (error) {
        console.warn('Could not load TURN servers, using STUN only:', error);
        configuration.iceServers = STUN_SERVERS;
    }
}

// Opus at 64 kbps mono is Discord's default voice bitrate; browsers default to ~32 kbps.
const VOICE_MAX_BITRATE = 64000;
const RECONNECT_DELAY_MS = 5000;

// Raise Opus bitrate and mark the track as speech. Needs a negotiated sender, so call once connected.
async function applyAudioSenderQuality(pc) {
    for (const sender of pc.getSenders()) {
        if (sender.track?.kind !== 'audio') continue;

        sender.track.contentHint = 'speech';

        try {
            const params = sender.getParameters();
            params.encodings = params.encodings?.length ? params.encodings : [{}];
            Object.assign(params.encodings[0], {
                maxBitrate: VOICE_MAX_BITRATE,
                priority: 'high',
                networkPriority: 'high'
            });
            await sender.setParameters(params);
        } catch (error) {
            console.warn('Could not set audio sender parameters:', error);
        }
    }
}

function clearReconnectTimer(userId) {
    const { reconnectionTimers } = getSharedState();
    clearTimeout(reconnectionTimers[userId]);
    delete reconnectionTimers[userId];
}

async function sendOffer(pc, userId, options) {
    const { socket } = getSharedState();
    await pc.setLocalDescription(await pc.createOffer(options));
    socket.emit('offer', { offer: pc.localDescription, to: userId });
}

// Apply ICE candidates that arrived before the remote description was set
export async function processPendingIceCandidates(userId) {
    const { pendingIceCandidates, peerConnections } = getSharedState();
    const candidates = pendingIceCandidates[userId] ?? [];
    delete pendingIceCandidates[userId];

    for (const candidate of candidates) {
        await peerConnections[userId]?.addIceCandidate(candidate).catch((error) => {
            console.error('Error adding pending ICE candidate:', error);
        });
    }
}

// Create (or return the existing) peer connection. The initiator sends the offer.
export function createPeerConnection(userId, isInitiator) {
    const { socket, localStream, peerConnections, reconnectionTimers } = getSharedState();

    if (peerConnections[userId]) {
        return peerConnections[userId];
    }

    const pc = new RTCPeerConnection(configuration);
    peerConnections[userId] = pc;

    localStream.getAudioTracks().forEach((track) => pc.addTrack(track, localStream));

    pc.ontrack = ({ track, streams }) => {
        if (track.kind !== 'audio') return;

        const audio = new Audio();
        audio.srcObject = streams[0];
        audio.play().catch((error) => console.error('Error playing audio from', userId, ':', error));

        startSpeakingDetector(userId, streams[0]);
    };

    pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
            socket.emit('ice-candidate', { candidate, to: userId });
        }
    };

    pc.onconnectionstatechange = () => {
        switch (pc.connectionState) {
            case 'connected':
                clearReconnectTimer(userId);
                applyAudioSenderQuality(pc);
                updateParticipantsList();
                break;
            case 'disconnected':
                // Often recovers on its own, so wait before restarting ICE
                reconnectionTimers[userId] ??= setTimeout(() => attemptReconnection(userId), RECONNECT_DELAY_MS);
                break;
            case 'failed':
                attemptReconnection(userId);
                break;
            case 'closed':
                cleanupPeerConnection(userId);
                break;
        }
    };

    if (isInitiator) {
        sendOffer(pc, userId).catch((error) => console.error('Error creating offer:', error));
    }

    return pc;
}

// Try an ICE restart; if that fails, rebuild the connection from scratch
function attemptReconnection(userId) {
    const pc = getSharedState().peerConnections[userId];
    if (!pc) return;

    clearReconnectTimer(userId);

    sendOffer(pc, userId, { iceRestart: true }).catch((error) => {
        console.error('Error during ICE restart for', userId, ':', error);
        cleanupPeerConnection(userId);
        createPeerConnection(userId, true);
        updateParticipantsList();
    });
}

export function cleanupPeerConnection(userId) {
    const { peerConnections, pendingIceCandidates } = getSharedState();

    peerConnections[userId]?.close();
    delete peerConnections[userId];
    delete pendingIceCandidates[userId];
    clearReconnectTimer(userId);
    stopSpeakingDetector(userId);

    updateParticipantsList();
}
