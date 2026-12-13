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

export const DEFAULT_KOKORO_SETTINGS: KokoroSettings = { voice: "af_heart", speed: 1.5 };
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

export const KOKORO_SPEEDS = [1, 1.2, 1.5, 1.8, 2] as const;

export function getKokoroRuntime(): "webgpu" | "wasm" {
    return activeRuntime;
}

let cachedSettings: KokoroSettings | null = null;
const settingsListeners = new Set<(settings: KokoroSettings) => void>();

let speechState: KokoroSpeechState = INITIAL_STATE;
const stateListeners = new Set<(state: KokoroSpeechState) => void>();

let originalFetch: typeof window.fetch | null = null;
let fetchPatched = false;
let consoleFilterPatched = false;

const BENIGN_ORT_WARNING_PATTERNS = [
    "VerifyEachNodeIsAssignedToAnEp",
    "Some nodes were not assigned to the preferred execution providers",
    "Rerunning with verbose output on a non-minimal build",
];

type KokoroConfig = {
    device: "webgpu" | "wasm";
    dtype: "fp32" | "q8";
};

let ttsPromise: Promise<KokoroTTSInstance> | null = null;
let modelLoaded = false;
let activeRuntime: "webgpu" | "wasm" = "wasm";
let activeConfig: KokoroConfig | null = null;
const failedConfigs = new Set<string>();
type LoadProgressListener = (percent: number, file?: string) => void;
const loadProgressListeners = new Set<LoadProgressListener>();

const audioCache = new Map<string, GeneratedAudio>();
let audioElement: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
let pendingAudioUrls: string[] = [];
let playbackToken = 0;
let currentQueueToken = 0;
let currentActiveId: string | null = null;
let generationActive = false;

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

export function getKokoroSpeechState(): KokoroSpeechState {
    return speechState;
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

function configKey(config: KokoroConfig): string {
    return `${config.device}:${config.dtype}`;
}

function suppressBenignOrtWarnings() {
    if (consoleFilterPatched || typeof window === "undefined") return;
    consoleFilterPatched = true;

    for (const method of ["error", "warn"] as const) {
        const original = console[method].bind(console);
        console[method] = (...args: unknown[]) => {
            const text = args
                .map((arg) =>
                    typeof arg === "string"
                        ? arg
                        : arg instanceof Error
                          ? arg.message
                          : ""
                )
                .join(" ");
            if (BENIGN_ORT_WARNING_PATTERNS.some((pattern) => text.includes(pattern))) {
                return;
            }
            original(...args);
        };
    }
}

async function configureOnnxLogging() {
    if (typeof window === "undefined") return;
    suppressBenignOrtWarnings();
    try {
        // onnxruntime-web ships typings, but its package exports map hides them from TS.
        // @ts-expect-error - dynamic import resolves correctly at runtime.
        const ort = (await import("onnxruntime-web")) as {
            env: { logLevel: "error" };
        };
        ort.env.logLevel = "error";
    } catch {
        // ONNX runtime is optional until the model is actually loaded.
    }
    try {
        const transformers = await import("@huggingface/transformers");
        const onnxBackend = (transformers.env as unknown as {
            backends?: { onnx?: { logLevel?: string } };
        }).backends?.onnx;
        if (onnxBackend) onnxBackend.logLevel = "error";
    } catch {
        // Logging config is optional.
    }
}

function loadKokoro(listener?: LoadProgressListener): Promise<KokoroTTSInstance> {
    if (listener) loadProgressListeners.add(listener);

    if (!ttsPromise) {
        patchModelFetch();
        ttsPromise = (async () => {
            await configureOnnxLogging();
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

            // The upstream fp16 model can output NaN samples on WebGPU, which sounds
            // like noise. Use q8 first: it is ~92 MB instead of 163/326 MB and is
            // stable. WebGPU fp32 is kept as a last-resort GPU option.
            const webGpuAvailable = await hasWebGPU();
            const configs: KokoroConfig[] = [];
            if (webGpuAvailable) configs.push({ device: "webgpu", dtype: "q8" });
            configs.push({ device: "wasm", dtype: "q8" });
            if (webGpuAvailable) configs.push({ device: "webgpu", dtype: "fp32" });

            let lastError: unknown = null;
            for (const config of configs) {
                const key = configKey(config);
                if (failedConfigs.has(key)) continue;
                try {
                    emitLoadProgress(0, config.dtype);
                    const tts = (await KokoroTTS.from_pretrained(MODEL_ID, {
                        ...config,
                        progress_callback,
                    })) as KokoroTTSInstance;
                    activeRuntime = config.device;
                    activeConfig = config;
                    modelLoaded = true;
                    return tts;
                } catch (error) {
                    lastError = error;
                    failedConfigs.add(key);
                    if (typeof console !== "undefined") {
                        console.warn(
                            `Kokoro ${config.device}/${config.dtype} failed, trying next option`,
                            error
                        );
                    }
                }
            }
            throw lastError ?? new Error("Unable to load the Kokoro model");
        })().catch((error) => {
            ttsPromise = null;
            activeConfig = null;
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

function isAudioUsable(audio: Float32Array): boolean {
    if (!audio.length) return false;

    let peak = 0;
    for (let index = 0; index < audio.length; index += 1) {
        const sample = audio[index];
        if (!Number.isFinite(sample)) return false;
        peak = Math.max(peak, Math.abs(sample));
    }
    return peak > 1e-4;
}

function markActiveConfigFailed() {
    if (!activeConfig) return;
    failedConfigs.add(configKey(activeConfig));
    ttsPromise = null;
    modelLoaded = false;
    activeConfig = null;
    setSpeechState({ status: "loading", progress: 0, message: "retrying audio engine" });
}

async function generateChunk(
    tts: KokoroTTSInstance,
    chunk: string,
    settings: KokoroSettings,
    config: KokoroConfig
): Promise<GeneratedAudio> {
    const key = `${configKey(config)}|${settings.voice}|${settings.speed}|${chunk}`;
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
            if (currentObjectUrl) {
                URL.revokeObjectURL(currentObjectUrl);
                currentObjectUrl = null;
            }
            audioElement?.removeAttribute("src");
            audioElement?.load();
            void playNextQueued(currentQueueToken);
        });
        audioElement.addEventListener("error", () => {
            setSpeechState({ status: "error", message: "audio playback failed", needsGesture: false });
        });
    }
    return audioElement;
}

function revokePendingAudioUrls() {
    pendingAudioUrls.forEach((url) => URL.revokeObjectURL(url));
    pendingAudioUrls = [];
}

async function playNextQueued(token: number) {
    if (token !== playbackToken) {
        revokePendingAudioUrls();
        return;
    }

    const url = pendingAudioUrls.shift();
    if (!url) {
        if (generationActive) {
            setSpeechState({
                status: "generating",
                activeId: currentActiveId,
                progress: speechState.progress,
                needsGesture: false,
            });
            return;
        }
        currentActiveId = null;
        setSpeechState({
            status: "idle",
            activeId: null,
            progress: 0,
            message: "",
            needsGesture: false,
        });
        return;
    }

    currentObjectUrl = url;
    const element = getAudioElement();
    element.src = url;
    element.currentTime = 0;
    setSpeechState({ activeId: currentActiveId, progress: 100, needsGesture: false });

    try {
        await element.play();
        if (token === playbackToken) setSpeechState({ status: "playing", needsGesture: false });
    } catch (error) {
        if (token !== playbackToken) return;
        if (error instanceof Error && error.name === "NotAllowedError") {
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

function enqueueAudioUrl(url: string, token: number) {
    if (token !== playbackToken) {
        URL.revokeObjectURL(url);
        return;
    }
    pendingAudioUrls.push(url);
    const element = getAudioElement();
    if (!element.hasAttribute("src")) void playNextQueued(token);
}

export function stopKokoroSpeech() {
    playbackToken += 1;
    currentQueueToken = playbackToken;
    currentActiveId = null;
    generationActive = false;
    revokePendingAudioUrls();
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
    if (!element.hasAttribute("src")) {
        if (pendingAudioUrls.length) await playNextQueued(currentQueueToken);
        return;
    }

    const token = currentQueueToken;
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
    settingsOverride?: Partial<KokoroSettings>,
    options?: { silent?: boolean }
): Promise<boolean> {
    const cleanText = text.trim();
    if (!cleanText) {
        if (!options?.silent) {
            setSpeechState({ status: "error", activeId: id, message: "empty text", progress: 0 });
        }
        return false;
    }

    const settings = { ...getStoredSettings(), ...settingsOverride };
    stopKokoroSpeech();
    const token = playbackToken;
    currentActiveId = id;
    generationActive = true;
    let queuedCount = 0;
    setSpeechState({
        status: modelLoaded ? "generating" : "loading",
        activeId: id,
        progress: 0,
        message: "",
        needsGesture: false,
    });

    const fail = (message: string) => {
        if (token !== playbackToken) return false;
        generationActive = false;
        if (options?.silent) {
            currentActiveId = null;
            setSpeechState({
                status: "idle",
                activeId: null,
                progress: 0,
                message: "",
                needsGesture: false,
            });
        } else {
            setSpeechState({
                status: "error",
                activeId: id,
                message,
                progress: 0,
                needsGesture: false,
            });
        }
        return false;
    };

    try {
        let tts = await loadKokoro((percent, file) => {
            if (token !== playbackToken) return;
            setSpeechState({ status: "loading", progress: percent, message: file ?? "" });
        });
        if (token !== playbackToken) return false;
        setSpeechState({ status: "generating", progress: 0, message: "" });

        const chunks = chunkText(cleanText);
        if (!chunks.length) return fail("empty text");

        for (let index = 0; index < chunks.length; index += 1) {
            let currentConfig = activeConfig ?? {
                device: activeRuntime,
                dtype: "q8" as const,
            };
            let generated: GeneratedAudio | null = null;

            // If one backend produces silent or NaN audio, invalidate it and retry
            // the same chunk with the next available backend.
            for (let attempt = 0; attempt < 2; attempt += 1) {
                generated = await generateChunk(tts, chunks[index], settings, currentConfig);
                if (token !== playbackToken) return false;
                if (isAudioUsable(generated.audio)) break;

                markActiveConfigFailed();
                generated = null;
                tts = await loadKokoro();
                currentConfig = activeConfig ?? {
                    device: activeRuntime,
                    dtype: "q8" as const,
                };
            }

            if (!generated) {
                if (queuedCount > 0) {
                    generationActive = false;
                    return true;
                }
                return fail("generated audio was invalid");
            }

            // Start playback as soon as the first chunk is ready instead of
            // waiting for every chunk and re-encoding the whole book into one WAV.
            const url = URL.createObjectURL(encodeWav(generated.audio, generated.samplingRate));
            enqueueAudioUrl(url, token);
            queuedCount += 1;
            setSpeechState({ progress: Math.round(((index + 1) / chunks.length) * 100) });
        }

        if (token !== playbackToken) return false;
        generationActive = false;
        return queuedCount > 0 || fail("empty text");
    } catch (error) {
        if (queuedCount > 0 && token === playbackToken) {
            generationActive = false;
            return true;
        }
        return fail(error instanceof Error ? error.message : String(error));
    }
}
