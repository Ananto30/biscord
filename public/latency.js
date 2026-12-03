import { getSharedState } from './shared-state.js';

const serverLatencyEl = document.getElementById('server-latency');
const webrtcLatencyEl = document.getElementById('webrtc-latency');
const CHECK_INTERVAL_MS = 2000;

let interval = null;

function show(el, ms) {
    el.textContent = ms == null ? 'N/A' : `${Math.round(ms)} ms`;
    el.style.color = ms == null ? '' : ms < 50 ? '#10b981' : ms < 100 ? '#f59e0b' : '#ef4444';
}

// Round-trip time of the first connected peer, from WebRTC stats
async function getPeerRtt() {
    const pc = Object.values(getSharedState().peerConnections).find((p) => p.connectionState === 'connected');
    if (!pc) return null;

    const stats = await pc.getStats();
    for (const report of stats.values()) {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime !== undefined) {
            return report.currentRoundTripTime * 1000;
        }
    }
    return null;
}

async function measure() {
    const start = performance.now();
    getSharedState().socket.emit('ping', () => show(serverLatencyEl, performance.now() - start));
    show(webrtcLatencyEl, await getPeerRtt().catch(() => null));
}

export function resetLatencyDisplay() {
    show(serverLatencyEl, null);
    show(webrtcLatencyEl, null);
}

export function startLatencyMonitoring() {
    stopLatencyMonitoring();
    measure();
    interval = setInterval(measure, CHECK_INTERVAL_MS);
}

export function stopLatencyMonitoring() {
    clearInterval(interval);
    interval = null;
    resetLatencyDisplay();
}
