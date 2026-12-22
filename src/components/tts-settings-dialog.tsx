"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { $t } from "@/utils";
import { cn } from "@/lib/utils";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ttsHealth, ttsVoices, type TtsFormat } from "@/request/tts";
import { playRemoteTts, stopRemoteTts } from "@/utils/tts";
import {
    useTtsSettings,
    CURATED_VOICES,
    SPEED_OPTIONS,
    FORMAT_OPTIONS,
    type VoiceAccent,
} from "@/store/tts-settings";

interface PropType {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

type ServiceStatus = "checking" | "online" | "offline";

function voiceLabel(name: string, accent: VoiceAccent): string {
    return `${name} · ${$t(`tts.voice.${accent}`)}`;
}

function formatLabel(format: TtsFormat): string {
    return $t(`tts.format.${format}`);
}

export default function TtsSettingsDialog({ open, onOpenChange }: PropType) {
    const { voice, speed, format, setVoice, setSpeed, setFormat } = useTtsSettings();
    const [availableVoices, setAvailableVoices] = useState<string[]>([]);
    const [serviceStatus, setServiceStatus] = useState<ServiceStatus>("checking");
    const [previewing, setPreviewing] = useState(false);

    useEffect(() => {
        if (!open) return;
        let alive = true;
        setServiceStatus("checking");
        setAvailableVoices([]);

        (async () => {
            try {
                const [health, voices] = await Promise.all([ttsHealth(), ttsVoices()]);
                if (!alive) return;
                setAvailableVoices(voices.voices ?? []);
                setServiceStatus(health.model_ready ? "online" : "offline");
            } catch {
                if (!alive) return;
                setServiceStatus("offline");
            }
        })();

        return () => {
            alive = false;
        };
    }, [open]);

    // Prefer the curated voices the service actually reports; fall back to the
    // full curated list when the service is offline or unknown.
    const voiceOptions = useMemo(() => {
        if (availableVoices.length) {
            const filtered = CURATED_VOICES.filter((v) => availableVoices.includes(v.name));
            if (filtered.length) return filtered;
        }
        return CURATED_VOICES;
    }, [availableVoices]);

    const handlePreview = async () => {
        if (previewing) {
            stopRemoteTts();
            setPreviewing(false);
            return;
        }
        setPreviewing(true);
        try {
            await playRemoteTts($t("tts.settings.preview_text"));
        } catch {
            toast.error($t("tts.remote.failed"));
        } finally {
            setPreviewing(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{$t("tts.settings.title")}</DialogTitle>
                    <DialogDescription>{$t("tts.settings.description")}</DialogDescription>
                </DialogHeader>

                <div className="flex items-center gap-2 text-xs">
                    {serviceStatus === "checking" && (
                        <span className="flex items-center gap-1.5 text-app-fg-muted">
                            <Loader2 size={13} className="animate-spin" />
                            {$t("tts.settings.service.checking")}
                        </span>
                    )}
                    {serviceStatus === "online" && (
                        <span className="flex items-center gap-1.5 text-[#1ABC9C]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1ABC9C]" />
                            {$t("tts.settings.service.online")}
                        </span>
                    )}
                    {serviceStatus === "offline" && (
                        <span className="flex items-center gap-1.5 text-danger">
                            <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                            {$t("tts.settings.service.offline")}
                        </span>
                    )}
                </div>

                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-sm font-medium text-on-surface">
                            {$t("tts.settings.voice")}
                        </label>
                        <Select value={voice} onValueChange={setVoice}>
                            <SelectTrigger className="w-full">
                                <SelectValue placeholder={$t("tts.settings.voice")} />
                            </SelectTrigger>
                            <SelectContent>
                                {voiceOptions.map((option) => (
                                    <SelectItem key={option.name} value={option.name}>
                                        {voiceLabel(option.name, option.accent)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-sm font-medium text-on-surface">
                            {$t("tts.settings.speed")}
                        </label>
                        <Select value={String(speed)} onValueChange={(value) => setSpeed(Number(value))}>
                            <SelectTrigger className="w-full">
                                <SelectValue placeholder={$t("tts.settings.speed")} />
                            </SelectTrigger>
                            <SelectContent>
                                {SPEED_OPTIONS.map((option) => (
                                    <SelectItem key={option} value={String(option)}>
                                        {`${option}x`}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-sm font-medium text-on-surface">
                            {$t("tts.settings.format")}
                        </label>
                        <Select value={format} onValueChange={(value) => setFormat(value as TtsFormat)}>
                            <SelectTrigger className="w-full">
                                <SelectValue placeholder={$t("tts.settings.format")} />
                            </SelectTrigger>
                            <SelectContent>
                                {FORMAT_OPTIONS.map((option) => (
                                    <SelectItem key={option} value={option}>
                                        {formatLabel(option)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="flex items-center justify-between">
                    <p className="text-xs text-app-fg-muted">{$t("tts.settings.hint")}</p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handlePreview()}
                        disabled={serviceStatus === "checking"}
                        className={cn("shrink-0", previewing && "text-danger")}
                    >
                        {previewing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                        {previewing ? $t("tts.stop") : $t("tts.settings.preview")}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
