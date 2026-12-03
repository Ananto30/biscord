// Play a short beep when someone joins or leaves
export function playNotificationSound() {
    try {
        const ctx = new AudioContext();
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();

        oscillator.frequency.value = 800;
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

        oscillator.connect(gain).connect(ctx.destination);
        oscillator.onended = () => ctx.close(); // browsers cap the number of open contexts
        oscillator.start();
        oscillator.stop(ctx.currentTime + 0.5);
    } catch (error) {
        console.error('Error playing notification sound:', error);
    }
}
