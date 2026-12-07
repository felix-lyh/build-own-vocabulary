"use client";

import type { KokoroTTS as KokoroTTSInstance } from "kokoro-js";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
const HF_ORIGIN = "https://huggingface.co";
const MODEL_PROXY = "/api/tts-model";
const SETTINGS_KEY = "tts.kokoro.settings";
const MAX_CHUNK_CHARS = 280;
const MAX_CACHE_ENTRIES = 60;

const VOICE_IDS = [
    "af_heart",
    "af_alloy",
    "af_aoede",
    "af_bella",
    "af_jessica",
    "af_kore",
    "af_nicole",
    "af_nova",
    "af_river",
    "af_sarah",
    "af_sky",
    "am_adam",
    "am_echo",
    "am_eric",
    "am_fenrir",
    "am_liam",
    "am_michael",
    "am_onyx",
    "am_puck",
    "am_santa",
    "bf_emma",
    "bf_isabella",
    "bm_george",
    "bm_lewis",
    "bf_alice",
    "bf_lily",
    "bm_daniel",
    "bm_fable",
] as const;

export type KokoroVoiceId = (typeof VOICE_IDS)[number];

export interface KokoroSettings {
    voice: KokoroVoiceId;
    speed: number;
}

export type KokoroSpeechStatus =
    | "idle"
    | "loading"
    | "generating"
    | "ready"
    | "playing"
    | "paused"
    | "error";

export interface KokoroSpeechState {
    status: KokoroSpeechStatus;
    progress: number;
    activeId: string | null;
    message: string;
    needsGesture: boolean;
}

interface GeneratedAudio {
    audio: Float32Array;
    samplingRate: number;
}

export const DEFAULT_KOKORO_SETTINGS: KokoroSettings = { voice: "af_heart", speed: 1 };
const DEFAULT_SETTINGS = DEFAULT_KOKORO_SETTINGS;
const INITIAL_STATE: KokoroSpeechState = {
    status: "idle",
    progress: 0,
    activeId: null,
    message: "",
    needsGesture: false,
};

export const KOKORO_VOICES: ReadonlyArray<{
    id: KokoroVoiceId;
    name: string;
    gender: "female" | "male";
}> = VOICE_IDS.map((id) => ({
    id,
    name: id
        .split("_")
        .slice(1)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" "),
    gender: id.startsWith("af_") || id.startsWith("bf_") ? "female" : "male",
}));

export const KOKORO_SPEEDS = [0.8, 1, 1.2, 1.5] as const;

export function getKokoroRuntime(): "webgpu" | "wasm" {
    return activeRuntime;
}

let cachedSettings: KokoroSettings | null = null;
const settingsListeners = new Set<(settings: KokoroSettings) => void>();

let speechState: KokoroSpeechState = INITIAL_STATE;
const stateListeners = new Set<(state: KokoroSpeechState) => void>();

let originalFetch: typeof window.fetch | null = null;
let fetchPatched = false;

let ttsPromise: Promise<KokoroTTSInstance> | null = null;
let modelLoaded = false;
let activeRuntime: "webgpu" | "wasm" = "wasm";
type LoadProgressListener = (percent: number, file?: string) => void;
const loadProgressListeners = new Set<LoadProgressListener>();

const audioCache = new Map<string, GeneratedAudio>();
let audioElement: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
let playbackToken = 0;

function isVoiceId(value: unknown): value is KokoroVoiceId {
    return typeof value === "string" && (VOICE_IDS as readonly string[]).includes(value);
}

function getStoredSettings(): KokoroSettings {
    if (cachedSettings) return cachedSettings;

    let next = { ...DEFAULT_SETTINGS };
    if (typeof window !== "undefined") {
        try {
            const raw = window.localStorage.getItem(SETTINGS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<KokoroSettings>;
                next = {
                    voice: isVoiceId(parsed.voice) ? parsed.voice : DEFAULT_SETTINGS.voice,
                    speed:
                        typeof parsed.speed === "number" &&
                        Number.isFinite(parsed.speed) &&
                        parsed.speed >= 0.5 &&
                        parsed.speed <= 2
                            ? parsed.speed
                            : DEFAULT_SETTINGS.speed,
                };
            }
        } catch {
            // Ignore malformed local settings and use the defaults.
        }
    }

    cachedSettings = next;
    return next;
}

export function getKokoroSettings(): KokoroSettings {
    return getStoredSettings();
}

export function updateKokoroSettings(patch: Partial<KokoroSettings>) {
    const current = getStoredSettings();
    const next: KokoroSettings = {
        voice: patch.voice && isVoiceId(patch.voice) ? patch.voice : current.voice,
        speed:
            typeof patch.speed === "number" &&
            Number.isFinite(patch.speed) &&
            patch.speed >= 0.5 &&
            patch.speed <= 2
                ? patch.speed
                : current.speed,
    };

    cachedSettings = next;
    if (typeof window !== "undefined") {
        try {
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        } catch {
            // Storage can be disabled; the in-memory value still applies.
        }
    }
    settingsListeners.forEach((listener) => listener(next));
}

export function subscribeKokoroSettings(listener: (settings: KokoroSettings) => void) {
    settingsListeners.add(listener);
    listener(getStoredSettings());
    return () => {
        settingsListeners.delete(listener);
    };
}

function setSpeechState(patch: Partial<KokoroSpeechState>) {
    speechState = { ...speechState, ...patch };
    stateListeners.forEach((listener) => listener(speechState));
}

export function subscribeSpeechState(listener: (state: KokoroSpeechState) => void) {
    stateListeners.add(listener);
    listener(speechState);
    return () => {
        stateListeners.delete(listener);
    };
}

function patchModelFetch() {
    if (fetchPatched || typeof window === "undefined") return;

    originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
            typeof input === "string"
                ? input
                : input instanceof URL
                  ? input.toString()
                  : typeof Request !== "undefined" && input instanceof Request
                    ? input.url
                    : "";

        if (url.startsWith(`${HF_ORIGIN}/${MODEL_ID}/`)) {
            const parsed = new URL(url);
            return originalFetch!(`${MODEL_PROXY}${parsed.pathname}${parsed.search}`, init);
        }

        return originalFetch!(input, init);
    };
    fetchPatched = true;
}

function emitLoadProgress(percent: number, file?: string) {
    loadProgressListeners.forEach((listener) => listener(percent, file));
}

let webGPUCheck: Promise<boolean> | null = null;

export function hasWebGPU(): Promise<boolean> {
    if (!webGPUCheck) {
        webGPUCheck = (async () => {
            if (typeof navigator === "undefined") return false;
            const gpu = (navigator as Navigator & {
                gpu?: { requestAdapter?: () => Promise<unknown> };
            }).gpu;
            if (!gpu || typeof gpu.requestAdapter !== "function") return false;

            try {
                return Boolean(await gpu.requestAdapter());
            } catch {
                return false;
            }
        })();
    }
    return webGPUCheck;
}

function loadKokoro(listener?: LoadProgressListener): Promise<KokoroTTSInstance> {
    if (listener) loadProgressListeners.add(listener);

    if (!ttsPromise) {
        patchModelFetch();
        ttsPromise = (async () => {
            const { KokoroTTS } = await import("kokoro-js");
            const progress_callback = (progress: {
                status?: string;
                progress?: number;
                file?: string;
            }) => {
                if (progress.status === "progress" && typeof progress.progress === "number") {
                    emitLoadProgress(Math.round(progress.progress), progress.file);
                }
            };

            if (!(await hasWebGPU())) {
                throw new Error("WebGPU is unavailable");
            }

            const tts = (await KokoroTTS.from_pretrained(MODEL_ID, {
                device: "webgpu",
                dtype: "fp32",
                progress_callback,
            })) as KokoroTTSInstance;
            activeRuntime = "webgpu";
            modelLoaded = true;
            return tts;
        })().catch((error) => {
            ttsPromise = null;
            throw error;
        });
    }

    const promise = ttsPromise;
    if (!listener) return promise;
    return promise.finally(() => {
        loadProgressListeners.delete(listener);
    });
}

export async function preloadKokoroModel() {
    if (typeof window === "undefined" || ttsPromise) return;
    if (!(await hasWebGPU())) return;
    void loadKokoro().catch(() => {
        // A failed preload is retried when the user actually requests speech.
    });
}

function chunkText(text: string): string[] {
    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized) return [];

    const sentences =
        normalized.match(/[^.!?。！？]+(?:[.!?。！？]+|$)/g) ?? [normalized];
    const chunks: string[] = [];
    let current = "";

    const pushCurrent = () => {
        const value = current.trim();
        if (value) chunks.push(value);
        current = "";
    };

    for (const sentence of sentences) {
        let part = sentence.trim();
        if (!part) continue;

        while (part.length > MAX_CHUNK_CHARS) {
            const slice = part.slice(0, MAX_CHUNK_CHARS);
            const boundary = Math.max(
                slice.lastIndexOf(" "),
                slice.lastIndexOf(","),
                slice.lastIndexOf("，"),
                slice.lastIndexOf(";"),
                slice.lastIndexOf("；")
            );
            const cut = boundary > MAX_CHUNK_CHARS * 0.5 ? boundary + 1 : MAX_CHUNK_CHARS;
            const piece = part.slice(0, cut).trim();

            if (piece) {
                if ((current + " " + piece).trim().length > MAX_CHUNK_CHARS) pushCurrent();
                current = current ? `${current} ${piece}` : piece;
            }
            part = part.slice(cut).trim();
        }

        if (part) {
            if ((current + " " + part).trim().length > MAX_CHUNK_CHARS) pushCurrent();
            current = current ? `${current} ${part}` : part;
        }
        if (current.length >= MAX_CHUNK_CHARS - 40) pushCurrent();
    }

    pushCurrent();
    return chunks;
}

async function generateChunk(
    tts: KokoroTTSInstance,
    chunk: string,
    settings: KokoroSettings
): Promise<GeneratedAudio> {
    const key = `${settings.voice}|${settings.speed}|${chunk}`;
    const cached = audioCache.get(key);
    if (cached) return cached;

    const result = await tts.generate(chunk, {
        voice: settings.voice,
        speed: settings.speed,
    });
    const generated: GeneratedAudio = {
        audio: result.audio as Float32Array,
        samplingRate: result.sampling_rate,
    };

    audioCache.set(key, generated);
    if (audioCache.size > MAX_CACHE_ENTRIES) {
        const oldest = audioCache.keys().next().value;
        if (oldest !== undefined) audioCache.delete(oldest);
    }
    return generated;
}

function mergeAudio(parts: GeneratedAudio[]): GeneratedAudio {
    const totalLength = parts.reduce((sum, part) => sum + part.audio.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    parts.forEach((part) => {
        merged.set(part.audio, offset);
        offset += part.audio.length;
    });
    return { audio: merged, samplingRate: parts[0].samplingRate };
}

function encodeWav(audio: Float32Array, samplingRate: number): Blob {
    const buffer = new ArrayBuffer(44 + audio.length * 2);
    const view = new DataView(buffer);

    const writeString = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i += 1) {
            view.setUint8(offset + i, value.charCodeAt(i));
        }
    };

    writeString(0, "RIFF");
    view.setUint32(4, 36 + audio.length * 2, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, samplingRate, true);
    view.setUint32(28, samplingRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, audio.length * 2, true);

    for (let i = 0; i < audio.length; i += 1) {
        const sample = Math.max(-1, Math.min(1, audio[i]));
        view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    }

    return new Blob([buffer], { type: "audio/wav" });
}

function getAudioElement(): HTMLAudioElement {
    if (!audioElement) {
        audioElement = new Audio();
        audioElement.preload = "auto";

        audioElement.addEventListener("play", () => {
            setSpeechState({ status: "playing", needsGesture: false });
        });
        audioElement.addEventListener("pause", () => {
            if (speechState.status === "playing") setSpeechState({ status: "paused" });
        });
        audioElement.addEventListener("ended", () => {
            setSpeechState({
                status: "idle",
                activeId: null,
                progress: 0,
                message: "",
                needsGesture: false,
            });
            if (currentObjectUrl) {
                URL.revokeObjectURL(currentObjectUrl);
                currentObjectUrl = null;
            }
            audioElement?.removeAttribute("src");
            audioElement?.load();
        });
        audioElement.addEventListener("error", () => {
            setSpeechState({ status: "error", message: "audio playback failed", needsGesture: false });
        });
    }
    return audioElement;
}

export function stopKokoroSpeech() {
    playbackToken += 1;
    const element = getAudioElement();
    element.pause();
    if (element.hasAttribute("src")) {
        element.removeAttribute("src");
        element.load();
    }
    if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
        currentObjectUrl = null;
    }
    setSpeechState({
        status: "idle",
        activeId: null,
        progress: 0,
        message: "",
        needsGesture: false,
    });
}

export function pauseKokoroSpeech() {
    if (!speechState.activeId) return;
    const element = getAudioElement();
    if (!element.paused) element.pause();
    setSpeechState({ status: "paused" });
}

export async function resumeKokoroSpeech() {
    const element = getAudioElement();
    if (!element.hasAttribute("src")) return;

    const token = playbackToken;
    try {
        await element.play();
        if (token === playbackToken) setSpeechState({ status: "playing", needsGesture: false });
    } catch (error) {
        if (token !== playbackToken) return;
        const name = error instanceof Error ? error.name : "";
        if (name === "NotAllowedError") {
            setSpeechState({ status: "ready", needsGesture: true });
            return;
        }
        setSpeechState({
            status: "error",
            message: error instanceof Error ? error.message : String(error),
            needsGesture: false,
        });
    }
}

export async function playKokoroText(
    text: string,
    id: string,
    settingsOverride?: Partial<KokoroSettings>
) {
    const cleanText = text.trim();
    if (!cleanText) {
        setSpeechState({ status: "error", activeId: id, message: "empty text", progress: 0 });
        return;
    }

    const settings = { ...getStoredSettings(), ...settingsOverride };
    stopKokoroSpeech();
    const token = playbackToken;
    setSpeechState({
        status: modelLoaded ? "generating" : "loading",
        activeId: id,
        progress: 0,
        message: "",
        needsGesture: false,
    });

    try {
        const tts = await loadKokoro((percent, file) => {
            if (token !== playbackToken) return;
            setSpeechState({ status: "loading", progress: percent, message: file ?? "" });
        });
        if (token !== playbackToken) return;
        setSpeechState({ status: "generating", progress: 0, message: "" });

        const chunks = chunkText(cleanText);
        if (!chunks.length) {
            setSpeechState({ status: "error", message: "empty text", progress: 0 });
            return;
        }

        const parts: GeneratedAudio[] = [];
        for (let index = 0; index < chunks.length; index += 1) {
            const generated = await generateChunk(tts, chunks[index], settings);
            if (token !== playbackToken) return;
            parts.push(generated);
            setSpeechState({
                status: "generating",
                progress: Math.round(((index + 1) / chunks.length) * 100),
            });
        }
        if (token !== playbackToken) return;

        const merged = mergeAudio(parts);
        const url = URL.createObjectURL(encodeWav(merged.audio, merged.samplingRate));
        if (token !== playbackToken) {
            URL.revokeObjectURL(url);
            return;
        }

        currentObjectUrl = url;
        const element = getAudioElement();
        element.src = url;
        element.currentTime = 0;
        setSpeechState({ status: "ready", progress: 100, message: "", needsGesture: false });

        try {
            await element.play();
            if (token === playbackToken) setSpeechState({ status: "playing" });
        } catch (error) {
            if (token !== playbackToken) return;
            const name = error instanceof Error ? error.name : "";
            if (name === "NotAllowedError") {
                setSpeechState({ status: "ready", needsGesture: true });
                return;
            }
            throw error;
        }
    } catch (error) {
        if (token !== playbackToken) return;
        setSpeechState({
            status: "error",
            message: error instanceof Error ? error.message : String(error),
            needsGesture: false,
        });
    }
}
