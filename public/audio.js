// Audio processing and voice activity detection
import { getSharedState, getState, setState } from './shared-state.js';
import { updateParticipantsList } from './ui.js';

// Advanced noise gate for speech enhancement
class NoiseGate {
    constructor(threshold = -40, holdTime = 100, releaseTime = 500) {
        this.threshold = threshold;
        this.holdTime = holdTime;
        this.releaseTime = releaseTime;
        this.lastSpeechTime = 0;
    }

    process(inputData) {
        const now = Date.now();
        let rms = 0;

        // Calculate RMS (Root Mean Square) - energy level
        for (let i = 0; i < inputData.length; i++) {
            rms += inputData[i] * inputData[i];
        }
        rms = Math.sqrt(rms / inputData.length);

        // Convert to dB
        const dB = 20 * Math.log10(Math.max(rms, 0.0001));

        // Update gate state based on threshold
        if (dB > this.threshold) {
            this.lastSpeechTime = now;
            return true; // Gate open - let audio through
        }

        // Check if we're still in hold time
        if (now - this.lastSpeechTime < this.holdTime) {
            return true;
        }

        return false; // Gate closed - suppress audio
    }
}

// Set up Web Audio API for gain control and audio enhancement
export async function setupAudioProcessing() {
    const { localStream, microphoneSensitivity } = getSharedState();

    try {
        // Create audio context
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        setState('audioContext', audioContext);

        // Create source from microphone stream
        const source = audioContext.createMediaStreamSource(localStream);

        // === Stage 1: Low-frequency rumble removal ===
        const highPassFilter = audioContext.createBiquadFilter();
        highPassFilter.type = 'highpass';
        highPassFilter.frequency.value = 80;
        highPassFilter.Q.value = 0.7;
        setState('highPassFilter', highPassFilter);

        // === Stage 2: Notch filters for specific noise frequencies ===
        // Primary notch for 60Hz (AC hum)
        const notchFilter60 = audioContext.createBiquadFilter();
        notchFilter60.type = 'notch';
        notchFilter60.frequency.value = 60;
        notchFilter60.Q.value = 15;
        setState('notchFilter60', notchFilter60);

        // Secondary notch for 120Hz (harmonic)
        const notchFilter120 = audioContext.createBiquadFilter();
        notchFilter120.type = 'notch';
        notchFilter120.frequency.value = 120;
        notchFilter120.Q.value = 15;
        setState('notchFilter120', notchFilter120);

        // === Stage 3: Mid-frequency boost for voice clarity ===
        const peakFilter = audioContext.createBiquadFilter();
        peakFilter.type = 'peaking';
        peakFilter.frequency.value = 2500;  // Mid-range voice frequencies
        peakFilter.Q.value = 1.5;
        peakFilter.gain.value = 4;  // Boost presence
        setState('peakFilter', peakFilter);

        // === Stage 4: High-frequency presence boost ===
        const highShelf = audioContext.createBiquadFilter();
        highShelf.type = 'highshelf';
        highShelf.frequency.value = 4000;
        highShelf.gain.value = 2;  // Subtle boost for clarity
        setState('highShelf', highShelf);

        // === Stage 5: Dynamic Range Compression ===
        const compressor = audioContext.createDynamicsCompressor();
        compressor.threshold.value = -24;
        compressor.knee.value = 30;
        compressor.ratio.value = 3;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.4;
        setState('compressor', compressor);

        // === Stage 6: Secondary gentle compressor (looks-ahead compression) ===
        const compressor2 = audioContext.createDynamicsCompressor();
        compressor2.threshold.value = -18;
        compressor2.knee.value = 20;
        compressor2.ratio.value = 2;
        compressor2.attack.value = 0.01;
        compressor2.release.value = 0.3;
        setState('compressor2', compressor2);

        // === Stage 7: Gain control ===
        const gainNode = audioContext.createGain();
        gainNode.gain.value = microphoneSensitivity;
        setState('gainNode', gainNode);

        // === Processing chain ===
        // Microphone -> High-Pass -> Notch 60Hz -> Notch 120Hz -> Peak (clarity) -> 
        // High-Shelf -> Compressor 1 -> Compressor 2 -> Gain -> Output
        source.connect(highPassFilter);
        highPassFilter.connect(notchFilter60);
        notchFilter60.connect(notchFilter120);
        notchFilter120.connect(peakFilter);
        peakFilter.connect(highShelf);
        highShelf.connect(compressor);
        compressor.connect(compressor2);
        compressor2.connect(gainNode);

        // Create processed stream
        const processedStream = audioContext.createMediaStreamDestination();
        gainNode.connect(processedStream);

        // Store noise gate instance
        const noiseGate = new NoiseGate(-40, 100, 300);
        setState('noiseGate', noiseGate);

        // Replace original stream
        setState('localStream', processedStream.stream);
    } catch (error) {
        console.error('Error setting up audio processing:', error);
    }
}

// Set microphone sensitivity
export function setMicrophoneSensitivity(value) {
    const gainNode = getState('gainNode');
    const audioContext = getState('audioContext');

    const clampedValue = Math.max(0, Math.min(2, value)); // Clamp between 0 and 2
    setState('microphoneSensitivity', clampedValue);

    if (gainNode && audioContext) {
        gainNode.gain.value = clampedValue;
        console.log('Microphone sensitivity set to:', clampedValue);
    }
}

// Adjust voice frequency boost for different voice types
export function setVoiceFrequencyBoost(boost) {
    const peakFilter = getState('peakFilter');
    const highShelf = getState('highShelf');

    if (peakFilter && highShelf) {
        // Clamp boost between -2 and 6 dB
        const clampedBoost = Math.max(-2, Math.min(6, boost));
        peakFilter.gain.value = clampedBoost;
        highShelf.gain.value = clampedBoost * 0.5;
        console.log('Voice frequency boost set to:', clampedBoost, 'dB');
    }
}

// Set up voice activity detection for local stream
export function setupLocalVoiceActivityDetection() {
    const { localStream } = getSharedState();

    try {
        // Create a dedicated audio context for local monitoring
        const vadContext = new (window.AudioContext || window.webkitAudioContext)();

        // Create analyser node with higher resolution for better spectral analysis
        const analyser = vadContext.createAnalyser();
        analyser.fftSize = 512;  // Increased from 256 for better frequency resolution
        analyser.smoothingTimeConstant = 0.8;  // Smooth out sudden spikes

        // Create source from the local stream
        const source = vadContext.createMediaStreamSource(localStream);
        source.connect(analyser);

        // Store the voice activity detector with Discord-like settings
        setState('localVoiceActivityDetector', {
            analyser: analyser,
            dataArray: new Uint8Array(analyser.frequencyBinCount),
            frequencyData: new Uint8Array(analyser.frequencyBinCount),
            threshold: 8,  // Very sensitive - filters handle noise
            voiceFrequencyThreshold: 20,  // Minimum energy in voice frequencies (300-3000Hz)
            silenceTimeout: null,
            context: vadContext,
            // Voice detection uses multiple criteria like Discord
            useSpectralAnalysis: true
        });

        // Start monitoring voice activity
        monitorLocalVoiceActivity();
    } catch (error) {
        console.error('Error setting up local voice activity detection:', error);
    }
}

// Monitor voice activity for local user with advanced spectral analysis
function monitorLocalVoiceActivity() {
    const vad = getState('localVoiceActivityDetector');
    if (!vad) return;

    let logCounter = 0;

    const checkActivity = () => {
        try {
            vad.analyser.getByteFrequencyData(vad.dataArray);

            let isSpeaking = false;

            if (vad.useSpectralAnalysis) {
                // Advanced spectral analysis - check voice frequency ranges
                // Voice frequencies: 300Hz-3000Hz (typical speech range)
                // For 512 FFT at 48kHz: each bin = 48000/512 = 93.75Hz

                const voiceStart = Math.floor(300 / 93.75);  // Bin ~3
                const voiceEnd = Math.floor(3000 / 93.75);   // Bin ~32

                let voiceEnergy = 0;
                let totalEnergy = 0;

                // Calculate energy in different frequency ranges
                for (let i = 0; i < vad.dataArray.length; i++) {
                    totalEnergy += vad.dataArray[i];
                    if (i >= voiceStart && i <= voiceEnd) {
                        voiceEnergy += vad.dataArray[i];
                    }
                }

                const average = totalEnergy / vad.dataArray.length;
                const voiceRatio = voiceEnergy / Math.max(1, totalEnergy);

                // Discord-like criteria: check both overall level and voice frequency presence
                isSpeaking = average > vad.threshold && voiceRatio > 0.4;

                logCounter++;
                if (logCounter % 30 === 0) {
                    console.log(`Local VAD: avg=${average.toFixed(1)}, voice-ratio=${voiceRatio.toFixed(2)}, speaking=${isSpeaking}`);
                }
            } else {
                // Fallback to simple average
                let sum = 0;
                for (let i = 0; i < vad.dataArray.length; i++) {
                    sum += vad.dataArray[i];
                }
                const average = sum / vad.dataArray.length;
                isSpeaking = average > vad.threshold;
            }

            const { speakingUsers } = getSharedState();

            if (isSpeaking) {
                if (!speakingUsers['self']) {
                    console.log('You started speaking');
                    speakingUsers['self'] = true;
                    updateParticipantsList();
                }
                if (vad.silenceTimeout) {
                    clearTimeout(vad.silenceTimeout);
                    vad.silenceTimeout = null;
                }
            } else {
                if (speakingUsers['self'] && !vad.silenceTimeout) {
                    vad.silenceTimeout = setTimeout(() => {
                        if (speakingUsers['self']) {
                            console.log('You stopped speaking');
                            delete speakingUsers['self'];
                            updateParticipantsList();
                        }
                        vad.silenceTimeout = null;
                    }, 500);
                }
            }

            requestAnimationFrame(checkActivity);
        } catch (error) {
            console.error('Error monitoring local voice activity:', error);
        }
    };

    checkActivity();
}

// Set up voice activity detection for a peer with advanced spectral analysis
export function setupVoiceActivityDetection(userId, stream) {
    const { audioContext, voiceActivityDetectors } = getSharedState();

    try {
        let vadContext = audioContext;
        if (!vadContext) {
            vadContext = new (window.AudioContext || window.webkitAudioContext)();
        }

        // Higher resolution analyser for better peer detection
        const analyser = vadContext.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.8;

        const source = vadContext.createMediaStreamSource(stream);
        source.connect(analyser);

        // Discord-like peer VAD settings
        voiceActivityDetectors[userId] = {
            analyser: analyser,
            dataArray: new Uint8Array(analyser.frequencyBinCount),
            threshold: 12,  // Slightly higher for peer (network latency, compression effects)
            voiceFrequencyThreshold: 25,
            silenceTimeout: null,
            useSpectralAnalysis: true
        };

        monitorVoiceActivity(userId);
    } catch (error) {
        console.error('Error setting up voice activity detection:', error);
    }
}

// Monitor voice activity for a peer with spectral analysis
function monitorVoiceActivity(userId) {
    const { voiceActivityDetectors, speakingUsers } = getSharedState();
    const vad = voiceActivityDetectors[userId];
    if (!vad) return;

    const checkActivity = () => {
        vad.analyser.getByteFrequencyData(vad.dataArray);

        let isSpeaking = false;

        if (vad.useSpectralAnalysis) {
            // Spectral analysis for peers (same voice frequency detection)
            const voiceStart = Math.floor(300 / 93.75);
            const voiceEnd = Math.floor(3000 / 93.75);

            let voiceEnergy = 0;
            let totalEnergy = 0;

            for (let i = 0; i < vad.dataArray.length; i++) {
                totalEnergy += vad.dataArray[i];
                if (i >= voiceStart && i <= voiceEnd) {
                    voiceEnergy += vad.dataArray[i];
                }
            }

            const average = totalEnergy / vad.dataArray.length;
            const voiceRatio = voiceEnergy / Math.max(1, totalEnergy);

            isSpeaking = average > vad.threshold && voiceRatio > 0.4;
        } else {
            let sum = 0;
            for (let i = 0; i < vad.dataArray.length; i++) {
                sum += vad.dataArray[i];
            }
            const average = sum / vad.dataArray.length;
            isSpeaking = average > vad.threshold;
        }

        if (isSpeaking) {
            if (!speakingUsers[userId]) {
                speakingUsers[userId] = true;
                updateParticipantsList();
            }
            if (vad.silenceTimeout) {
                clearTimeout(vad.silenceTimeout);
                vad.silenceTimeout = null;
            }
        } else {
            if (speakingUsers[userId] && !vad.silenceTimeout) {
                vad.silenceTimeout = setTimeout(() => {
                    if (speakingUsers[userId]) {
                        delete speakingUsers[userId];
                        updateParticipantsList();
                    }
                    vad.silenceTimeout = null;
                }, 500);
            }
        }

        requestAnimationFrame(checkActivity);
    };

    checkActivity();
}
