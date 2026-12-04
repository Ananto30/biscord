// UI management and DOM interactions
import { describeWebrtcDetails, gatherWebrtcDetails } from './connection-details.js';
import { playMutedSound, playUnmutedSound } from './notifications.js';
import { animalOf, hashId, nameOf } from './player-names.js';
import { getSharedState, getState, setState } from './shared-state.js';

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
        noiseCancellationToggle: document.getElementById('noise-cancellation-toggle'),
        settingsBtn: document.getElementById('settings-btn'),
        settingsModal: document.getElementById('settings-modal'),
        settingsCloseBtn: document.getElementById('settings-close-btn'),
        connectionDetails: document.getElementById('connection-details'),

        p2pAlert: document.getElementById('p2p-alert'),
        p2pAlertTitle: document.getElementById('p2p-alert-title'),
        p2pAlertText: document.getElementById('p2p-alert-text')
    };
    return elements;
}

// Matches the layout switch in room.css: sidebar + chat side by side
const WIDE_LAYOUT = '(min-width: 48rem), (min-width: 36rem) and (orientation: landscape)';


function icon(name, size = '') {
    return `<svg class="icon ${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}


// Reflect connection and mute state in the controls
export function updateUI() {
    const { isConnected, isMuted, unsupportedReason, serverDown } = getSharedState();
    const {
        joinBtn,
        leaveBtn,
        muteBtn,
        quickMuteBtn,
        chatInput,
        sendBtn,
        connectionStatus
    } = getDOMElements();

    document.body.dataset.connected = String(isConnected);
    document.body.dataset.server = serverDown ? 'down' : 'up';

    joinBtn.hidden = isConnected;
    joinBtn.disabled = Boolean(unsupportedReason) || serverDown;
    leaveBtn.hidden = !isConnected;
    muteBtn.hidden = !isConnected;

    [chatInput, sendBtn].forEach((el) => {
        el.disabled = !isConnected || serverDown;
    });
    chatInput.placeholder = serverDown ? 'Reconnecting…' : isConnected ? 'Message the room' : 'Join voice to chat';

    muteBtn.innerHTML = `${icon(isMuted ? 'mic-off' : 'mic', 'icon-lg')}<span>${isMuted ? 'Unmute' : 'Mute'}</span>`;
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    muteBtn.classList.toggle('muted', isMuted);

    quickMuteBtn.hidden = !isConnected;
    quickMuteBtn.innerHTML = icon(isMuted ? 'mic-off' : 'mic', 'icon-lg');
    quickMuteBtn.setAttribute('aria-pressed', String(isMuted));
    quickMuteBtn.setAttribute('aria-label', isMuted ? 'Unmute microphone' : 'Mute microphone');
    quickMuteBtn.classList.toggle('muted', isMuted);

    connectionStatus.textContent = serverDown ? 'Server unreachable, reconnecting…' : isConnected ? 'Connected' : 'Disconnected';
}

// Each player gets a stable colour from their socket id, shared by the roster and the chat.
// The 120-200 band is skipped: green is reserved for "speaking".
export function playerHue(id) {
    return (200 + (hashId(id) % 280)) % 360;
}

function participantRow({ label, avatar, isSpeaking, isMuted, hue, status }) {
    const style = hue === undefined ? '' : ` style="--hue:${hue}"`;
    const state = status ? ` data-state="${status.state}"` : '';
    return `<div class="person" data-speaking="${Boolean(isSpeaking)}" data-muted="${Boolean(isMuted)}"${state}${style}>
        <span class="person-avatar" aria-hidden="true">${avatar}</span>
        <span>${label}</span>
        ${status ? `<span class="person-status">${status.text}</span>` : ''}
        ${isMuted ? `${icon('mic-off', 'person-muted')}<span class="sr-only">(muted)</span>` : ''}
        <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
        ${isSpeaking ? '<span class="sr-only">(speaking)</span>' : ''}
    </div>`;
}

// What the user should be told about direct (peer-to-peer) connectivity, or null if all is well
function directConnectionAlert() {
    const { unsupportedReason, failedPeers } = getSharedState();

    if (unsupportedReason) {
        return { title: "Biscord can't run in this browser", text: unsupportedReason };
    }

    const failed = Object.keys(failedPeers);
    if (failed.length === 0) return null;

    return {
        title: 'Direct connection failed',
        text:
            `Couldn't connect directly to ${failed.map(nameOf).join(', ')}. Biscord only connects people straight ` +
            'to each other, with no relay server, so a firewall, VPN or Wi-Fi with client isolation can block it. ' +
            'Try a different network or turn off your VPN.'
    };
}

// How a peer's connection looks in the roster: nothing when healthy, otherwise what is going wrong
function peerStatus(id, pc) {
    if (getSharedState().failedPeers[id]) return { state: 'failed', text: 'no direct connection' };
    if (pc.connectionState === 'connected') return null;
    return { state: 'pending', text: pc.connectionState === 'disconnected' ? 'reconnecting…' : 'connecting…' };
}

// "You" plus your own funny name, so you can spot yourself in the roster and chat
export function youLabel(id) {
    return id ? `You (${nameOf(id)})` : 'You';
}

// The player's animal icon, or a placeholder letter until the server has sent their slot
function avatarFor(id) {
    const animal = animalOf(id);
    return animal ? icon(animal) : '?';
}

export function updateParticipantsList() {
    const { isConnected, isMuted, peerConnections, speakingUsers, mutedUsers, socket } = getSharedState();
    const { participantCount, participantsList, p2pAlert, p2pAlertTitle, p2pAlertText } = getDOMElements();

    const alert = directConnectionAlert();
    p2pAlert.hidden = !alert;
    p2pAlertTitle.textContent = alert?.title ?? '';
    p2pAlertText.textContent = alert?.text ?? '';

    const peerIds = Object.keys(peerConnections);
    participantCount.textContent = isConnected ? peerIds.length + 1 : 0;

    if (!isConnected) {
        participantsList.innerHTML = '<div class="people-empty">Join voice to see who\'s here</div>';
        return;
    }

    participantsList.innerHTML =
        participantRow({ label: youLabel(socket?.id), avatar: avatarFor(socket?.id), isSpeaking: speakingUsers.self, isMuted }) +
        peerIds
            .map((id) =>
                participantRow({
                    label: nameOf(id),
                    avatar: avatarFor(id),
                    isSpeaking: speakingUsers[id],
                    isMuted: mutedUsers[id],
                    hue: playerHue(id),
                    status: peerStatus(id, peerConnections[id])
                })
            )
            .join('');
}

export function toggleMute() {
    const { localStream, socket } = getSharedState();
    const track = localStream?.getAudioTracks()[0];
    if (!track) return;

    track.enabled = !track.enabled;
    setState('isMuted', !track.enabled);
    socket.emit('mute-state', { muted: !track.enabled });
    if (track.enabled) playUnmutedSound();
    else playMutedSound();
    updateUI();
    updateParticipantsList();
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
    const level = getState('microphoneSensitivity');
    sensitivitySlider.value = level;
    sensitivityValue.textContent = level.toFixed(1) + 'x';

    sensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        setMicrophoneSensitivity(value);
        sensitivityValue.textContent = value.toFixed(1) + 'x';
    });
}

// The toggle applies the next time the mic is opened (joining a room), so the saved choice is all it changes
export function initializeNoiseCancellationToggle(saveNoiseCancellation) {
    const { noiseCancellationToggle } = getDOMElements();
    noiseCancellationToggle.checked = getState('noiseCancellation');

    noiseCancellationToggle.addEventListener('change', (e) => {
        setState('noiseCancellation', e.target.checked);
        saveNoiseCancellation(e.target.checked);
    });
}

export function initializeSettings() {
    const { settingsBtn, settingsModal, settingsCloseBtn, sensitivitySlider, connectionDetails } = getDOMElements();

    const close = () => {
        settingsModal.hidden = true;
        document.removeEventListener('keydown', onKeydown);
        settingsBtn.focus();
    };
    const onKeydown = (e) => {
        if (e.key === 'Escape') close();
    };

    settingsBtn.addEventListener('click', async () => {
        settingsModal.hidden = false;
        document.addEventListener('keydown', onKeydown);
        sensitivitySlider.focus();

        const rows = describeWebrtcDetails(await gatherWebrtcDetails());
        connectionDetails.innerHTML = rows.map(({ label, value }) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
    });
    settingsCloseBtn.addEventListener('click', close);
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) close();
    });
}
