"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { TtsFormat } from "@/request/tts";

export type VoiceAccent = "us_f" | "us_m" | "gb_f" | "gb_m";

/**
 * Curated English voices surfaced in the TTS settings UI. The full list (54
 * voices) is fetched from the media-processor service at runtime; this list is
 * the recommended small subset plus a fallback when the service is offline.
 */
export const CURATED_VOICES: { name: string; accent: VoiceAccent }[] = [
    { name: "af_heart", accent: "us_f" },
    { name: "af_sarah", accent: "us_f" },
    { name: "af_bella", accent: "us_f" },
    { name: "af_nova", accent: "us_f" },
    { name: "am_michael", accent: "us_m" },
    { name: "am_onyx", accent: "us_m" },
    { name: "bf_emma", accent: "gb_f" },
    { name: "bf_lily", accent: "gb_f" },
    { name: "bm_daniel", accent: "gb_m" },
    { name: "bm_george", accent: "gb_m" },
];

/** Match the voice's accent family so pronunciation is consistent. */
export function langForVoice(voice: string): "en-us" | "en-gb" {
    return voice.startsWith("bf_") || voice.startsWith("bm_") ? "en-gb" : "en-us";
}

export const SPEED_OPTIONS = [0.8, 0.85, 0.9, 0.95, 1.0, 1.1] as const;

export const FORMAT_OPTIONS: TtsFormat[] = ["wav", "mp3", "opus"];

interface TtsSettingsState {
    voice: string;
    speed: number;
    format: TtsFormat;
    setVoice: (voice: string) => void;
    setSpeed: (speed: number) => void;
    setFormat: (format: TtsFormat) => void;
}

export const useTtsSettings = create<TtsSettingsState>()(
    persist(
        (set) => ({
            voice: "af_heart",
            speed: 0.9,
            format: "wav",
            setVoice: (voice) => set({ voice }),
            setSpeed: (speed) => set({ speed }),
            setFormat: (format) => set({ format }),
        }),
        {
            name: "tts-settings",
            storage: createJSONStorage(() => localStorage),
        },
    ),
);
