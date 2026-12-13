"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Loader2, Play, Settings2, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { $t } from "@/utils";
import { cn } from "@/lib/utils";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import {
    DEFAULT_KOKORO_SETTINGS,
    KOKORO_SPEEDS,
    KOKORO_VOICES,
    getKokoroRuntime,
    preloadKokoroModel,
    resumeKokoroSpeech,
    subscribeKokoroSettings,
    subscribeSpeechState,
    updateKokoroSettings,
    type KokoroSettings,
    type KokoroSpeechState,
    type KokoroVoiceId,
} from "@/utils/kokoro-tts";
import {
    speakSmart,
    speakVocabulary,
    stopSmartSpeech,
    subscribeNativeSpeechState,
    type NativeSpeechState,
} from "@/utils/tts";

type Tone = "teal" | "blue" | "violet";
type Variant = "compact" | "button";

interface PropType {
    text: string;
    label?: string;
    variant?: Variant;
    tone?: Tone;
    showSettings?: boolean;
    disabled?: boolean;
    className?: string;
    engine?: "smart" | "native";
}

const INITIAL_STATE: KokoroSpeechState = {
    status: "idle",
    progress: 0,
    activeId: null,
    message: "",
    needsGesture: false,
};

const INITIAL_NATIVE_STATE: NativeSpeechState = { status: "idle", activeId: null };

const TONE_CLASSES: Record<Tone, string> = {
    teal: "border-[#1ABC9C]/50 text-accent-strong hover:bg-[#E6F6F4] hover:border-[#1ABC9C]",
    blue: "border-[#3498DB]/50 text-[#21618C] hover:bg-[#EAF4FB] hover:border-[#3498DB]",
    violet: "border-[#8B5CF6]/50 text-[#6D28D9] hover:bg-[#F3EAFE] hover:border-[#8B5CF6]",
};

export default function KokoroSpeechControl({
    text,
    label,
    variant = "button",
    tone = "teal",
    showSettings = true,
    disabled = false,
    className,
    engine = "smart",
}: PropType) {
    const controlId = useId();
    const [settings, setSettings] = useState<KokoroSettings>(DEFAULT_KOKORO_SETTINGS);
    const [speech, setSpeech] = useState<KokoroSpeechState>(INITIAL_STATE);
    const [nativeSpeech, setNativeSpeech] = useState<NativeSpeechState>(INITIAL_NATIVE_STATE);
    const [kokoroRuntime, setKokoroRuntime] = useState<"webgpu" | "wasm">("wasm");

    useEffect(() => subscribeKokoroSettings(setSettings), []);
    useEffect(
        () =>
            subscribeSpeechState((next) => {
                setSpeech(next);
                setKokoroRuntime(getKokoroRuntime());
            }),
        []
    );
    useEffect(() => subscribeNativeSpeechState(setNativeSpeech), []);

    // Follow whichever engine is actually active, so a Kokoro failure falling
    // back to the native voice still shows the correct play/stop state.
    const nativeActive = nativeSpeech.activeId === controlId;
    const effectiveState: KokoroSpeechState = nativeActive
        ? {
              status: nativeSpeech.status,
              progress: 100,
              activeId: nativeSpeech.activeId,
              message: "",
              needsGesture: false,
          }
        : speech;
    const active = effectiveState.activeId === controlId;
    const status = active ? effectiveState.status : "idle";
    const isBusy = status === "loading" || status === "generating";

    const statusText = useCallback(() => {
        switch (status) {
            case "loading":
                return `${$t("tts.status.loading_model")} ${effectiveState.progress}%`;
            case "generating":
                return `${$t("tts.status.generating")} ${effectiveState.progress}%`;
            case "ready":
                return effectiveState.needsGesture
                    ? $t("tts.tap_play")
                    : $t("tts.status.ready");
            case "playing":
                return $t("tts.status.playing");
            case "paused":
                return $t("tts.status.paused");
            case "error":
                return $t("tts.status.failed");
            default:
                return label ?? $t("tts.play");
        }
    }, [effectiveState.needsGesture, effectiveState.progress, label, status]);

    useEffect(() => {
        if (
            active &&
            status === "error" &&
            effectiveState.message &&
            effectiveState.message !== "empty text"
        ) {
            toast.error(`${$t("tts.status.failed")}: ${effectiveState.message}`);
        }
    }, [active, effectiveState.message, status]);

    const handlePlay = async () => {
        if (disabled) return;
        if (!text.trim()) {
            toast.info($t("tts.empty"));
            return;
        }

        if (status === "playing" || isBusy) {
            await stopSmartSpeech();
            return;
        }
        if (status === "paused" || (status === "ready" && effectiveState.needsGesture)) {
            await resumeKokoroSpeech();
            return;
        }

        if (engine === "native") await speakVocabulary(text, controlId);
        else await speakSmart(text, controlId);
    };

    const canResume =
        status === "paused" || (status === "ready" && effectiveState.needsGesture);
    const actionLabel = status === "playing" || isBusy
        ? $t("tts.stop")
        : canResume
            ? $t("tts.resume")
            : label ?? $t("tts.play");

    const mainIcon = isBusy ? (
        <Loader2 size={16} className="animate-spin" />
    ) : status === "playing" ? (
        <Square size={16} />
    ) : canResume ? (
        <Play size={16} />
    ) : (
        <Volume2 size={16} />
    );

    const settingsPopover = showSettings ? (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={$t("tts.settings")}
                    title={$t("tts.settings")}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-app-border bg-surface text-app-fg-muted hover:text-theme hover:bg-theme/10 transition-colors"
                >
                    <Settings2 size={14} />
                </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 space-y-3 p-3">
                <div className="space-y-1">
                    <label className="text-[11px] font-medium text-app-fg-muted">
                        {$t("tts.voice")}
                    </label>
                    <select
                        value={settings.voice}
                        onChange={(event) =>
                            updateKokoroSettings({ voice: event.target.value as KokoroVoiceId })
                        }
                        className="w-full rounded-md border border-app-border bg-surface px-2 py-1.5 text-xs text-on-surface outline-none focus:border-theme"
                    >
                        {KOKORO_VOICES.map((voice) => (
                            <option key={voice.id} value={voice.id}>
                                {voice.name} ·{" "}
                                {voice.gender === "female" ? $t("tts.female") : $t("tts.male")}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="space-y-1">
                    <label className="text-[11px] font-medium text-app-fg-muted">
                        {$t("tts.speed")}
                    </label>
                    <select
                        value={settings.speed}
                        onChange={(event) =>
                            updateKokoroSettings({ speed: Number(event.target.value) })
                        }
                        className="w-full rounded-md border border-app-border bg-surface px-2 py-1.5 text-xs text-on-surface outline-none focus:border-theme"
                    >
                        {KOKORO_SPEEDS.map((speed) => (
                            <option key={speed} value={speed}>
                                {speed}×
                            </option>
                        ))}
                    </select>
                </div>
                <div className="border-t border-app-border pt-2 text-[11px] text-app-fg-muted">
                    {$t("tts.engine")}:{" "}
                    {nativeActive
                        ? $t("tts.engine_native")
                        : kokoroRuntime === "webgpu"
                          ? "WebGPU"
                          : $t("tts.engine_wasm")}
                </div>
            </PopoverContent>
        </Popover>
    ) : null;

    if (variant === "compact") {
        return (
            <div className={cn("inline-flex items-center gap-1", className)}>
                <button
                    type="button"
                    onClick={handlePlay}
                    onPointerEnter={engine === "smart" ? preloadKokoroModel : undefined}
                    onFocus={engine === "smart" ? preloadKokoroModel : undefined}
                    disabled={disabled}
                    aria-label={actionLabel}
                    title={actionLabel}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[#1ABC9C] transition-colors hover:bg-theme hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                    {mainIcon}
                </button>
                {settingsPopover}
            </div>
        );
    }

    return (
        <div className={cn("inline-flex items-center gap-2", className)}>
            <div
                className={cn(
                    "inline-flex items-center overflow-hidden rounded-lg border bg-surface text-sm transition-all",
                    TONE_CLASSES[tone],
                    disabled && "cursor-not-allowed opacity-40"
                )}
            >
                <button
                    type="button"
                    onClick={handlePlay}
                    onPointerEnter={engine === "smart" ? preloadKokoroModel : undefined}
                    onFocus={engine === "smart" ? preloadKokoroModel : undefined}
                    disabled={disabled}
                    aria-label={actionLabel}
                    title={actionLabel}
                    className="flex items-center gap-1.5 px-3 py-[8px] font-medium"
                >
                    {mainIcon}
                    <span>{actionLabel}</span>
                </button>
            </div>
            {settingsPopover}
            {active && status !== "idle" && (
                <span className="hidden max-w-40 truncate text-[11px] text-app-fg-muted sm:inline">
                    {statusText()}
                </span>
            )}
        </div>
    );
}
