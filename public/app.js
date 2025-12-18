// Main application entry point
// Imports from modules
import { setMicrophoneSensitivity, setupAudioProcessing, setupLocalVoiceActivityDetection } from './audio.js';
import { clearChatMessages, sendMessage } from './chat.js';
import { startLatencyMonitoring, stopLatencyMonitoring, updateLatencyDisplay } from './latency.js';
import { getSharedState, setState } from './shared-state.js';
import { setupSocketHandlers } from './socket-handlers.js';
import {
    copyRoomUrl,
    getChatInput,
    getConnectionStatus,
    getCopyBtn,
    getJoinBtn,
    getLeaveBtn,
    getMuteBtn,
    getRoomIdDisplay,
    getRoomUrlInput,
    getSendBtn,
    getStatusIndicator,
    initializeMobileMenu,
    initializeSensitivitySlider,
    toggleMute,
    updateParticipantsList,
    updateUI
} from './ui.js';
import { getUserId } from './user-id.js';

// WebRTC Configuration is now in webrtc.js
// Global state is managed in shared-state.js

// Initialize application
async function initializeApp() {
    // Get room ID from URL
    const roomId = window.location.pathname.substring(1);
    setState('roomId', roomId);

    getRoomIdDisplay().textContent = "Room: " + roomId;
    getRoomUrlInput().value = window.location.href;

    // Initialize Socket.IO
    const socket = io();
    setState('socket', socket);

    // Setup socket event handlers
    setupSocketHandlers(socket);

    // Get or generate user ID on page load
    try {
        const userId = getUserId();
        setState('userId', userId);

        // Display user ID in UI
        const userIdDisplay = document.getElementById('fingerprint-display');
        if (userIdDisplay) {
            userIdDisplay.textContent = userId;
            userIdDisplay.title = `Your User ID: ${userId} (shareable)`;
        }
    } catch (error) {
        console.error('Error getting user ID:', error);
        const userIdDisplay = document.getElementById('fingerprint-display');
        if (userIdDisplay) {
            userIdDisplay.textContent = 'Error';
        }
    }

    // Setup event listeners
    setupEventListeners();

    // Initialize UI
    updateUI();
    updateParticipantsList();
    updateLatencyDisplay();

    // Initialize mobile menu
    initializeMobileMenu();

    // Initialize sensitivity slider
    initializeSensitivitySlider(setMicrophoneSensitivity);
}

function setupEventListeners() {
    const joinBtn = getJoinBtn();
    const muteBtn = getMuteBtn();
    const leaveBtn = getLeaveBtn();
    const copyBtn = getCopyBtn();
    const sendBtn = getSendBtn();
    const chatInput = getChatInput();

    joinBtn.addEventListener('click', joinRoom);
    muteBtn.addEventListener('click', toggleMute);
    leaveBtn.addEventListener('click', leaveRoom);
    copyBtn.addEventListener('click', copyRoomUrl);
    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
}

// Join room function
async function joinRoom() {
    try {
        const state = getSharedState();

        // Ensure user ID exists
        if (!state.userId) {
            setState('userId', getUserId());
        }

        // Request microphone access with optimized audio settings
        const localStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: false, // Disable AGC for manual control
                sampleRate: { ideal: 48000 }, // WebRTC standard sample rate
                latency: 0.01, // Low latency preference
                channelCount: { ideal: 1 } // Mono is fine for voice
            },
            video: false
        });

        setState('localStream', localStream);

        // Set up Web Audio API for gain control and audio enhancement
        await setupAudioProcessing();

        // Set up voice activity detection for local stream
        setupLocalVoiceActivityDetection();

        // IMPORTANT: Ensure local stream is set in shared state before joining room
        const freshState = getSharedState();

        // Emit join-room event with user ID
        freshState.socket.emit('join-room', {
            roomId: freshState.roomId,
            userId: freshState.userId
        });

        setState('isConnected', true);
        updateUI();

        const connectionStatus = getConnectionStatus();
        connectionStatus.textContent = 'Connected';
        connectionStatus.classList.add('text-green-500', 'font-semibold');

        // Update status indicator
        const statusIndicator = getStatusIndicator();
        if (statusIndicator) {
            statusIndicator.classList.remove('bg-neutral-500');
            statusIndicator.classList.add('bg-green-500');
        }

        // Start latency monitoring
        startLatencyMonitoring();

    } catch (error) {
        console.error('Error accessing microphone:', error);
        alert('Could not access microphone. Please grant permission and try again.');
    }
}

// Leave room function
function leaveRoom() {
    const state = getSharedState();

    // Close all peer connections
    Object.values(state.peerConnections).forEach(pc => {
        pc.close();
    });
    state.peerConnections = {};

    // Clear all reconnection timers
    Object.keys(state.reconnectionTimers).forEach(userId => {
        clearTimeout(state.reconnectionTimers[userId]);
    });
    state.reconnectionTimers = {};

    // Clear all pending ICE candidates
    state.pendingIceCandidates = {};

    // Stop local stream
    if (state.localStream) {
        state.localStream.getTracks().forEach(track => track.stop());
        setState('localStream', null);
    }

    // Clean up audio context
    if (state.audioContext) {
        state.audioContext.close();
        setState('audioContext', null);
        setState('gainNode', null);
    }

    // Clean up local voice activity detector
    if (state.localVoiceActivityDetector) {
        if (state.localVoiceActivityDetector.analyser) {
            state.localVoiceActivityDetector.analyser.disconnect();
        }
        if (state.localVoiceActivityDetector.context) {
            state.localVoiceActivityDetector.context.close();
        }
        setState('localVoiceActivityDetector', null);
    }

    // Notify server we're leaving the room
    state.socket.emit('leave-room', {
        roomId: state.roomId,
        userId: state.userId
    });

    // Stop latency monitoring
    stopLatencyMonitoring();

    // Clear chat messages
    clearChatMessages();

    setState('isConnected', false);
    updateUI();
    updateParticipantsList();

    const connectionStatus = getConnectionStatus();
    connectionStatus.textContent = 'Offline';
    connectionStatus.classList.remove('text-green-500', 'font-semibold');

    // Update status indicator
    const statusIndicator = getStatusIndicator();
    if (statusIndicator) {
        statusIndicator.classList.remove('bg-green-500');
        statusIndicator.classList.add('bg-neutral-500');
    }
}

// Initialize the app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp);
} else {
    initializeApp();
}