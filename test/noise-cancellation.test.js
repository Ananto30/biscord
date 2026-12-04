import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { canUseRnnoise, micAudioConstraints } = await import('../public/noise-cancellation.js');

describe('canUseRnnoise', () => {
    it('works at the 48 kHz rate RNNoise is built for', () => {
        assert.equal(canUseRnnoise(48000), true);
    });

    it('refuses any other sample rate', () => {
        assert.equal(canUseRnnoise(44100), false);
        assert.equal(canUseRnnoise(16000), false);
        assert.equal(canUseRnnoise(undefined), false);
    });
});

describe('micAudioConstraints', () => {
    it('turns the browser noise suppression off when RNNoise takes over', () => {
        assert.equal(micAudioConstraints({ noiseCancellation: true }).noiseSuppression, false);
    });

    it('keeps the browser noise suppression when noise cancellation is off', () => {
        assert.equal(micAudioConstraints({ noiseCancellation: false }).noiseSuppression, true);
    });

    it('always keeps echo cancellation on and leaves gain to the mic slider', () => {
        for (const noiseCancellation of [true, false]) {
            const constraints = micAudioConstraints({ noiseCancellation });
            assert.equal(constraints.echoCancellation, true);
            assert.equal(constraints.autoGainControl, false);
        }
    });
});
