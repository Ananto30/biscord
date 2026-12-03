// Short synthesized cues. Each event has its own pattern so it can be told apart by ear.

const PEER_LEFT_BEEP = [{ frequency: 800, duration: 0.5 }];
const PEER_JOINED_NOTES = [
    { frequency: 880, duration: 0.12, type: 'sine' },
    { frequency: 1175, start: 0.1, duration: 0.18, type: 'sine' }
];
const JOINED_CHIME = [
    { frequency: 523, duration: 0.15, type: 'triangle' },
    { frequency: 659, start: 0.12, duration: 0.15, type: 'triangle' },
    { frequency: 784, start: 0.24, duration: 0.25, type: 'triangle' }
];
const MUTED_NOTES = [
    { frequency: 698, duration: 0.12, type: 'triangle' },
    { frequency: 440, start: 0.12, duration: 0.15, type: 'triangle' }
];
const UNMUTED_SWEEP = [{ frequency: 400, endFrequency: 900, duration: 0.18 }];

// Someone else left the room
export function playPeerLeftSound() {
    playTones(PEER_LEFT_BEEP);
}

// Someone else joined the room
export function playPeerJoinedSound() {
    playTones(PEER_JOINED_NOTES);
}

// You joined the room
export function playJoinedSound() {
    playTones(JOINED_CHIME);
}

// Your microphone was muted, or a peer muted theirs
export function playMutedSound() {
    playTones(MUTED_NOTES);
}

// Your microphone was unmuted, or a peer unmuted theirs
export function playUnmutedSound() {
    playTones(UNMUTED_SWEEP);
}

function playTones(tones) {
    try {
        const ctx = new AudioContext();
        const now = ctx.currentTime;
        const oscillators = tones.map((tone) => playTone(ctx, now, tone));
        oscillators.at(-1).onended = () => ctx.close(); // browsers cap the number of open contexts
    } catch (error) {
        console.error('Error playing notification sound:', error);
    }
}

function playTone(ctx, now, { frequency, endFrequency = frequency, start = 0, duration, type = 'sine' }) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const startAt = now + start;
    const endAt = startAt + duration;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, endAt);
    gain.gain.setValueAtTime(0.3, startAt);
    gain.gain.exponentialRampToValueAtTime(0.01, endAt);

    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(startAt);
    oscillator.stop(endAt);
    return oscillator;
}
