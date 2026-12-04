// Shared application state accessible across modules
const state = {
    socket: null,
    roomId: null,
    userId: null,
    isConnected: false,
    serverDown: false, // the socket lost the server and is trying to get back
    isMuted: false,
    micStream: null, // raw microphone stream
    micSource: null, // audio graph node reading micStream
    micEntry: null, // first node after micSource, where a replacement microphone plugs in
    localStream: null, // processed stream sent to peers
    audioContext: null,
    gainNode: null,
    noiseNode: null, // RNNoise worklet, when noise cancellation is running
    noiseCancellation: true,
    microphoneSensitivity: 1.5,
    peerConnections: {},
    reconnectionTimers: {},
    pendingIceCandidates: {},
    failedPeers: {}, // peers we could not reach directly, keyed by peer id
    unsupportedReason: null, // set when this browser can't do direct voice chat at all
    voiceActivityDetectors: {}, // keyed by peer id, or 'self'
    speakingUsers: {},
    mutedUsers: {}, // peers who muted their mic, keyed by peer id
    playerSlots: {} // server-assigned slot per socket id in the current room, unique within the room
};

export function getSharedState() {
    return state;
}

export function getState(key) {
    return state[key];
}

export function setState(key, value) {
    state[key] = value;
}
