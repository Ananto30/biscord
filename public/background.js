// Keeping voice chat alive when the page goes to the background, e.g. the screen of an Android phone turns off.
// Browsers (Firefox for Android in particular) then suspend the Web Audio context, may mute or end the microphone,
// and let network connections go stale. Kept free of DOM code so it can be tested without a browser.

const MIC_GRACE_MS = 3000;

// Holds a screen wake lock while wanted, so the screen doesn't switch itself off in the first place.
// Browsers drop the lock every time the page is hidden, so call reacquire() when it is visible again.
export function createWakeLock(api = globalThis.navigator?.wakeLock) {
    let wanted = false;
    let sentinel = null;
    let pending = null;

    async function acquire() {
        if (!api || !wanted || (sentinel && !sentinel.released)) return;

        pending ??= api
            .request('screen')
            .then(async (lock) => {
                // Released while the request was still in flight
                if (!wanted) return lock.release().catch(() => {});
                sentinel = lock;
                lock.addEventListener('release', () => {
                    if (sentinel === lock) sentinel = null;
                });
            })
            // Refused, e.g. low battery or no permission: staying awake is only a nicety
            .catch(() => {})
            .finally(() => {
                pending = null;
            });
        await pending;
    }

    return {
        async hold() {
            wanted = true;
            await acquire();
        },
        reacquire: acquire,
        async release() {
            wanted = false;
            const lock = sentinel;
            sentinel = null;
            await lock?.release().catch(() => {});
        }
    };
}

// Is the microphone track delivering audio? A muted track (the browser paused capture) gets a moment to come back.
export function isMicLive(track, graceMs = MIC_GRACE_MS) {
    if (!track || track.readyState === 'ended') return Promise.resolve(false);
    if (!track.muted) return Promise.resolve(true);

    return new Promise((resolve) => {
        const finish = (live) => {
            clearTimeout(timer);
            track.removeEventListener('unmute', onUnmute);
            track.removeEventListener('ended', onEnded);
            resolve(live);
        };
        const onUnmute = () => finish(true);
        const onEnded = () => finish(false);
        const timer = setTimeout(() => finish(false), graceMs);
        track.addEventListener('unmute', onUnmute);
        track.addEventListener('ended', onEnded);
    });
}

// Run when the page is visible again: bring back whatever the browser switched off in the meantime.
export async function recoverFromBackground({
    audioContext,
    micTrack,
    micGraceMs,
    reconnectSocket,
    replaceMic,
    recoverPeers
}) {
    reconnectSocket();

    if (audioContext && audioContext.state !== 'running' && audioContext.state !== 'closed') {
        await audioContext.resume().catch((error) => console.warn('Could not resume audio:', error));
    }

    if (!(await isMicLive(micTrack, micGraceMs))) {
        try {
            await replaceMic();
        } catch (error) {
            console.warn('Could not reopen the microphone:', error);
        }
    }

    recoverPeers();
}

// Tell the OS media session that audio is playing, which helps keep the tab's audio running with the screen off
export function setMediaSessionActive(
    active,
    { mediaSession = globalThis.navigator?.mediaSession, MediaMetadata = globalThis.MediaMetadata, title = 'Biscord' } = {}
) {
    if (!mediaSession) return;

    try {
        mediaSession.metadata = active && MediaMetadata ? new MediaMetadata({ title, artist: 'Biscord voice chat' }) : null;
        mediaSession.playbackState = active ? 'playing' : 'none';
    } catch (error) {
        console.warn('Could not update the media session:', error);
    }
}
