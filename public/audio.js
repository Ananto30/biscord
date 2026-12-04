// Microphone processing and speaking detection
import { createRnnoiseNode } from './noise-cancellation.js';
import { getSharedState, getState, setState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';

const FFT_SIZE = 512;
const VOICE_RANGE_HZ = [300, 3000];
const VOICE_RATIO_THRESHOLD = 0.4;
const SILENCE_HOLD_MS = 500;
// Average spectrum level needed to count as speaking. Peers are higher to allow for compression artifacts.
const SELF_THRESHOLD = 8;
const PEER_THRESHOLD = 12;

// Run the mic through a light voice chain and store the result as `localStream`.
// With `noiseCancellation` the mic first goes through RNNoise. If that can't run, the browser's own noiseSuppression
// (switched off when the mic was opened) is turned back on, so the user is never left without any.
export async function setupAudioProcessing(micStream, { noiseCancellation = false } = {}) {
    // Match the mic's rate (48 kHz, Opus's native rate, when requested): Firefox refuses mismatched rates
    const sampleRate = micStream.getAudioTracks()[0].getSettings().sampleRate;
    const audioContext = new AudioContext({ sampleRate, latencyHint: 'interactive' });
    const gainNode = new GainNode(audioContext, { gain: getState('microphoneSensitivity') });
    const destination = audioContext.createMediaStreamDestination();

    const noiseNode = noiseCancellation ? await createRnnoiseNode(audioContext) : null;
    if (noiseCancellation && !noiseNode) {
        await micStream.getAudioTracks()[0].applyConstraints({ noiseSuppression: true }).catch(() => {});
    }

    // Microphone -> noise cancellation -> high-pass (rumble) -> presence boost -> air boost -> compressor -> gain
    const micSource = audioContext.createMediaStreamSource(micStream);
    const chain = [
        ...(noiseNode ? [noiseNode] : []),
        new BiquadFilterNode(audioContext, { type: 'highpass', frequency: 80, Q: 0.7 }),
        new BiquadFilterNode(audioContext, { type: 'peaking', frequency: 2500, Q: 1.5, gain: 4 }),
        new BiquadFilterNode(audioContext, { type: 'highshelf', frequency: 4000, gain: 2 }),
        new DynamicsCompressorNode(audioContext, { threshold: -24, knee: 30, ratio: 3, attack: 0.008, release: 0.4 }),
        gainNode,
        destination
    ];
    micSource.connect(chain[0]);
    chain.reduce((from, to) => from.connect(to));

    setState('micStream', micStream);
    setState('micSource', micSource);
    setState('micEntry', chain[0]);
    setState('audioContext', audioContext);
    setState('gainNode', gainNode);
    setState('noiseNode', noiseNode);
    setState('localStream', destination.stream);
}

// Swap in a freshly opened microphone stream without touching the rest of the graph, so peers keep receiving the
// same outgoing track (and its mute state). Used when the browser ended or silenced the old microphone.
export function replaceMicrophone(newStream) {
    const { audioContext, micStream, micSource, micEntry } = getSharedState();
    const source = audioContext.createMediaStreamSource(newStream);
    source.connect(micEntry);

    micSource.disconnect();
    micStream.getTracks().forEach((track) => track.stop());

    setState('micStream', newStream);
    setState('micSource', source);
}

// Release the microphone, audio graph and speaking detectors
export function stopAudioProcessing() {
    const { micStream, audioContext, noiseNode, voiceActivityDetectors } = getSharedState();

    Object.keys(voiceActivityDetectors).forEach(stopSpeakingDetector);
    noiseNode?.destroy();
    micStream?.getTracks().forEach((track) => track.stop());
    audioContext?.close();

    setState('micStream', null);
    setState('micSource', null);
    setState('micEntry', null);
    setState('localStream', null);
    setState('audioContext', null);
    setState('gainNode', null);
    setState('noiseNode', null);
    setState('isMuted', false);
}

export function setMicrophoneSensitivity(value) {
    const clamped = Math.max(0, Math.min(2, value));
    setState('microphoneSensitivity', clamped);

    const gainNode = getState('gainNode');
    if (gainNode) gainNode.gain.value = clamped;
}

// Watch a stream and flag `speakingUsers[id]` while someone is talking.
// Speech is detected by overall level plus the share of energy in the voice frequency range.
export function startSpeakingDetector(id, stream) {
    stopSpeakingDetector(id);

    const { audioContext, voiceActivityDetectors, speakingUsers } = getSharedState();
    const threshold = id === 'self' ? SELF_THRESHOLD : PEER_THRESHOLD;

    const source = audioContext.createMediaStreamSource(stream);
    const analyser = new AnalyserNode(audioContext, { fftSize: FFT_SIZE, smoothingTimeConstant: 0.8 });
    source.connect(analyser);

    const binHz = audioContext.sampleRate / FFT_SIZE;
    const firstVoiceBin = Math.floor(VOICE_RANGE_HZ[0] / binHz);
    const lastVoiceBin = Math.floor(VOICE_RANGE_HZ[1] / binHz);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const detector = { source, analyser, frame: 0, silenceTimeout: null };
    voiceActivityDetectors[id] = detector;

    const tick = () => {
        analyser.getByteFrequencyData(data);

        let total = 0;
        let voice = 0;
        data.forEach((level, bin) => {
            total += level;
            if (bin >= firstVoiceBin && bin <= lastVoiceBin) voice += level;
        });
        const isSpeaking = total / data.length > threshold && voice / Math.max(1, total) > VOICE_RATIO_THRESHOLD;

        if (isSpeaking) {
            clearTimeout(detector.silenceTimeout);
            detector.silenceTimeout = null;
            if (!speakingUsers[id]) {
                speakingUsers[id] = true;
                updateParticipantsList();
            }
        } else if (speakingUsers[id] && !detector.silenceTimeout) {
            detector.silenceTimeout = setTimeout(() => {
                detector.silenceTimeout = null;
                delete speakingUsers[id];
                updateParticipantsList();
            }, SILENCE_HOLD_MS);
        }

        detector.frame = requestAnimationFrame(tick);
    };
    tick();
}

export function stopSpeakingDetector(id) {
    const { voiceActivityDetectors, speakingUsers } = getSharedState();
    const detector = voiceActivityDetectors[id];
    if (!detector) return;

    cancelAnimationFrame(detector.frame);
    clearTimeout(detector.silenceTimeout);
    detector.source.disconnect();
    detector.analyser.disconnect();

    delete voiceActivityDetectors[id];
    delete speakingUsers[id];
}
