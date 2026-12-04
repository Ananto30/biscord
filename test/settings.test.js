import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { loadMicLevel, saveMicLevel, loadNoiseCancellation, saveNoiseCancellation } = await import(
    '../public/settings.js'
);

// Stand-in for window.localStorage
const fakeStorage = (initial = {}) => {
    const data = { ...initial };
    return {
        getItem: (key) => (key in data ? data[key] : null),
        setItem: (key, value) => {
            data[key] = String(value);
        }
    };
};

describe('mic level settings', () => {
    it('keeps the mic level across a reload', () => {
        const storage = fakeStorage();

        saveMicLevel(0.7, storage);

        assert.equal(loadMicLevel(storage), 0.7);
    });

    it('defaults to 1.5x when nothing is stored', () => {
        assert.equal(loadMicLevel(fakeStorage()), 1.5);
    });

    it('falls back to the default when the stored value is not a number', () => {
        assert.equal(loadMicLevel(fakeStorage({ mic_level: 'loud' })), 1.5);
    });

    it('clamps stored values to the slider range', () => {
        assert.equal(loadMicLevel(fakeStorage({ mic_level: '5' })), 2);
        assert.equal(loadMicLevel(fakeStorage({ mic_level: '-1' })), 0);
    });

    it('falls back to the default when storage is unavailable', () => {
        const broken = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            }
        };

        assert.equal(loadMicLevel(broken), 1.5);
        assert.doesNotThrow(() => saveMicLevel(0.5, broken));
    });

    it('does not throw when the global localStorage is blocked', () => {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get() {
                throw new Error('denied');
            }
        });

        try {
            assert.equal(loadMicLevel(), 1.5);
            assert.doesNotThrow(() => saveMicLevel(0.5));
        } finally {
            delete globalThis.localStorage;
        }
    });
});

describe('noise cancellation setting', () => {
    it('is on by default', () => {
        assert.equal(loadNoiseCancellation(fakeStorage()), true);
    });

    it('keeps the choice across a reload', () => {
        const storage = fakeStorage();

        saveNoiseCancellation(false, storage);
        assert.equal(loadNoiseCancellation(storage), false);

        saveNoiseCancellation(true, storage);
        assert.equal(loadNoiseCancellation(storage), true);
    });

    it('falls back to on when the stored value is not recognised', () => {
        assert.equal(loadNoiseCancellation(fakeStorage({ noise_cancellation: 'maybe' })), true);
    });

    it('falls back to on when storage is unavailable', () => {
        const broken = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            }
        };

        assert.equal(loadNoiseCancellation(broken), true);
        assert.doesNotThrow(() => saveNoiseCancellation(false, broken));
    });
});
