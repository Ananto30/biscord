// Import shared state
import { getSharedState, getState, setState } from './shared-state.js';

const serverLatencyDisplay = document.getElementById('server-latency');
const webrtcLatencyDisplay = document.getElementById('webrtc-latency');

// Start latency monitoring
export function startLatencyMonitoring() {
    const { socket } = getSharedState();
    
    // Monitor server latency via ping/pong
    const latencyCheckInterval = setInterval(() => {
        const startTime = Date.now();
        socket.emit('ping');

        socket.once('pong', () => {
            setState('serverLatency', Date.now() - startTime);
            updateLatencyDisplay();
        });
    }, 2000); // Check every 2 seconds

    setState('latencyCheckInterval', latencyCheckInterval);
    
    // Monitor WebRTC latency
    monitorWebRTCLatency();
}

// Stop latency monitoring
export function stopLatencyMonitoring() {
    const latencyCheckInterval = getState('latencyCheckInterval');
    if (latencyCheckInterval) {
        clearInterval(latencyCheckInterval);
        setState('latencyCheckInterval', null);
    }
    setState('serverLatency', 0);
    updateLatencyDisplay();
}

// Monitor WebRTC peer connection statistics
async function monitorWebRTCLatency() {
    const { isConnected, peerConnections } = getSharedState();
    
    if (!isConnected) return;

    const peerIds = Object.keys(peerConnections);

    if (peerIds.length === 0) {
        if (webrtcLatencyDisplay) {
            webrtcLatencyDisplay.textContent = 'N/A';
        }
        setTimeout(monitorWebRTCLatency, 2000);
        return;
    }

    try {
        // Get stats from the first peer connection
        const firstPeerId = peerIds[0];
        const pc = peerConnections[firstPeerId];

        if (pc && pc.connectionState === 'connected') {
            const stats = await pc.getStats();
            let rtt = null;

            stats.forEach(report => {
                // Look for candidate-pair stats which contain RTT
                if (report.type === 'candidate-pair' && report.state === 'succeeded') {
                    if (report.currentRoundTripTime !== undefined) {
                        rtt = report.currentRoundTripTime * 1000; // Convert to ms
                    }
                }
            });

            if (rtt !== null && webrtcLatencyDisplay) {
                webrtcLatencyDisplay.textContent = `${Math.round(rtt)} ms`;

                // Color code based on latency
                if (rtt < 50) {
                    webrtcLatencyDisplay.style.color = '#10b981';
                } else if (rtt < 100) {
                    webrtcLatencyDisplay.style.color = '#f59e0b';
                } else {
                    webrtcLatencyDisplay.style.color = '#ef4444';
                }
            }
        }
    } catch (error) {
        console.error('Error getting WebRTC stats:', error);
    }

    // Continue monitoring
    setTimeout(monitorWebRTCLatency, 2000);
}

// Update latency display
export function updateLatencyDisplay() {
    const serverLatency = getState('serverLatency');
    const { isConnected } = getSharedState();
    
    if (serverLatencyDisplay) {
        if (serverLatency > 0) {
            serverLatencyDisplay.textContent = `${serverLatency} ms`;

            // Color code based on latency
            if (serverLatency < 50) {
                serverLatencyDisplay.style.color = '#10b981';
            } else if (serverLatency < 100) {
                serverLatencyDisplay.style.color = '#f59e0b';
            } else {
                serverLatencyDisplay.style.color = '#ef4444';
            }
        } else {
            serverLatencyDisplay.textContent = 'N/A';
            serverLatencyDisplay.style.color = '';
        }
    }

    if (webrtcLatencyDisplay && !isConnected) {
        webrtcLatencyDisplay.textContent = 'N/A';
        webrtcLatencyDisplay.style.color = '';
    }
}
