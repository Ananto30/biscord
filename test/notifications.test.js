import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

const { playJoinedSound, playPeerJoinedSound, playPeerLeftSound, playMutedSound, playUnmutedSound } = await import(
    '../public/notifications.js'
);

// Records each tone the browser would play, in the order they were scheduled
let tones;

class FakeAudioContext {
    currentTime = 0;
    destination = {};

    createOscillator() {
        const tone = {};
        tones.push(tone);
        return {
            frequency: {
                setValueAtTime: (value, at) => Object.assign(tone, { from: value, at }),
                exponentialRampToValueAtTime: (value) => Object.assign(tone, { to: value })
            },
            connect() {
                return this;
            },
            start() {},
            stop() {}
        };
    }

    createGain() {
        return {
            gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
            connect() {
                return this;
            }
        };
    }

    close() {}
}

// Plays a sound and returns its tones in the order they start
function capture(play) {
    tones = [];
    play();
    return tones.sort((a, b) => a.at - b.at);
}

// Compact description of what a sound sounds like, used to check the sounds differ
const signature = (played) => played.map(({ from, to, at }) => `${from}>${to}@${at}`).join(' ');

beforeEach(() => {
    globalThis.AudioContext = FakeAudioContext;
});

describe('sounds', () => {
    it('plays a rising chime when you join a room', () => {
        const played = capture(playJoinedSound);

        assert.equal(played.length, 3);
        const pitches = played.map((tone) => tone.from);
        assert.deepEqual(pitches, [...pitches].sort((a, b) => a - b));
        assert.ok(pitches[0] < pitches[2]);
    });

    it('plays two falling notes when you mute', () => {
        const played = capture(playMutedSound);

        assert.equal(played.length, 2);
        assert.ok(played[1].from < played[0].from);
    });

    it('plays a rising sweep when you unmute', () => {
        const played = capture(playUnmutedSound);

        assert.equal(played.length, 1);
        assert.ok(played[0].to > played[0].from);
    });

    it('plays two rising notes when someone else joins the room', () => {
        const played = capture(playPeerJoinedSound);

        assert.equal(played.length, 2);
        assert.ok(played[1].from > played[0].from);
    });

    it('keeps the single beep when someone else leaves the room', () => {
        const played = capture(playPeerLeftSound);

        assert.equal(played.length, 1);
        assert.equal(played[0].from, played[0].to);
    });

    it('gives each event a sound that is different from the others', () => {
        const sounds = [playJoinedSound, playPeerJoinedSound, playPeerLeftSound, playMutedSound, playUnmutedSound];
        const signatures = sounds.map((play) => signature(capture(play)));

        assert.equal(new Set(signatures).size, sounds.length);
    });
});
