import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createSpeechGate } from '../public/speech-gate.js';

const ATTACK_MS = 150;
const HOLD_MS = 500;

// Feed one frame every 16ms, from `from` to `to` (exclusive), and return the gate's last answer
function run(gate, frameIsSpeech, from, to) {
    let answer = false;
    for (let t = from; t < to; t += 16) answer = gate.update(frameIsSpeech, t);
    return answer;
}

describe('speech gate', () => {
    it('ignores a short noise blip', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });

        assert.equal(run(gate, true, 0, 100), false);
        assert.equal(run(gate, false, 100, 2000), false);
    });

    it('turns on once speech has lasted the attack time', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });

        assert.equal(run(gate, true, 0, 100), false);
        assert.equal(run(gate, true, 100, 200), true);
    });

    it('stays on through a pause shorter than the hold time', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });
        run(gate, true, 0, 300);

        assert.equal(run(gate, false, 300, 300 + HOLD_MS - 100), true);
    });

    it('turns off after silence lasts the hold time', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });
        run(gate, true, 0, 300);

        assert.equal(run(gate, false, 300, 300 + HOLD_MS + 32), false);
    });

    it('restarts the hold when speech resumes during a pause', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });
        run(gate, true, 0, 300);
        run(gate, false, 300, 700);
        run(gate, true, 700, 720);

        assert.equal(run(gate, false, 720, 720 + HOLD_MS - 100), true);
    });

    it('needs a fresh attack after going quiet', () => {
        const gate = createSpeechGate({ attackMs: ATTACK_MS, holdMs: HOLD_MS });
        run(gate, true, 0, 300);
        run(gate, false, 300, 300 + HOLD_MS + 32);

        assert.equal(run(gate, true, 1000, 1100), false);
    });
});
