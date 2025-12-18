// UI management and DOM interactions
import { getSharedState, setState } from './shared-state.js';

// DOM elements cache
let domElements = null;

function getDOMElements() {
    if (domElements) return domElements;

    domElements = {
        joinBtn: document.getElementById('join-btn'),
        muteBtn: document.getElementById('mute-btn'),
        leaveBtn: document.getElementById('leave-btn'),
        connectionStatus: document.getElementById('connection-status'),
        participantCount: document.getElementById('participant-count'),
        participantsList: document.getElementById('participants-list'),
        roomIdDisplay: document.getElementById('room-id'),
        roomUrlInput: document.getElementById('room-url'),
        copyBtn: document.getElementById('copy-btn'),
        chatInput: document.getElementById('chat-input'),
        sendBtn: document.getElementById('send-btn'),
        statusIndicator: document.getElementById('status-indicator'),
        menuToggle: document.getElementById('menu-toggle'),
        sidebar: document.getElementById('sidebar'),
        appMain: document.querySelector('.app-main'),
        sensitivitySlider: document.getElementById('sensitivity-slider'),
        sensitivityValue: document.getElementById('sensitivity-value')
    };

    return domElements;
}

// Update UI state
export function updateUI() {
    const { isConnected } = getSharedState();
    const { joinBtn, leaveBtn, muteBtn, chatInput, sendBtn, sensitivitySlider } = getDOMElements();

    joinBtn.disabled = isConnected;
    joinBtn.style.display = isConnected ? 'none' : 'block';

    leaveBtn.disabled = !isConnected;
    leaveBtn.style.display = isConnected ? 'block' : 'none';

    muteBtn.disabled = !isConnected;
    chatInput.disabled = !isConnected;
    sendBtn.disabled = !isConnected;

    // Enable/disable sensitivity slider
    if (sensitivitySlider) {
        sensitivitySlider.disabled = !isConnected;
    }
}

// Update participants list
export function updateParticipantsList() {
    const { isConnected, peerConnections, speakingUsers } = getSharedState();
    const { participantCount, participantsList } = getDOMElements();

    const peerIds = Object.keys(peerConnections);
    const totalParticipants = isConnected ? peerIds.length + 1 : 0;

    // Update participant count badge
    const countBadge = document.querySelector('.participant-badge');
    if (countBadge) {
        countBadge.textContent = totalParticipants;
    }

    participantCount.textContent = totalParticipants;

    if (totalParticipants === 0) {
        participantsList.innerHTML = '<div class="text-sm text-neutral-600">Connect to see participants</div>';
    } else {
        let html = '';
        if (isConnected) {
            const isSpeaking = speakingUsers['self'] ? 'bg-green-600 text-white' : 'text-neutral-100 hover:bg-neutral-800';
            html += `<div class="px-2 py-2 rounded-md text-sm text-neutral-100 flex items-center gap-2 transition-colors cursor-default ${isSpeaking}">
                <span class="text-base">👤</span>
                <span>You</span>
            </div>`;
        }
        peerIds.forEach(peerId => {
            const isSpeaking = speakingUsers[peerId] ? 'bg-green-600 text-white' : 'text-neutral-100 hover:bg-neutral-800';
            html += `<div class="px-2 py-2 rounded-md text-sm text-neutral-100 flex items-center gap-2 transition-colors cursor-default ${isSpeaking}" data-peer-id="${peerId}">
                <span class="text-base">👤</span>
                <span>User ${peerId.substring(0, 6)}</span>
            </div>`;
        });
        participantsList.innerHTML = html;
    }
}

// Toggle mute
export function toggleMute() {
    const { localStream } = getSharedState();
    let { isMuted } = getSharedState();
    const { muteBtn } = getDOMElements();

    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        audioTrack.enabled = !audioTrack.enabled;
        isMuted = !audioTrack.enabled;
        setState('isMuted', isMuted);

        const icon = muteBtn.querySelector('.icon');
        if (icon) {
            icon.textContent = isMuted ? '🔇' : '🔊';
        }
        muteBtn.classList.toggle('muted', isMuted);
        muteBtn.title = isMuted ? 'Unmute' : 'Mute';
    }
}

// Share room URL via messaging apps
export function copyRoomUrl() {
    const { roomUrlInput, copyBtn } = getDOMElements();
    const roomUrl = roomUrlInput.value;
    const message = `Join my voice chat room: ${roomUrl}`;

    // Create share menu
    const shareMenu = document.createElement('div');
    shareMenu.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50';
    shareMenu.innerHTML = `
        <div class="bg-neutral-900 border border-neutral-800 rounded-lg p-4 max-w-sm w-full mx-4">
            <h3 class="text-sm font-semibold text-neutral-100 mb-4">Share Room</h3>
            <div class="space-y-2">
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="whatsapp">
                    💬 WhatsApp
                </button>
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="messenger">
                    👤 Messenger
                </button>
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="telegram">
                    ✈️ Telegram
                </button>
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="twitter">
                    𝕏 Twitter
                </button>
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="email">
                    ✉️ Email
                </button>
                <button class="share-option w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left" data-app="copy">
                    📋 Copy Link
                </button>
            </div>
            <button class="close-share w-full mt-3 px-4 py-2 bg-neutral-700 hover:bg-neutral-600 text-neutral-100 rounded-md text-sm transition-colors">
                Close
            </button>
        </div>
    `;

    document.body.appendChild(shareMenu);

    // Handle share options
    shareMenu.querySelectorAll('.share-option').forEach(btn => {
        btn.addEventListener('click', () => {
            const app = btn.getAttribute('data-app');
            const encodedMessage = encodeURIComponent(message);

            switch (app) {
                case 'whatsapp':
                    window.open(`https://wa.me/?text=${encodedMessage}`, '_blank');
                    break;
                case 'messenger':
                    window.open(`https://www.facebook.com/dialog/send?app_id=YOUR_APP_ID&link=${encodeURIComponent(roomUrl)}&redirect_uri=${encodeURIComponent(roomUrl)}`, '_blank');
                    break;
                case 'telegram':
                    window.open(`https://t.me/share/url?url=${encodeURIComponent(roomUrl)}&text=${encodedMessage}`, '_blank');
                    break;
                case 'twitter':
                    window.open(`https://twitter.com/intent/tweet?text=${encodedMessage}`, '_blank');
                    break;
                case 'email':
                    window.location.href = `mailto:?subject=Voice Chat Room&body=${encodedMessage}`;
                    break;
                case 'copy':
                    roomUrlInput.select();
                    document.execCommand('copy');
                    const originalTitle = copyBtn.title;
                    copyBtn.title = 'Copied!';
                    copyBtn.style.color = '#23a55a';
                    setTimeout(() => {
                        copyBtn.title = originalTitle;
                        copyBtn.style.color = '';
                    }, 2000);
                    break;
            }
            shareMenu.remove();
        });
    });

    // Handle close button
    shareMenu.querySelector('.close-share').addEventListener('click', () => {
        shareMenu.remove();
    });

    // Close on background click
    shareMenu.addEventListener('click', (e) => {
        if (e.target === shareMenu) {
            shareMenu.remove();
        }
    });
}

// Initialize mobile menu
export function initializeMobileMenu() {
    const { menuToggle, sidebar, appMain } = getDOMElements();

    if (!menuToggle || !sidebar || !appMain) return;

    menuToggle.addEventListener('click', () => {
        sidebar.classList.toggle('mobile-open');
        appMain.classList.toggle('sidebar-open');
    });

    // Close sidebar when clicking overlay
    appMain.addEventListener('click', (e) => {
        if (appMain.classList.contains('sidebar-open') && !sidebar.contains(e.target)) {
            sidebar.classList.remove('mobile-open');
            appMain.classList.remove('sidebar-open');
        }
    });
}

// Initialize sensitivity slider
export function initializeSensitivitySlider(setMicrophoneSensitivity) {
    const { sensitivitySlider, sensitivityValue } = getDOMElements();

    if (!sensitivitySlider) return;

    sensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        setMicrophoneSensitivity(value);
        if (sensitivityValue) {
            sensitivityValue.textContent = value.toFixed(1) + 'x';
        }
    });
}

// Get room ID display element
export function getRoomIdDisplay() {
    return getDOMElements().roomIdDisplay;
}

// Get room URL input element
export function getRoomUrlInput() {
    return getDOMElements().roomUrlInput;
}

// Get connection status element
export function getConnectionStatus() {
    return getDOMElements().connectionStatus;
}

// Get status indicator element
export function getStatusIndicator() {
    return getDOMElements().statusIndicator;
}

// Get chat input element
export function getChatInput() {
    return getDOMElements().chatInput;
}

// Get send button
export function getSendBtn() {
    return getDOMElements().sendBtn;
}

// Get join button
export function getJoinBtn() {
    return getDOMElements().joinBtn;
}

// Get leave button
export function getLeaveBtn() {
    return getDOMElements().leaveBtn;
}

// Get mute button
export function getMuteBtn() {
    return getDOMElements().muteBtn;
}

// Get copy button
export function getCopyBtn() {
    return getDOMElements().copyBtn;
}
