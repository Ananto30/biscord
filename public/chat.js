import { getSharedState } from './shared-state.js';

const chatInput = document.getElementById('chat-input');
const chatMessages = document.getElementById('chat-messages');

const WELCOME_HTML = `
    <div class="welcome-message text-neutral-600">
        <p class="text-sm">Welcome to Voice Chat! Connect to start talking and send messages. Share the url to invite others.</p>
    </div>
`;

export function sendMessage() {
    const { isConnected, socket } = getSharedState();
    const message = chatInput.value.trim();
    if (!message || !isConnected) return;

    socket.emit('chat-message', { message });
    displayChatMessage(message, socket.id, new Date().toISOString(), true);
    chatInput.value = '';
}

export function displayChatMessage(message, senderId, timestamp, isOwn) {
    chatMessages.querySelector('.welcome-message')?.remove();

    const time = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const sender = document.createElement('span');
    sender.className = `font-semibold ${isOwn ? 'text-blue-500' : 'text-neutral-100'}`;
    sender.textContent = isOwn ? 'You' : `User ${senderId.substring(0, 6)}`;

    const timeEl = document.createElement('span');
    timeEl.className = 'text-neutral-500';
    timeEl.textContent = time;

    const header = document.createElement('div');
    header.className = 'flex gap-2 mb-1 text-xs';
    header.append(sender, timeEl);

    const body = document.createElement('div');
    body.textContent = message;

    const messageEl = document.createElement('div');
    messageEl.className = 'px-3 py-2 rounded-md bg-neutral-800 text-neutral-100 text-sm leading-relaxed max-w-xs w-fit';
    messageEl.append(header, body);

    chatMessages.appendChild(messageEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

export function clearChatMessages() {
    chatMessages.innerHTML = WELCOME_HTML;
}
