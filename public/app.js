// Main application entry point
import {
    setMicrophoneSensitivity,
    setupAudioProcessing,
    startSpeakingDetector,
    stopAudioProcessing
} from './audio.js';
import { clearChatMessages, sendMessage } from './chat.js';
import { resetLatencyDisplay, startLatencyMonitoring, stopLatencyMonitoring } from './latency.js';
import { loadMicLevel, saveMicLevel } from './settings.js';
import { getSharedState, setState } from './shared-state.js';
import { setupSocketHandlers } from './socket-handlers.js';
import {
    copyRoomUrl,
    getDOMElements,
    initializeSensitivitySlider,
    initializeSettings,
    initializeVoiceDetails,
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

    const { joinBtn, leaveBtn, muteBtn, quickMuteBtn, copyBtn, sendBtn, chatInput, roomIdDisplay, settingsModal } =
        getDOMElements();
    roomIdDisplay.textContent = roomId;

    const userIdDisplay = document.getElementById('fingerprint-display');
    userIdDisplay.textContent = userId;
    userIdDisplay.title = `Your User ID: ${userId} (shareable)`;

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
    initializeSettings();
    initializeVoiceDetails();

    updateUI();
    updateParticipantsList();
    resetLatencyDisplay();
}

async function joinRoom() {
    try {
        const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: false, // gain is controlled by the mic slider
                sampleRate: { ideal: 48000 },
                latency: 0.01,
                channelCount: { ideal: 1 }
            },
            video: false
        });

        await setupAudioProcessing(micStream);
        const { socket, roomId, userId, localStream } = getSharedState();
        startSpeakingDetector('self', localStream);

        socket.emit('join-room', { roomId, userId });

        setState('isConnected', true);
        updateUI();
        startLatencyMonitoring();
    } catch (error) {
        console.error('Error joining room:', error);
        stopAudioProcessing();
        alert('Could not start voice chat. Please grant microphone permission and try again.');
    }
}

function leaveRoom() {
    const { socket, peerConnections } = getSharedState();

    Object.keys(peerConnections).forEach(cleanupPeerConnection);
    stopAudioProcessing();
    socket.emit('leave-room');
    stopLatencyMonitoring();
    clearChatMessages();

    setState('isConnected', false);
    setState('mutedUsers', {});
    updateUI();
    updateParticipantsList();
}

initializeApp();
