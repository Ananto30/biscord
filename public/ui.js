// UI management and DOM interactions
import { getSharedState, setState } from './shared-state.js';

let elements = null;

export function getDOMElements() {
    elements ??= {
        joinBtn: document.getElementById('join-btn'),
        muteBtn: document.getElementById('mute-btn'),
        leaveBtn: document.getElementById('leave-btn'),
        copyBtn: document.getElementById('copy-btn'),
        connectionStatus: document.getElementById('connection-status'),
        statusIndicator: document.getElementById('status-indicator'),
        participantCount: document.getElementById('participant-count'),
        participantsList: document.getElementById('participants-list'),
        roomIdDisplay: document.getElementById('room-id'),
        chatInput: document.getElementById('chat-input'),
        sendBtn: document.getElementById('send-btn'),
        sensitivitySlider: document.getElementById('sensitivity-slider'),
        sensitivityValue: document.getElementById('sensitivity-value')
    };
    return elements;
}

// Reflect connection and mute state in the controls
export function updateUI() {
    const { isConnected, isMuted } = getSharedState();
    const { joinBtn, leaveBtn, muteBtn, chatInput, sendBtn, sensitivitySlider, connectionStatus, statusIndicator } =
        getDOMElements();

    joinBtn.style.display = isConnected ? 'none' : 'block';
    leaveBtn.style.display = isConnected ? 'block' : 'none';
    leaveBtn.disabled = !isConnected;

    [muteBtn, chatInput, sendBtn, sensitivitySlider].forEach((el) => {
        el.disabled = !isConnected;
    });

    muteBtn.textContent = isMuted ? '🔇' : '🎤';
    muteBtn.title = isMuted ? 'Unmute' : 'Mute';
    muteBtn.classList.toggle('muted', isMuted);

    connectionStatus.textContent = isConnected ? 'Connected' : 'Disconnected';
    connectionStatus.classList.toggle('text-green-500', isConnected);
    connectionStatus.classList.toggle('font-semibold', isConnected);
    statusIndicator.classList.toggle('bg-green-500', isConnected);
    statusIndicator.classList.toggle('bg-neutral-500', !isConnected);
}

function participantRow(label, isSpeaking) {
    const style = isSpeaking ? 'bg-green-600 text-white' : 'text-neutral-100 hover:bg-neutral-800';
    return `<div class="px-2 py-2 rounded-md text-sm flex items-center gap-2 transition-colors cursor-default ${style}">
        <span class="text-base">👤</span>
        <span>${label}</span>
    </div>`;
}

export function updateParticipantsList() {
    const { isConnected, peerConnections, speakingUsers } = getSharedState();
    const { participantCount, participantsList } = getDOMElements();

    const peerIds = Object.keys(peerConnections);
    participantCount.textContent = isConnected ? peerIds.length + 1 : 0;

    if (!isConnected) {
        participantsList.innerHTML = '<div class="text-sm text-neutral-600">Connect to see participants</div>';
        return;
    }

    participantsList.innerHTML =
        participantRow('You', speakingUsers.self) +
        peerIds.map((id) => participantRow(`User ${id.substring(0, 6)}`, speakingUsers[id])).join('');
}

export function toggleMute() {
    const { localStream } = getSharedState();
    const track = localStream?.getAudioTracks()[0];
    if (!track) return;

    track.enabled = !track.enabled;
    setState('isMuted', !track.enabled);
    updateUI();
}

const SHARE_TARGETS = [
    { label: '💬 WhatsApp', href: (url, text) => `https://wa.me/?text=${text}` },
    { label: '✈️ Telegram', href: (url, text) => `https://t.me/share/url?url=${url}&text=${text}` },
    { label: '𝕏 Twitter', href: (url, text) => `https://twitter.com/intent/tweet?text=${text}` },
    { label: '✉️ Email', href: (url, text) => `mailto:?subject=Voice%20Chat%20Room&body=${text}`, sameTab: true }
];

const SHARE_BUTTON_CLASS =
    'w-full px-4 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 rounded-md text-sm transition-colors text-left block';

// Show a menu for sharing the room link
export function copyRoomUrl() {
    const { copyBtn } = getDOMElements();
    const roomUrl = window.location.href;
    const url = encodeURIComponent(roomUrl);
    const text = encodeURIComponent(`Join my voice chat room: ${roomUrl}`);

    const links = SHARE_TARGETS.map(
        (target) => `<a class="${SHARE_BUTTON_CLASS}" href="${target.href(url, text)}"
            ${target.sameTab ? '' : 'target="_blank" rel="noopener"'}>${target.label}</a>`
    ).join('');

    const menu = document.createElement('div');
    menu.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50';
    menu.innerHTML = `
        <div class="bg-neutral-900 border border-neutral-800 rounded-lg p-4 max-w-sm w-full mx-4">
            <h3 class="text-sm font-semibold text-neutral-100 mb-4">Share Room</h3>
            <div class="space-y-2">
                ${links}
                <button class="${SHARE_BUTTON_CLASS}" data-action="copy">📋 Copy Link</button>
            </div>
            <button class="w-full mt-3 px-4 py-2 bg-neutral-700 hover:bg-neutral-600 text-neutral-100 rounded-md text-sm transition-colors" data-action="close">
                Close
            </button>
        </div>
    `;
    document.body.appendChild(menu);

    menu.addEventListener('click', async (e) => {
        const action = e.target.closest('[data-action]')?.dataset.action;
        const clickedBackdrop = e.target === menu;
        const clickedLink = e.target.closest('a');

        if (action === 'copy') {
            await navigator.clipboard.writeText(roomUrl);
            const originalTitle = copyBtn.title;
            copyBtn.title = 'Copied!';
            copyBtn.style.color = '#23a55a';
            setTimeout(() => {
                copyBtn.title = originalTitle;
                copyBtn.style.color = '';
            }, 2000);
        }

        if (action || clickedBackdrop || clickedLink) {
            menu.remove();
        }
    });
}

export function initializeSensitivitySlider(setMicrophoneSensitivity) {
    const { sensitivitySlider, sensitivityValue } = getDOMElements();

    sensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        setMicrophoneSensitivity(value);
        sensitivityValue.textContent = value.toFixed(1) + 'x';
    });
}
