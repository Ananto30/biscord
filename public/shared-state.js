// Shared application state accessible across modules
const state = {
    socket: null,
    localStream: null,
    peerConnections: {},
    isMuted: false,
    isConnected: false,
    userId: null,
    reconnectionTimers: {},
    pendingIceCandidates: {},
    audioContext: null,
    gainNode: null,
    microphoneSensitivity: 1.5,
    voiceActivityDetectors: {},
    speakingUsers: {},
    localVoiceActivityDetector: null,
    roomId: null,
    latencyCheckInterval: null,
    serverLatency: 0
};

export function getSharedState() {
    return state;
}

export function updateState(updates) {
    Object.assign(state, updates);
}

export function getState(key) {
    return state[key];
}

export function setState(key, value) {
    state[key] = value;
}
