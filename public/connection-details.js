// Connection details for the settings modal: gathers WebRTC state when the modal opens, then turns it into rows
import { getSharedState } from './shared-state.js';
import { playerName } from './player-names.js';
import { configuration } from './webrtc.js';

// Rows for the settings modal's connection details: a plain-data summary, no DOM access
export function describeWebrtcDetails({ userId, stunServers, micSampleRate, peers }) {
    const rows = [
        { label: 'Your ID', value: userId },
        { label: 'STUN', value: stunServers.join(', ') },
        { label: 'Mic sample rate', value: micSampleRate ? `${micSampleRate / 1000} kHz` : 'no mic yet' }
    ];

    for (const peer of peers) {
        rows.push({
            label: peer.name,
            value: `${peer.connectionState} · ${peer.iceCandidateType ?? 'no path yet'}`
        });
    }

    return rows;
}

// Local candidate type ('host', 'srflx', 'relay'...) of the nominated pair, or null before one is chosen
async function selectedCandidateType(pc) {
    try {
        const stats = await pc.getStats();
        const pair = [...stats.values()].find(
            (stat) => stat.type === 'candidate-pair' && stat.nominated && stat.state === 'succeeded'
        );
        return pair ? (stats.get(pair.localCandidateId)?.candidateType ?? null) : null;
    } catch {
        return null;
    }
}

export async function gatherWebrtcDetails() {
    const { userId, micStream, peerConnections } = getSharedState();

    const peers = await Promise.all(
        Object.entries(peerConnections).map(async ([id, pc]) => ({
            name: playerName(id),
            connectionState: pc.connectionState,
            iceCandidateType: await selectedCandidateType(pc)
        }))
    );

    return {
        userId,
        stunServers: configuration.iceServers.flatMap(({ urls }) => urls),
        micSampleRate: micStream?.getAudioTracks()[0]?.getSettings().sampleRate ?? null,
        peers
    };
}
