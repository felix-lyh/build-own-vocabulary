"use client";

// Native browser speech (Chrome / system voices). All read-aloud actions use
// speechSynthesis directly; there is no model download or remote service.

export function getVoicesAsync() {
    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
        let settled = false;
        let timer = 0;
        const finish = (voices: SpeechSynthesisVoice[]) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            speechSynthesis.onvoiceschanged = null;
            resolve(voices);
        };

        const voices = speechSynthesis.getVoices();
        if (voices.length) return finish(voices);
        timer = window.setTimeout(() => finish(speechSynthesis.getVoices()), 800);
        speechSynthesis.onvoiceschanged = () => finish(speechSynthesis.getVoices());
    });
}

export async function speakWithVoice(
    text: string,
    onStart?: () => void,
    onEnd?: () => void,
    voiceName = "Samantha",
    rate = 1.35
) {
    const voices = await getVoicesAsync();
    const selected =
        voices.find((voice) => voice.name === voiceName) ??
        voices.find((voice) => String(voice.lang || "").toLowerCase().startsWith("en"));
    const utterance = new SpeechSynthesisUtterance(text);
    if (selected) utterance.voice = selected;
    utterance.lang = selected?.lang || "en-US";
    utterance.rate = rate;
    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();

    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
}

export function stopVoice() {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

export interface NativeSpeechState {
    status: "idle" | "playing";
    activeId: string | null;
}

const INITIAL_NATIVE_STATE: NativeSpeechState = { status: "idle", activeId: null };

let nativeState: NativeSpeechState = INITIAL_NATIVE_STATE;
const nativeListeners = new Set<(state: NativeSpeechState) => void>();

function setNativeState(patch: Partial<NativeSpeechState>) {
    nativeState = { ...nativeState, ...patch };
    nativeListeners.forEach((listener) => listener(nativeState));
}

export function subscribeNativeSpeechState(listener: (state: NativeSpeechState) => void) {
    nativeListeners.add(listener);
    listener(nativeState);
    return () => {
        nativeListeners.delete(listener);
    };
}

export function stopNativeSpeech() {
    stopVoice();
    setNativeState(INITIAL_NATIVE_STATE);
}

export async function playNativeText(text: string, id: string, rate = 1.35) {
    const cleanText = text.trim();
    if (!cleanText) return;

    stopNativeSpeech();
    setNativeState({ status: "playing", activeId: id });

    await speakWithVoice(
        cleanText,
        undefined,
        () => {
            if (nativeState.activeId === id) setNativeState(INITIAL_NATIVE_STATE);
        },
        "Samantha",
        rate
    );
}

// Speak through the remote TTS service, falling back to native browser speech.
async function speakWithRemoteFallback(text: string) {
    try {
        await playRemoteTts(text);
    } catch {
        await playNativeText(text, `remote-fallback-${Date.now()}`);
    }
}

// Short vocabulary items now prefer the remote TTS voice.
export async function speakVocabulary(text: string, _id: string) {
    await speakWithRemoteFallback(text);
}

// Kept as aliases so existing call sites do not need to know about the engine.
export async function speakSmart(text: string, _id: string) {
    await speakWithRemoteFallback(text);
}

export async function stopSmartSpeech() {
    stopNativeSpeech();
}

// ---- Remote TTS (media-processor via the /api/tts proxy) ----

let remoteAudio: HTMLAudioElement | null = null;

export async function playRemoteTts(text: string, voiceOverride?: string): Promise<void> {
    const cleanText = text.trim();
    if (!cleanText) return;
    stopRemoteTts();
    const { synthesizeRaw } = await import("@/request/tts");
    const { useTtsSettings, langForVoice } = await import("@/store/tts-settings");
    const { voice, speed, format } = useTtsSettings.getState();
    const resolvedVoice = voiceOverride ?? voice;
    const url = await synthesizeRaw({
        text: cleanText,
        voice: resolvedVoice,
        speed,
        lang: langForVoice(resolvedVoice),
        format,
    });
    remoteAudio = new Audio(url);
    const cleanup = () => URL.revokeObjectURL(url);
    remoteAudio.onended = cleanup;
    remoteAudio.onerror = cleanup;
    await remoteAudio.play();
}

export function stopRemoteTts() {
    if (!remoteAudio) return;
    remoteAudio.pause();
    remoteAudio.onended = null;
    remoteAudio.onerror = null;
    remoteAudio = null;
}
