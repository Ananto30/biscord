// Main application entry point
import {
    setMicrophoneSensitivity,
    setupAudioProcessing,
    startSpeakingDetector,
    stopAudioProcessing
} from './audio.js';
import { clearChatMessages, sendMessage } from './chat.js';
import { resetLatencyDisplay, startLatencyMonitoring, stopLatencyMonitoring } from './latency.js';
import { watchConnection } from './reconnect.js';
import { micAudioConstraints } from './noise-cancellation.js';
import { loadMicLevel, loadNoiseCancellation, saveMicLevel, saveNoiseCancellation } from './settings.js';
import { getSharedState, setState } from './shared-state.js';
import { setupSocketHandlers } from './socket-handlers.js';
import {
    copyRoomUrl,
    getDOMElements,
    initializeNoiseCancellationToggle,
    initializeSensitivitySlider,
    initializeSettings,
    toggleMute,
    updateParticipantsList,
    updateUI
} from './ui.js';
import { getUserId } from './user-id.js';
import { cleanupPeerConnection, getUnsupportedReason } from './webrtc.js';

function setMicLevel(value) {
    setMicrophoneSensitivity(value);
    saveMicLevel(value);
}

function initializeApp() {
    const roomId = window.location.pathname.substring(1);
    const userId = getUserId();
    const socket = io();

    setState('roomId', roomId);
    setState('userId', userId);
    setState('socket', socket);
    setState('unsupportedReason', getUnsupportedReason());
    setupSocketHandlers(socket);
    watchConnection(socket, { onLost: handleServerLost, onRestored: handleServerRestored });

    // joinRoom() already switched the UI to "connected" before the server answered, so undo that
    socket.on('join-rejected', ({ reason, maxRoomSize } = {}) => {
        leaveRoom();
        alert(joinRejectedMessage(reason, maxRoomSize));
    });

    const { joinBtn, leaveBtn, muteBtn, quickMuteBtn, copyBtn, sendBtn, chatInput, roomIdDisplay, settingsModal } =
        getDOMElements();
    roomIdDisplay.textContent = roomId;

    joinBtn.addEventListener('click', joinRoom);
    leaveBtn.addEventListener('click', leaveRoom);
    muteBtn.addEventListener('click', toggleMute);
    quickMuteBtn.addEventListener('click', toggleMute);
    copyBtn.addEventListener('click', copyRoomUrl);
    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            sendMessage();
        }
    });
    document.addEventListener('keydown', (e) => {
        const isTyping = e.target.closest('input, textarea, select, [contenteditable]');
        const modalOpen = !settingsModal.hidden;
        const isMuteKey = e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat;
        if (isMuteKey && !isTyping && !modalOpen) {
            toggleMute();
        }
    });
    setMicrophoneSensitivity(loadMicLevel());
    initializeSensitivitySlider(setMicLevel);
    setState('noiseCancellation', loadNoiseCancellation());
    initializeNoiseCancellationToggle(saveNoiseCancellation);
    initializeSettings();

    updateUI();
    updateParticipantsList();
    resetLatencyDisplay();
}

function joinRejectedMessage(reason, maxRoomSize) {
    if (reason === 'room-full') return `This room is full (${maxRoomSize} people maximum). Try again later or start a new room.`;
    if (reason === 'rate-limited') return 'You are joining too quickly. Wait a few seconds and try again.';
    return 'Could not join this room.';
}

async function joinRoom() {
    try {
        const noiseCancellation = getSharedState().noiseCancellation;
        const micStream = await navigator.mediaDevices.getUserMedia({
            audio: micAudioConstraints({ noiseCancellation }),
            video: false
        });

        await setupAudioProcessing(micStream, { noiseCancellation });
        const { socket, roomId, userId, localStream, serverDown } = getSharedState();
        startSpeakingDetector('self', localStream);

        // While the server is unreachable (it can drop during the mic prompt) emitting would only be buffered and
        // then sent twice, once on its own and once by handleServerRestored(), which joins for us when it is back
        if (!serverDown) {
            socket.emit('join-room', { roomId, userId });
            startLatencyMonitoring();
        }

        setState('isConnected', true);
        updateUI();
    } catch (error) {
        console.error('Error joining room:', error);
        stopAudioProcessing();
        alert('Could not start voice chat. Please grant microphone permission and try again.');
    }
}

// Forget the room we were in: every peer connection, plus the per-peer state keyed by socket id
function resetRoomState() {
    Object.keys(getSharedState().peerConnections).forEach(cleanupPeerConnection);
    setState('mutedUsers', {});
    setState('playerSlots', {});
}

function leaveRoom() {
    const { socket } = getSharedState();

    resetRoomState();
    stopAudioProcessing();
    socket.emit('leave-room');
    stopLatencyMonitoring();
    clearChatMessages();

    setState('isConnected', false);
    updateUI();
    updateParticipantsList();
}

function handleServerLost() {
    setState('serverDown', true);
    stopLatencyMonitoring();
    updateUI();
}

// Rooms live only in server memory, so after a restart the server knows nothing about us. Our socket id changed
// too, which makes every existing peer connection stale. Start over in the same room, keeping the open microphone.
function handleServerRestored() {
    setState('serverDown', false);

    const { isConnected, isMuted, socket, roomId, userId } = getSharedState();
    if (isConnected) {
        resetRoomState();

        socket.emit('join-room', { roomId, userId });
        if (isMuted) socket.emit('mute-state', { muted: true });
        startLatencyMonitoring();
    }

    updateUI();
    updateParticipantsList();
}

initializeApp();
