import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createWakeLock, isMicLive, recoverFromBackground, setMediaSessionActive } from '../public/background.js';

// A MediaStreamTrack stand-in: readyState, muted, and the mute/unmute/ended events
function fakeTrack({ readyState = 'live', muted = false } = {}) {
    return Object.assign(new EventTarget(), { readyState, muted });
}

function fakeWakeLock() {
    const sentinels = [];
    return {
        sentinels,
        async request(type) {
            const sentinel = Object.assign(new EventTarget(), {
                type,
                released: false,
                async release() {
                    this.released = true;
                    this.dispatchEvent(new Event('release'));
                }
            });
            sentinels.push(sentinel);
            return sentinel;
        }
    };
}

describe('createWakeLock', () => {
    it('holds a screen wake lock until released', async () => {
        const api = fakeWakeLock();
        const lock = createWakeLock(api);

        await lock.hold();
        assert.equal(api.sentinels.length, 1);
        assert.equal(api.sentinels[0].type, 'screen');
        assert.equal(api.sentinels[0].released, false);

        await lock.release();
        assert.equal(api.sentinels[0].released, true);
    });

    it('takes the lock again after the browser dropped it, but only while wanted', async () => {
        const api = fakeWakeLock();
        const lock = createWakeLock(api);
        await lock.hold();

        // The browser releases the lock whenever the page is hidden
        await api.sentinels[0].release();
        await lock.reacquire();
        assert.equal(api.sentinels.length, 2);
        assert.equal(api.sentinels[1].released, false);

        await lock.release();
        await lock.reacquire();
        assert.equal(api.sentinels.length, 2);
    });

    it('does not stack locks when asked twice', async () => {
        const api = fakeWakeLock();
        const lock = createWakeLock(api);

        await Promise.all([lock.hold(), lock.hold(), lock.reacquire()]);
        assert.equal(api.sentinels.length, 1);
    });

    it('does nothing in browsers without the Wake Lock API', async () => {
        const lock = createWakeLock(undefined);
        await lock.hold();
        await lock.reacquire();
        await lock.release();
    });

    it('survives the browser refusing the lock', async () => {
        const lock = createWakeLock({
            request: async () => {
                throw new DOMException('low battery', 'NotAllowedError');
            }
        });
        await lock.hold();
    });
});

describe('isMicLive', () => {
    it('accepts a live, unmuted track', async () => {
        assert.equal(await isMicLive(fakeTrack(), 10), true);
    });

    it('rejects a track that has ended', async () => {
        assert.equal(await isMicLive(fakeTrack({ readyState: 'ended' }), 10), false);
    });

    it('rejects a missing track', async () => {
        assert.equal(await isMicLive(undefined, 10), false);
    });

    it('waits for a muted track to come back', async () => {
        const track = fakeTrack({ muted: true });
        const result = isMicLive(track, 1000);
        setTimeout(() => {
            track.muted = false;
            track.dispatchEvent(new Event('unmute'));
        }, 10);
        assert.equal(await result, true);
    });

    it('gives up on a track that stays muted', async () => {
        assert.equal(await isMicLive(fakeTrack({ muted: true }), 20), false);
    });

    it('gives up when a muted track ends', async () => {
        const track = fakeTrack({ muted: true });
        const result = isMicLive(track, 1000);
        setTimeout(() => {
            track.readyState = 'ended';
            track.dispatchEvent(new Event('ended'));
        }, 10);
        assert.equal(await result, false);
    });
});

describe('recoverFromBackground', () => {
    function setup({ audioState = 'running', track = fakeTrack() } = {}) {
        const calls = [];
        const audioContext = {
            state: audioState,
            async resume() {
                calls.push('resume');
                this.state = 'running';
            }
        };
        const deps = {
            audioContext,
            micTrack: track,
            micGraceMs: 10,
            reconnectSocket: () => calls.push('socket'),
            replaceMic: async () => calls.push('replaceMic'),
            recoverPeers: () => calls.push('peers')
        };
        return { calls, deps };
    }

    it('leaves a healthy session alone apart from checking the connections', async () => {
        const { calls, deps } = setup();
        await recoverFromBackground(deps);
        assert.deepEqual(calls, ['socket', 'peers']);
    });

    it('resumes an audio context the browser suspended', async () => {
        const { calls, deps } = setup({ audioState: 'suspended' });
        await recoverFromBackground(deps);
        assert.deepEqual(calls, ['socket', 'resume', 'peers']);
    });

    it('resumes an audio context that was interrupted', async () => {
        const { calls, deps } = setup({ audioState: 'interrupted' });
        await recoverFromBackground(deps);
        assert.ok(calls.includes('resume'));
    });

    it('opens the microphone again when the browser ended it', async () => {
        const { calls, deps } = setup({ track: fakeTrack({ readyState: 'ended' }) });
        await recoverFromBackground(deps);
        assert.deepEqual(calls, ['socket', 'replaceMic', 'peers']);
    });

    it('still checks the peers when the microphone cannot be reopened', async () => {
        const { calls, deps } = setup({ track: fakeTrack({ readyState: 'ended' }) });
        deps.replaceMic = async () => {
            throw new DOMException('denied', 'NotAllowedError');
        };
        await recoverFromBackground(deps);
        assert.deepEqual(calls, ['socket', 'peers']);
    });

    it('still checks the peers when the audio context cannot resume', async () => {
        const { calls, deps } = setup({ audioState: 'suspended' });
        deps.audioContext.resume = async () => {
            throw new Error('closed');
        };
        await recoverFromBackground(deps);
        assert.deepEqual(calls, ['socket', 'peers']);
    });
});

describe('setMediaSessionActive', () => {
    it('marks playback as playing with a title, and clears it again', () => {
        const session = { metadata: null, playbackState: 'none' };
        class Metadata {
            constructor(init) {
                Object.assign(this, init);
            }
        }

        setMediaSessionActive(true, { mediaSession: session, MediaMetadata: Metadata, title: 'Room' });
        assert.equal(session.playbackState, 'playing');
        assert.equal(session.metadata.title, 'Room');

        setMediaSessionActive(false, { mediaSession: session, MediaMetadata: Metadata });
        assert.equal(session.playbackState, 'none');
        assert.equal(session.metadata, null);
    });

    it('does nothing without the Media Session API', () => {
        setMediaSessionActive(true, { mediaSession: undefined });
    });
});
