// Short synthesized cues. Each event has its own pattern so it can be told apart by ear.

const PEER_BEEP = [{ frequency: 800, duration: 0.5 }];
const JOINED_CHIME = [
    { frequency: 523, duration: 0.15, type: 'triangle' },
    { frequency: 659, start: 0.12, duration: 0.15, type: 'triangle' },
    { frequency: 784, start: 0.24, duration: 0.25, type: 'triangle' }
];
const MUTED_SWEEP = [{ frequency: 900, endFrequency: 400, duration: 0.18 }];
const UNMUTED_SWEEP = [{ frequency: 400, endFrequency: 900, duration: 0.18 }];

// Someone else joined or left the room
export function playNotificationSound() {
    playTones(PEER_BEEP);
}

// You joined the room
export function playJoinedSound() {
    playTones(JOINED_CHIME);
}

// Your microphone was muted, or a peer muted theirs
export function playMutedSound() {
    playTones(MUTED_SWEEP);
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
    const from = now + start;
    const to = from + duration;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, from);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, to);
    gain.gain.setValueAtTime(0.3, from);
    gain.gain.exponentialRampToValueAtTime(0.01, to);

    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(from);
    oscillator.stop(to);
    return oscillator;
}
