import { nameOf } from './player-names.js';
import { getSharedState } from './shared-state.js';
import { playerHue, youLabel } from './ui.js';

const chatInput = document.getElementById('chat-input');
const chatMessages = document.getElementById('chat-messages');

const WELCOME_HTML = `
    <div class="welcome-message">
        <span class="welcome-badge" aria-hidden="true"><svg class="icon"><use href="#i-headphones"/></svg></span>
        <p>Join voice to talk and send messages. Share the link to invite others.</p>
    </div>
`;

export function sendMessage() {
    const { isConnected, serverDown, socket } = getSharedState();
    const message = chatInput.value.trim();
    if (!message || !isConnected || serverDown) return;

    socket.emit('chat-message', { message });
    displayChatMessage(message, socket.id, new Date().toISOString(), true);
    chatInput.value = '';
}

export function displayChatMessage(message, senderId, timestamp, isOwn) {
    chatMessages.querySelector('.welcome-message')?.remove();

    const time = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const sender = document.createElement('strong');
    sender.textContent = isOwn ? youLabel(senderId) : nameOf(senderId);
    meta.append(sender);
    const timeEl = document.createElement('span');
    timeEl.className = 'font-mono';
    timeEl.textContent = time;
    meta.append(timeEl);

    const body = document.createElement('div');
    body.textContent = message;

    const messageEl = document.createElement('div');
    messageEl.className = isOwn ? 'msg msg-own' : 'msg';
    if (!isOwn) messageEl.style.setProperty('--hue', playerHue(senderId));
    messageEl.append(meta, body);

    chatMessages.appendChild(messageEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

export function clearChatMessages() {
    chatMessages.innerHTML = WELCOME_HTML;
}
