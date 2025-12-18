// WebRTC peer connection management
import { setupVoiceActivityDetection as setupVAD } from './audio.js';
import { getSharedState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';

export const configuration = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' }
    ],
    iceCandidatePoolSize: 10,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require'
};

// Process pending ICE candidates after remote description is set
export async function processPendingIceCandidates(userId) {
    const { pendingIceCandidates, peerConnections } = getSharedState();
    const candidates = pendingIceCandidates[userId];

    if (!candidates || candidates.length === 0) {
        return;
    }

    const pc = peerConnections[userId];

    if (pc && pc.remoteDescription) {
        for (const candidate of candidates) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (error) {
                console.error('Error adding pending ICE candidate:', error);
            }
        }
    }

    // Clear the pending candidates
    delete pendingIceCandidates[userId];
}

// Create peer connection
export function createPeerConnection(userId, isInitiator) {
    const { socket, localStream, peerConnections, reconnectionTimers, voiceActivityDetectors, speakingUsers } = getSharedState();

    // Check if connection already exists
    if (peerConnections[userId]) {
        return peerConnections[userId];
    }

    const pc = new RTCPeerConnection(configuration);
    peerConnections[userId] = pc;

    // Add local stream to peer connection FIRST, then set codec preferences
    if (localStream) {
        const audioTracks = localStream.getAudioTracks();
        if (audioTracks.length > 0) {
            audioTracks.forEach((track, index) => {
                const sender = pc.addTrack(track, localStream);

                // Set codec preferences on the sender for better audio quality (if supported)
                try {
                    const audioCodecs = RTCRtpSender.getCapabilities('audio').codecs;
                    // Prioritize high-quality codecs (Opus > G722 > PCMU/PCMA)
                    const preferredCodecs = audioCodecs.filter(codec =>
                        codec.mimeType.toLowerCase().includes('opus')
                    );
                    if (preferredCodecs.length > 0 && sender.setCodecPreferences) {
                        sender.setCodecPreferences(preferredCodecs);
                    }
                } catch (error) {
                    console.warn('Codec preferences not available or not supported');
                }
            });
        } else {
            console.warn('❌ No audio tracks found in local stream for peer:', userId);
        }
    } else {
        console.warn('❌ Local stream is NULL when creating peer connection for:', userId);
    }

    // Handle incoming stream
    pc.ontrack = (event) => {
        if (event.track.kind !== 'audio') {
            console.warn('Ignoring non-audio track from:', userId);
            return;
        }

        const remoteAudio = new Audio();
        remoteAudio.srcObject = event.streams[0];
        remoteAudio.autoplay = true;

        remoteAudio.play().catch(e => console.error('Error playing audio from', userId, ':', e));

        // Set up voice activity detection for this peer
        setupVAD(userId, event.streams[0]);
    };

    // Handle ICE candidates
    pc.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', {
                candidate: event.candidate,
                to: userId
            });
        }
    };

    // Handle connection state changes
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
            // Clear any pending reconnection attempts
            if (reconnectionTimers[userId]) {
                clearTimeout(reconnectionTimers[userId]);
                delete reconnectionTimers[userId];
            }
            updateParticipantsList();
        } else if (pc.connectionState === 'failed') {
            attemptReconnection(userId);
        } else if (pc.connectionState === 'closed') {
            cleanupPeerConnection(userId);
        }
    };

    // Handle ICE connection state changes
    pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
            // Clear any pending reconnection attempts
            if (reconnectionTimers[userId]) {
                clearTimeout(reconnectionTimers[userId]);
                delete reconnectionTimers[userId];
            }
        } else if (pc.iceConnectionState === 'disconnected') {
            // Give it some time to reconnect automatically before taking action
            if (!reconnectionTimers[userId]) {
                reconnectionTimers[userId] = setTimeout(() => {
                    if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
                        attemptReconnection(userId);
                    }
                }, 5000); // Wait 5 seconds before attempting reconnection
            }
        } else if (pc.iceConnectionState === 'failed') {
            attemptReconnection(userId);
        }
    };

    // If we're the initiator, create and send offer
    if (isInitiator) {
        // Create offer immediately after adding tracks
        setTimeout(async () => {
            try {
                const offer = await pc.createOffer({
                    offerToReceiveAudio: true,
                    offerToReceiveVideo: false,
                    voiceActivityDetection: true
                });
                await pc.setLocalDescription(offer);
                socket.emit('offer', { offer, to: userId });
            } catch (error) {
                console.error('❌ Error creating offer:', error);
            }
        }, 100);
    }

    return pc;
}

// Attempt to reconnect to a peer
export function attemptReconnection(userId) {
    const { socket, peerConnections, reconnectionTimers } = getSharedState();

    const pc = peerConnections[userId];
    if (!pc) {
        return;
    }

    // Clear any existing reconnection timer
    if (reconnectionTimers[userId]) {
        clearTimeout(reconnectionTimers[userId]);
        delete reconnectionTimers[userId];
    }

    // Try ICE restart by creating a new offer
    pc.createOffer({ iceRestart: true })
        .then(offer => {
            return pc.setLocalDescription(offer);
        })
        .then(() => {
            socket.emit('offer', { offer: pc.localDescription, to: userId });
        })
        .catch(error => {
            console.error('Error during ICE restart for', userId, ':', error);
            // If ICE restart fails, try recreating the entire connection
            recreatePeerConnection(userId);
        });
}

// Recreate a peer connection from scratch
export function recreatePeerConnection(userId) {
    const { peerConnections, reconnectionTimers } = getSharedState();

    // Clean up old connection
    if (peerConnections[userId]) {
        peerConnections[userId].close();
        delete peerConnections[userId];
    }

    // Clear any reconnection timer
    if (reconnectionTimers[userId]) {
        clearTimeout(reconnectionTimers[userId]);
        delete reconnectionTimers[userId];
    }

    // Create new connection and initiate offer
    createPeerConnection(userId, true);
    updateParticipantsList();
}

// Clean up a peer connection
export function cleanupPeerConnection(userId) {
    const { peerConnections, reconnectionTimers, pendingIceCandidates, voiceActivityDetectors, speakingUsers } = getSharedState();

    if (peerConnections[userId]) {
        peerConnections[userId].close();
        delete peerConnections[userId];
    }

    if (reconnectionTimers[userId]) {
        clearTimeout(reconnectionTimers[userId]);
        delete reconnectionTimers[userId];
    }

    if (pendingIceCandidates[userId]) {
        delete pendingIceCandidates[userId];
    }

    if (voiceActivityDetectors[userId]) {
        voiceActivityDetectors[userId].analyser.disconnect();
        delete voiceActivityDetectors[userId];
    }

    if (speakingUsers[userId]) {
        delete speakingUsers[userId];
    }

    updateParticipantsList();
}
