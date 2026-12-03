// User preferences persisted in localStorage
const MIC_LEVEL_KEY = 'mic_level';
const DEFAULT_MIC_LEVEL = 1.5;
const MIC_LEVEL_RANGE = [0, 2];

export function loadMicLevel(storage) {
    try {
        const value = parseFloat((storage ?? localStorage).getItem(MIC_LEVEL_KEY));
        if (Number.isNaN(value)) return DEFAULT_MIC_LEVEL;
        return Math.max(MIC_LEVEL_RANGE[0], Math.min(MIC_LEVEL_RANGE[1], value));
    } catch {
        return DEFAULT_MIC_LEVEL;
    }
}

export function saveMicLevel(value, storage) {
    try {
        (storage ?? localStorage).setItem(MIC_LEVEL_KEY, String(value));
    } catch {
        // Storage unavailable (e.g. private mode): the level still applies for this session
    }
}
