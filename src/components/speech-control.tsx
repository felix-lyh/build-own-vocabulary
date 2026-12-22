"use client";

import { useEffect, useId, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { $t } from "@/utils";
import { cn } from "@/lib/utils";
import {
    playNativeText,
    stopNativeSpeech,
    subscribeNativeSpeechState,
    playRemoteTts,
    stopRemoteTts,
    type NativeSpeechState,
} from "@/utils/tts";

type Tone = "teal" | "blue" | "violet";
type Variant = "compact" | "button";

interface PropType {
    text: string;
    label?: string;
    variant?: Variant;
    tone?: Tone;
    disabled?: boolean;
    className?: string;
    // Accepted for compatibility with older call sites; native speech is the default engine.
    showSettings?: boolean;
    engine?: "smart" | "native" | "remote";
}

const INITIAL_NATIVE_STATE: NativeSpeechState = { status: "idle", activeId: null };

const TONE_CLASSES: Record<Tone, string> = {
    teal: "border-[#1ABC9C]/50 text-accent-strong hover:bg-[#E6F6F4] hover:border-[#1ABC9C]",
    blue: "border-[#3498DB]/50 text-[#21618C] hover:bg-[#EAF4FB] hover:border-[#3498DB]",
    violet: "border-[#8B5CF6]/50 text-[#6D28D9] hover:bg-[#F3EAFE] hover:border-[#8B5CF6]",
};

export default function SpeechControl({
    text,
    label,
    variant = "button",
    tone = "teal",
    disabled = false,
    className,
    engine,
}: PropType) {
    const controlId = useId();
    const [nativeSpeech, setNativeSpeech] = useState<NativeSpeechState>(INITIAL_NATIVE_STATE);
    const [remotePlaying, setRemotePlaying] = useState(false);
    const isRemote = engine === "remote";

    useEffect(() => subscribeNativeSpeechState(setNativeSpeech), []);

    const active = nativeSpeech.activeId === controlId;
    const isPlaying = isRemote ? remotePlaying : active && nativeSpeech.status === "playing";
    const actionLabel = isPlaying ? $t("tts.stop") : label ?? $t("tts.play");
    const mainIcon = isPlaying ? <Square size={16} /> : <Volume2 size={16} />;

    const handlePlay = async () => {
        if (disabled) return;
        if (!text.trim()) {
            toast.info($t("tts.empty"));
            return;
        }
        if (isRemote) {
            if (remotePlaying) {
                stopRemoteTts();
                setRemotePlaying(false);
                return;
            }
            setRemotePlaying(true);
            try {
                await playRemoteTts(text);
            } catch {
                toast.error($t("tts.remote.failed"));
                await playNativeText(text, controlId);
            } finally {
                setRemotePlaying(false);
            }
            return;
        }
        if (isPlaying) {
            stopNativeSpeech();
            return;
        }
        await playNativeText(text, controlId);
    };

    if (variant === "compact") {
        return (
            <button
                type="button"
                onClick={() => void handlePlay()}
                disabled={disabled}
                aria-label={actionLabel}
                title={actionLabel}
                className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[#1ABC9C] transition-colors hover:bg-theme hover:text-white disabled:cursor-not-allowed disabled:opacity-40",
                    className
                )}
            >
                {mainIcon}
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={() => void handlePlay()}
            disabled={disabled}
            aria-label={actionLabel}
            title={actionLabel}
            className={cn(
                "inline-flex items-center gap-1.5 overflow-hidden rounded-lg border bg-surface px-3 py-[8px] text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40",
                TONE_CLASSES[tone],
                className
            )}
        >
            {mainIcon}
            <span>{actionLabel}</span>
        </button>
    );
}
