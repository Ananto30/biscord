// AI noise cancellation: RNNoise (a small neural network, the same idea as Discord's Krisp) compiled to WebAssembly
// and run in an AudioWorklet, so it works on the mic before the audio is encoded and sent. Nothing leaves the browser.
const VENDOR_URL = '/vendor/noise-suppressor';

// RNNoise only understands 48 kHz audio
export const RNNOISE_SAMPLE_RATE = 48000;

export function canUseRnnoise(sampleRate) {
    return sampleRate === RNNOISE_SAMPLE_RATE;
}

// The browser's own suppressor is switched off while RNNoise is in use: running both distorts the voice
export function micAudioConstraints({ noiseCancellation }) {
    return {
        echoCancellation: true,
        noiseSuppression: !noiseCancellation,
        autoGainControl: false, // gain is controlled by the mic slider
        sampleRate: { ideal: RNNOISE_SAMPLE_RATE },
        latency: 0.01,
        channelCount: { ideal: 1 }
    };
}

// Load the RNNoise worklet into `audioContext` and return its node, or null when it can't run here
// (wrong sample rate, no AudioWorklet, or the files failed to load)
export async function createRnnoiseNode(audioContext) {
    if (!canUseRnnoise(audioContext.sampleRate) || !audioContext.audioWorklet) return null;

    try {
        const { RnnoiseWorkletNode, loadRnnoise } = await import(`${VENDOR_URL}/index.js`);
        const [wasmBinary] = await Promise.all([
            loadRnnoise({ url: `${VENDOR_URL}/rnnoise.wasm`, simdUrl: `${VENDOR_URL}/rnnoise_simd.wasm` }),
            audioContext.audioWorklet.addModule(`${VENDOR_URL}/rnnoise/workletProcessor.js`)
        ]);
        return new RnnoiseWorkletNode(audioContext, { maxChannels: 1, wasmBinary });
    } catch (error) {
        console.warn('Noise cancellation unavailable, using the browser noise suppression instead:', error);
        return null;
    }
}
