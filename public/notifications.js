
// Play notification sound
export function playNotificationSound() {
    try {
        // Create a temporary audio context for the notification
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

        // Create oscillator for the beep sound
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        // Connect the oscillator to the gain node and then to the output
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        // Set frequency and duration
        oscillator.frequency.value = 800; // 800 Hz tone
        oscillator.type = 'sine';

        // Set volume envelope
        gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

        // Play the sound
        oscillator.start(audioCtx.currentTime);
        oscillator.stop(audioCtx.currentTime + 0.5);
    } catch (error) {
        console.error('Error playing notification sound:', error);
    }
}
