// UI management and DOM interactions
import { getSharedState, setState } from './shared-state.js';

let elements = null;

export function getDOMElements() {
    elements ??= {
        joinBtn: document.getElementById('join-btn'),
        muteBtn: document.getElementById('mute-btn'),
        quickMuteBtn: document.getElementById('quick-mute-btn'),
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
        sensitivityValue: document.getElementById('sensitivity-value'),
        voiceDetails: document.getElementById('voice-details')
    };
    return elements;
}

// Matches the layout switch in room.css: sidebar + chat side by side
const WIDE_LAYOUT = '(min-width: 48rem), (min-width: 36rem) and (orientation: landscape)';
// Auto-open the mic panel only where there is room for it beside the participant list
const ROOMY_SIDEBAR = '(min-width: 48rem) and (min-height: 40rem)';

function icon(name, size = '') {
    return `<svg class="icon ${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

// Mic and connection details sit open in a roomy desktop sidebar, tucked away elsewhere
export function initializeVoiceDetails() {
    getDOMElements().voiceDetails.open = window.matchMedia(ROOMY_SIDEBAR).matches;
}

// Reflect connection and mute state in the controls
export function updateUI() {
    const { isConnected, isMuted } = getSharedState();
    const {
        joinBtn,
        leaveBtn,
        muteBtn,
        quickMuteBtn,
        chatInput,
        sendBtn,
        sensitivitySlider,
        connectionStatus
    } = getDOMElements();

    document.body.dataset.connected = String(isConnected);

    joinBtn.hidden = isConnected;
    leaveBtn.hidden = !isConnected;
    muteBtn.hidden = !isConnected;

    [chatInput, sendBtn, sensitivitySlider].forEach((el) => {
        el.disabled = !isConnected;
    });
    chatInput.placeholder = isConnected ? 'Message the room' : 'Join voice to chat';

    muteBtn.innerHTML = `${icon(isMuted ? 'mic-off' : 'mic', 'icon-lg')}<span>${isMuted ? 'Unmute' : 'Mute'}</span>`;
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    muteBtn.classList.toggle('muted', isMuted);

    quickMuteBtn.hidden = !isConnected;
    quickMuteBtn.innerHTML = icon(isMuted ? 'mic-off' : 'mic', 'icon-lg');
    quickMuteBtn.setAttribute('aria-pressed', String(isMuted));
    quickMuteBtn.setAttribute('aria-label', isMuted ? 'Unmute microphone' : 'Mute microphone');
    quickMuteBtn.classList.toggle('muted', isMuted);

    connectionStatus.textContent = isConnected ? 'Connected' : 'Disconnected';
}

// Each player gets a stable colour from their socket id, shared by the roster and the chat.
// The 120-200 band is skipped: green is reserved for "speaking".
export function playerHue(id) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return (200 + (hash % 280)) % 360;
}

function participantRow(label, avatar, isSpeaking, hue) {
    const style = hue === undefined ? '' : ` style="--hue:${hue}"`;
    return `<div class="person" data-speaking="${Boolean(isSpeaking)}"${style}>
        <span class="person-avatar" aria-hidden="true">${avatar}</span>
        <span>${label}</span>
        <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
        ${isSpeaking ? '<span class="sr-only">(speaking)</span>' : ''}
    </div>`;
}

export function updateParticipantsList() {
    const { isConnected, peerConnections, speakingUsers } = getSharedState();
    const { participantCount, participantsList } = getDOMElements();

    const peerIds = Object.keys(peerConnections);
    participantCount.textContent = isConnected ? peerIds.length + 1 : 0;

    if (!isConnected) {
        participantsList.innerHTML = '<div class="people-empty">Join voice to see who\'s here</div>';
        return;
    }

    participantsList.innerHTML =
        participantRow('You', 'Y', speakingUsers.self) +
        peerIds
            .map((id) =>
                participantRow(`User ${id.substring(0, 6)}`, id.substring(0, 2), speakingUsers[id], playerHue(id))
            )
            .join('');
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
    { icon: 'whatsapp', label: 'WhatsApp', href: (url, text) => `https://wa.me/?text=${text}` },
    { icon: 'telegram', label: 'Telegram', href: (url, text) => `https://t.me/share/url?url=${url}&text=${text}` },
    { icon: 'x', label: 'X (Twitter)', href: (url, text) => `https://twitter.com/intent/tweet?text=${text}` },
    {
        icon: 'mail',
        label: 'Email',
        href: (url, text) => `mailto:?subject=Voice%20Chat%20Room&body=${text}`,
        sameTab: true
    }
];

function showShareSheet(roomUrl) {
    const url = encodeURIComponent(roomUrl);
    const text = encodeURIComponent(`Join my voice chat room: ${roomUrl}`);

    const links = SHARE_TARGETS.map(
        (target) => `<a class="btn" href="${target.href(url, text)}"
            ${target.sameTab ? '' : 'target="_blank" rel="noopener"'}>${icon(target.icon)}${target.label}</a>`
    ).join('');

    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.innerHTML = `
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="share-title">
            <div class="sheet-grip" aria-hidden="true"></div>
            <h2 class="sheet-title" id="share-title">Share room</h2>
            <div class="sheet-list">
                <button class="btn btn-primary" data-action="copy">${icon('copy')}<span>Copy link</span></button>
                ${links}
                <button class="btn btn-close" data-action="close">Close</button>
            </div>
        </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => {
        backdrop.remove();
        document.removeEventListener('keydown', onKeydown);
        getDOMElements().copyBtn.focus();
    };
    const onKeydown = (e) => {
        if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeydown);
    backdrop.querySelector('[data-action="copy"]').focus();

    backdrop.addEventListener('click', async (e) => {
        const action = e.target.closest('[data-action]')?.dataset.action;

        if (action === 'copy') {
            const button = e.target.closest('[data-action]');
            try {
                await navigator.clipboard.writeText(roomUrl);
                button.innerHTML = `${icon('check')}<span>Copied</span>`;
                setTimeout(close, 900);
            } catch {
                button.innerHTML = '<span>Could not copy. Copy it from the address bar.</span>';
            }
            return;
        }

        if (action === 'close' || e.target === backdrop || e.target.closest('a')) close();
    });
}

// On phones, use the system share sheet (it lists the user's own apps); elsewhere show our own
export async function copyRoomUrl() {
    const roomUrl = window.location.href;

    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ title: 'Biscord voice chat', text: 'Join my voice chat room', url: roomUrl });
            return;
        } catch (error) {
            if (error.name === 'AbortError') return;
        }
    }

    showShareSheet(roomUrl);
}

export function initializeSensitivitySlider(setMicrophoneSensitivity) {
    const { sensitivitySlider, sensitivityValue } = getDOMElements();

    sensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        setMicrophoneSensitivity(value);
        sensitivityValue.textContent = value.toFixed(1) + 'x';
    });
}
