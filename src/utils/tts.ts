"use client";

import {
    hasWebGPU,
    playKokoroText,
    stopKokoroSpeech,
} from "@/utils/kokoro-tts";

// Native browser speech (Chrome/system voices). Used when WebGPU is unavailable.
// Kept from the original implementation and now wired as the fallback engine.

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
    const voices: any = await getVoicesAsync();
    const selected = voices?.find((v: any) => v.name === voiceName)
        ?? voices?.find((v: any) => String(v.lang || '').toLowerCase().startsWith('en'));
    const utter = new SpeechSynthesisUtterance(text);
    if (selected) utter.voice = selected;
    utter.lang = selected?.lang || "en-US";
    utter.rate = rate;
    utter.onstart = () => {
        onStart?.();
    };
    utter.onend = () => {
        onEnd?.();
    };
    utter.onerror = () => {
        onEnd?.();
    };
    if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
    }
    speechSynthesis.speak(utter);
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

    await speakWithVoice(cleanText, undefined, () => {
        if (nativeState.activeId === id) setNativeState(INITIAL_NATIVE_STATE);
    }, 'Samantha', rate);
}

// Vocabulary items are short and need clear pronunciation. Kokoro often sounds
// distorted on single words, so native browser voices are the better default here.
export async function speakVocabulary(text: string, id: string) {
    stopSmartSpeech();
    await playNativeText(text, id, 1.15);
}

export async function speakSmart(text: string, id: string) {
    stopSmartSpeech();

    if (await hasWebGPU()) {
        // Kokoro failures are recoverable: fall back to the native voice without
        // surfacing a false TTS error toast to the user.
        const kokoroStarted = await playKokoroText(text, id, undefined, { silent: true });
        if (kokoroStarted) return;
        stopKokoroSpeech();
    }

    await playNativeText(text, id);
}

export async function stopSmartSpeech() {
    stopKokoroSpeech();
    stopNativeSpeech();
}
