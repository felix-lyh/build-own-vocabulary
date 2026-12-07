"use client";

import { hasWebGPU, playKokoroText, stopKokoroSpeech } from "@/utils/kokoro-tts";

// Native browser speech (Chrome/system voices). Used when WebGPU is unavailable.
// Kept from the original implementation and now wired as the fallback engine.

export function getVoicesAsync() {
    return new Promise((resolve) => {
        let voices = speechSynthesis.getVoices();
        if (voices.length) return resolve(voices);

        speechSynthesis.onvoiceschanged = () => {
            voices = speechSynthesis.getVoices();
            resolve(voices);
        };
    });
}

export async function speakWithVoice(
    text: string,
    onStart?: () => void,
    onEnd?: () => void,
    voiceName = "Samantha"
) {
    const voices: any = await getVoicesAsync();
    const selected = voices?.find((v: any) => v.name === voiceName);
    const utter = new SpeechSynthesisUtterance(text);
    if (selected) utter.voice = selected;
    utter.lang = selected?.lang || "en-US";
    utter.rate = 1;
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

export async function playNativeText(text: string, id: string) {
    const cleanText = text.trim();
    if (!cleanText) return;

    stopNativeSpeech();
    setNativeState({ status: "playing", activeId: id });

    await speakWithVoice(cleanText, undefined, () => {
        if (nativeState.activeId === id) setNativeState(INITIAL_NATIVE_STATE);
    });
}

export async function speakSmart(text: string, id: string) {
    if (await hasWebGPU()) {
        await playKokoroText(text, id);
        return;
    }
    await playNativeText(text, id);
}

export async function stopSmartSpeech() {
    stopKokoroSpeech();
    stopNativeSpeech();
}
