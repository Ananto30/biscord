// Socket.IO event handlers
import { displayChatMessage } from './chat.js';
import { playNotificationSound } from './notifications.js';
import { getSharedState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';
import { createPeerConnection, processPendingIceCandidates } from './webrtc.js';

export function setupSocketHandlers(socket) {
    // Handle existing users in the room
    socket.on('existing-users', (users) => {
        // Ensure local stream is ready before creating peer connections
        const { localStream } = getSharedState();
        if (!localStream) {
            console.warn('Local stream not ready yet, deferring peer connection creation');
            // Defer peer connection creation
            setTimeout(() => {
                users.forEach(userId => {
                    createPeerConnection(userId, true);
                });
                updateParticipantsList();
            }, 100);
        } else {
            users.forEach(userId => {
                createPeerConnection(userId, true);
            });
            updateParticipantsList();
        }
    });

    // Handle new user joined
    socket.on('user-joined', (userId) => {
        createPeerConnection(userId, false);
        updateParticipantsList();
        playNotificationSound();
    });

    // Handle user left
    socket.on('user-left', (userId) => {
        const { peerConnections, reconnectionTimers, pendingIceCandidates } = getSharedState();

        if (peerConnections[userId]) {
            peerConnections[userId].close();
            delete peerConnections[userId];
        }
        // Clear any pending reconnection attempts for this user
        if (reconnectionTimers[userId]) {
            clearTimeout(reconnectionTimers[userId]);
            delete reconnectionTimers[userId];
        }
        // Clear any pending ICE candidates
        if (pendingIceCandidates[userId]) {
            delete pendingIceCandidates[userId];
        }
        updateParticipantsList();

        // Play notification sound
        playNotificationSound();
    });

    // Handle incoming chat message
    socket.on('chat-message', ({ message, from, timestamp }) => {
        displayChatMessage(message, from, timestamp, false);
    });

    // Handle WebRTC offer
    socket.on('offer', async ({ offer, from }) => {
        try {
            const sharedState = getSharedState();

            // Ensure local stream is ready
            if (!sharedState.localStream) {
                console.warn('❌ Local stream not ready when receiving offer from:', from, '- deferring offer handling');
                // Retry after a short delay
                setTimeout(() => {
                    socket.emit('request-offer-retry', { from });
                }, 500);
                return;
            }

            if (!sharedState.peerConnections[from]) {
                createPeerConnection(from, false);
            }

            const pc = sharedState.peerConnections[from];

            // Check if we're in a stable state before setting remote description
            if (pc.signalingState !== 'stable') {
                console.warn('⚠️ Signaling state is not stable:', pc.signalingState, '- Rolling back');
                if (pc.signalingState === 'have-local-offer') {
                    await pc.setLocalDescription({ type: 'rollback' });
                }
            }

            await pc.setRemoteDescription(new RTCSessionDescription(offer));

            // Process any pending ICE candidates
            await processPendingIceCandidates(from);

            const answer = await pc.createAnswer({
                voiceActivityDetection: true
            });
            await pc.setLocalDescription(answer);

            socket.emit('answer', { answer, to: from });
        } catch (error) {
            console.error('❌ Error handling offer from', from, ':', error);
        }
    });

    // Handle WebRTC answer
    socket.on('answer', async ({ answer, from }) => {
        try {
            const pc = getSharedState().peerConnections[from];
            if (pc) {
                await pc.setRemoteDescription(new RTCSessionDescription(answer));

                // Process any pending ICE candidates
                await processPendingIceCandidates(from);
            } else {
                console.error('❌ No peer connection found for:', from);
            }
        } catch (error) {
            console.error('❌ Error handling answer from', from, ':', error);
        }
    });

    // Handle ICE candidate
    socket.on('ice-candidate', async ({ candidate, from }) => {
        try {
            const { peerConnections, pendingIceCandidates } = getSharedState();
            const pc = peerConnections[from];

            if (!pc) {
                console.warn('⚠️ No peer connection found for ICE candidate from:', from);
                return;
            }

            if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } else {
                // Queue the candidate until remote description is set
                if (!pendingIceCandidates[from]) {
                    pendingIceCandidates[from] = [];
                }
                pendingIceCandidates[from].push(candidate);
            }
        } catch (error) {
            console.error('❌ Error adding ICE candidate from', from, ':', error);
        }
    });
}
