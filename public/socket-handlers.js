// Socket.IO event handlers
import { displayChatMessage } from './chat.js';
import {
    playJoinedSound,
    playMutedSound,
    playPeerJoinedSound,
    playPeerLeftSound,
    playUnmutedSound
} from './notifications.js';
import { getSharedState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';
import { cleanupPeerConnection, createPeerConnection, failPeer, processPendingIceCandidates } from './webrtc.js';

export function setupSocketHandlers(socket) {
    // Sent before existing-users, so names are known when the roster is drawn
    socket.on('player-slots', (slots) => {
        Object.assign(getSharedState().playerSlots, slots);
    });

    // We're the newcomer: offer to everyone already in the room
    socket.on('existing-users', (users) => {
        users.forEach((userId) => createPeerConnection(userId, true));
        updateParticipantsList();
        playJoinedSound();
    });

    // Someone joined after us: wait for their offer
    socket.on('user-joined', ({ id: userId, slot }) => {
        getSharedState().playerSlots[userId] = slot;
        createPeerConnection(userId, false);
        updateParticipantsList();
        playPeerJoinedSound();
    });

    socket.on('user-left', (userId) => {
        delete getSharedState().mutedUsers[userId];
        delete getSharedState().playerSlots[userId];
        cleanupPeerConnection(userId);
        playPeerLeftSound();
    });

    // Who in the room was already muted when we joined
    socket.on('muted-users', (ids) => {
        const { mutedUsers } = getSharedState();
        ids.forEach((id) => {
            mutedUsers[id] = true;
        });
        updateParticipantsList();
    });

    socket.on('mute-state', ({ id, muted }) => {
        const { mutedUsers } = getSharedState();
        if (muted) mutedUsers[id] = true;
        else delete mutedUsers[id];
        updateParticipantsList();
        if (muted) playMutedSound();
        else playUnmutedSound();
    });

    socket.on('chat-message', ({ message, from, timestamp }) => {
        displayChatMessage(message, from, timestamp, false);
    });

    socket.on('offer', async ({ offer, from }) => {
        try {
            const pc = createPeerConnection(from, false);

            // Both sides offered at once: drop ours and take theirs
            if (pc.signalingState === 'have-local-offer') {
                await pc.setLocalDescription({ type: 'rollback' });
            }

            await pc.setRemoteDescription(offer);
            await processPendingIceCandidates(from);

            await pc.setLocalDescription(await pc.createAnswer());
            socket.emit('answer', { answer: pc.localDescription, to: from });
        } catch (error) {
            console.error('Error handling offer from', from, ':', error);
            failPeer(from);
        }
    });

    socket.on('answer', async ({ answer, from }) => {
        try {
            const pc = getSharedState().peerConnections[from];
            if (!pc) return;

            await pc.setRemoteDescription(answer);
            await processPendingIceCandidates(from);
        } catch (error) {
            console.error('Error handling answer from', from, ':', error);
            failPeer(from);
        }
    });

    socket.on('ice-candidate', async ({ candidate, from }) => {
        try {
            const { peerConnections, pendingIceCandidates } = getSharedState();
            const pc = peerConnections[from];
            if (!pc) return;

            if (pc.remoteDescription) {
                await pc.addIceCandidate(candidate);
            } else {
                // Queue until the remote description is set
                (pendingIceCandidates[from] ??= []).push(candidate);
            }
        } catch (error) {
            console.error('Error adding ICE candidate from', from, ':', error);
        }
    });
}
