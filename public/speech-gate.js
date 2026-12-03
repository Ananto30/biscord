// Turns noisy per-frame "is there voice?" readings into a steady speaking flag.
// Speech must last `attackMs` before it counts, so a noise blip never lights the indicator,
// and silence must last `holdMs` before the flag clears, so short pauses between words don't flicker it.
export function createSpeechGate({ attackMs, holdMs }) {
    let speaking = false;
    let speechSince = null;
    let silentSince = null;

    return {
        update(frameHasVoice, now) {
            if (frameHasVoice) {
                silentSince = null;
                speechSince ??= now;
                if (now - speechSince >= attackMs) speaking = true;
            } else {
                speechSince = null;
                silentSince ??= now;
                if (now - silentSince >= holdMs) speaking = false;
            }
            return speaking;
        }
    };
}
