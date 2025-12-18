// Import shared state
import { getSharedState } from './shared-state.js';

const chatInput = document.getElementById('chat-input');
const chatMessages = document.getElementById('chat-messages');

// Send message
export function sendMessage() {
    const { isConnected, socket, roomId } = getSharedState();
    const message = chatInput.value.trim();

    if (message && isConnected) {
        const timestamp = new Date().toISOString();

        // Emit message to server
        socket.emit('chat-message', { message, roomId, timestamp });

        // Display own message
        displayChatMessage(message, socket.id, timestamp, true);

        // Clear input
        chatInput.value = '';
    }
}

// Display chat message
export function displayChatMessage(message, senderId, timestamp, isOwn) {
    // Remove welcome message if it exists
    const welcomeMsg = chatMessages.querySelector('.welcome-message');
    if (welcomeMsg) {
        welcomeMsg.remove();
    }

    const messageDiv = document.createElement('div');
    messageDiv.className = `px-3 py-2 rounded-md bg-neutral-800 text-neutral-100 text-sm leading-relaxed max-w-xs w-fit`;

    const time = new Date(timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
    });

    const senderName = isOwn ? 'You' : `User ${senderId.substring(0, 6)}`;
    const senderColor = isOwn ? 'text-blue-500' : 'text-neutral-100';

    messageDiv.innerHTML = `
        <div>
            <div class="flex gap-2 mb-1 text-xs">
                <span class="font-semibold ${senderColor}">${senderName}</span>
                <span class="text-neutral-500">${time}</span>
            </div>
            <div class="text-neutral-100">${escapeHtml(message)}</div>
        </div>
    `;

    chatMessages.appendChild(messageDiv);

    // Scroll to bottom
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Clear chat messages on leave
export function clearChatMessages() {
    chatMessages.innerHTML = `
         <div class="text-neutral-600">
            <p class="text-sm">Welcome to Voice Chat! Connect to start talking and send messages. Share the url to invite others.</p>
        </div>
    `;
}
