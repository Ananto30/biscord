// WebRTC peer connection management (full mesh, one connection per peer)
//
// Direct peer-to-peer only: STUN is used purely to discover public addresses and there is deliberately
// no TURN/relay server (see "Why no TURN or relay server" in the README). When a direct connection
// cannot be made we fail fast and say so (see failPeer) instead of retrying silently.
import { startSpeakingDetector, stopSpeakingDetector } from './audio.js';
import { getSharedState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';

export const configuration = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
    bundlePolicy: 'max-bundle'
};

// Opus at 64 kbps mono is Discord's default voice bitrate; browsers default to ~32 kbps.
const VOICE_MAX_BITRATE = 64000;
const RECONNECT_DELAY_MS = 5000;
// A direct connection normally comes up in a second or two. Past this we tell the user it isn't happening.
const CONNECT_TIMEOUT_MS = 15000;

const connectTimeouts = {}; // userId -> timer that reports failure if the peer never connects
const hasConnected = new Set(); // peers that were connected at least once
const restartTried = new Set(); // peers whose ICE restart was already tried since they last connected
const peerAudio = new Map(); // userId -> <audio> element playing that peer

// Why this browser can't do direct voice chat, or null if it can
export function getUnsupportedReason() {
    if (!window.RTCPeerConnection) {
        return 'This browser does not support WebRTC, which Biscord needs to connect you directly to other people. Try a recent Chrome, Edge, Firefox or Safari.';
    }
    if (!window.isSecureContext) {
        return 'Browsers only allow microphone access on secure pages. Open Biscord over https:// (or localhost).';
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        return 'This browser cannot access a microphone, so it cannot join voice chat.';
    }
    if (!window.AudioContext) {
        return 'This browser does not support the Web Audio API that Biscord needs for voice.';
    }
    try {
        new RTCPeerConnection(configuration).close();
    } catch (error) {
        return `WebRTC is blocked in this browser (${error.message}). Check for a privacy setting or extension that disables it.`;
    }
    return null;
}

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

function clearConnectTimeout(userId) {
    clearTimeout(connectTimeouts[userId]);
    delete connectTimeouts[userId];
}

function armConnectTimeout(userId) {
    clearConnectTimeout(userId);
    connectTimeouts[userId] = setTimeout(() => failPeer(userId), CONNECT_TIMEOUT_MS);
}

// A direct connection to this peer isn't happening: surface it. The connection is left alone, so if
// the network recovers it can still come up (the 'connected' handler clears the failure).
export function failPeer(userId) {
    const { peerConnections, failedPeers } = getSharedState();
    const pc = peerConnections[userId];
    // Nothing to report for a peer that is gone or currently has working audio
    if (!pc || pc.connectionState === 'connected') return;

    clearConnectTimeout(userId);
    clearReconnectTimer(userId);
    failedPeers[userId] = true;
    console.error(`No direct connection to ${userId}: ICE state ${pc.iceConnectionState}`);
    updateParticipantsList();
}

// ICE failed. A connection that worked before gets one restart (network change); one that never
// worked can't be fixed by retrying, so report it straight away.
function handleIceFailure(userId) {
    if (hasConnected.has(userId) && !restartTried.has(userId)) {
        attemptReconnection(userId);
    } else {
        failPeer(userId);
    }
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
    const { socket, localStream, peerConnections, reconnectionTimers, failedPeers } = getSharedState();

    if (peerConnections[userId]) {
        return peerConnections[userId];
    }

    const pc = new RTCPeerConnection(configuration);
    peerConnections[userId] = pc;
    armConnectTimeout(userId);

    localStream.getAudioTracks().forEach((track) => pc.addTrack(track, localStream));

    pc.ontrack = ({ track, streams }) => {
        if (track.kind !== 'audio') return;

        const audio = new Audio();
        audio.srcObject = streams[0];
        audio.play().catch((error) => console.error('Error playing audio from', userId, ':', error));
        peerAudio.set(userId, audio);

        startSpeakingDetector(userId, streams[0]);
    };

    pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
            socket.emit('ice-candidate', { candidate, to: userId });
        }
    };

    pc.onconnectionstatechange = () => {
        // A replaced connection can still emit late events; they must not touch its successor
        if (peerConnections[userId] !== pc) return;

        switch (pc.connectionState) {
            case 'connected':
                clearReconnectTimer(userId);
                clearConnectTimeout(userId);
                hasConnected.add(userId);
                restartTried.delete(userId);
                delete failedPeers[userId];
                applyAudioSenderQuality(pc);
                break;
            case 'disconnected':
                // Often recovers on its own, so wait before restarting ICE
                reconnectionTimers[userId] ??= setTimeout(() => attemptReconnection(userId), RECONNECT_DELAY_MS);
                break;
            case 'failed':
                handleIceFailure(userId);
                break;
            case 'closed':
                cleanupPeerConnection(userId);
                return;
        }
        updateParticipantsList();
    };

    if (isInitiator) {
        sendOffer(pc, userId).catch((error) => {
            console.error('Error creating offer:', error);
            failPeer(userId);
        });
    }

    return pc;
}

// Try an ICE restart; if that can't even start, rebuild the connection from scratch.
// Either way it has CONNECT_TIMEOUT_MS to come back before the user is told it failed.
function attemptReconnection(userId) {
    const pc = getSharedState().peerConnections[userId];
    if (!pc) return;

    clearReconnectTimer(userId);
    armConnectTimeout(userId);
    restartTried.add(userId);

    sendOffer(pc, userId, { iceRestart: true }).catch((error) => {
        console.error('Error during ICE restart for', userId, ':', error);
        cleanupPeerConnection(userId);
        createPeerConnection(userId, true);
        updateParticipantsList();
    });
}

// The page was in the background, where browsers pause playback and let connections go stale.
// Start playing paused peers again and don't wait out the usual delay before repairing a connection that dropped.
export function recoverPeerConnections() {
    peerAudio.forEach((audio, userId) => {
        if (audio.paused) audio.play().catch((error) => console.error('Error resuming audio from', userId, ':', error));
    });

    for (const [userId, pc] of Object.entries(getSharedState().peerConnections)) {
        const dropped = pc.connectionState === 'disconnected' || pc.connectionState === 'failed';
        if (dropped && hasConnected.has(userId)) attemptReconnection(userId);
    }
}

export function cleanupPeerConnection(userId) {
    const { peerConnections, pendingIceCandidates, failedPeers } = getSharedState();

    peerAudio.get(userId)?.pause();
    peerAudio.delete(userId);

    peerConnections[userId]?.close();
    delete peerConnections[userId];
    delete pendingIceCandidates[userId];
    delete failedPeers[userId];
    hasConnected.delete(userId);
    restartTried.delete(userId);
    clearReconnectTimer(userId);
    clearConnectTimeout(userId);
    stopSpeakingDetector(userId);

    updateParticipantsList();
}
