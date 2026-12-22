"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Volume2 } from "lucide-react";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import TtsSettingsDialog from "@/components/tts-settings-dialog";
import { APP_NAME, APP_VERSION } from "@/config/app";
import { getProfile, type AuthUser } from "@/request/user";
import { $t } from "@/utils";

/** Extra profile data is added here once the user confirms which fields to show. */
export interface AvatarExtraData {
    label: string;
    value: string;
}

interface PropType {
    extraData?: AvatarExtraData[];
}

function initials(name: string): string {
    const parts = name.trim().split(/[\s@._-]+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function UserAvatar({ extraData = [] }: PropType) {
    const router = useRouter();
    const [user, setUser] = useState<AuthUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [ttsSettingsOpen, setTtsSettingsOpen] = useState(false);

    useEffect(() => {
        let alive = true;
        if (typeof window === "undefined" || !window.localStorage.getItem("token")) {
            setLoading(false);
            return;
        }

        getProfile()
            .then((res) => {
                if (alive) setUser(res?.payload ?? null);
            })
            .catch(() => {
                if (alive) setUser(null);
            })
            .finally(() => {
                if (alive) setLoading(false);
            });

        return () => {
            alive = false;
        };
    }, []);

    const displayName = user?.name || $t("user.guest");
    const avatarText = useMemo(() => initials(displayName), [displayName]);

    const handleSignOut = useCallback(() => {
        if (typeof window !== "undefined") window.localStorage.removeItem("token");
        router.replace("/login");
    }, [router]);

    const memberSince = user?.createTime
        ? new Date(user.createTime).toLocaleDateString()
        : "";

    return (
        <>
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={$t("user.account")}
                    title={displayName}
                    disabled={loading}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-app-border bg-accent-soft text-sm font-medium text-accent-strong shadow-sm transition-colors hover:border-theme disabled:opacity-60"
                >
                    {avatarText}
                </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-0">
                <div className="flex items-center gap-3 px-4 py-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-medium text-accent-strong">
                        {avatarText}
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-on-surface">{displayName}</p>
                        {user?.email && (
                            <p className="truncate text-xs text-app-fg-muted">{user.email}</p>
                        )}
                        {memberSince && (
                            <p className="mt-0.5 truncate text-[11px] text-app-fg-muted">
                                {$t("user.member_since")} {memberSince}
                            </p>
                        )}
                    </div>
                </div>

                {extraData.length > 0 && (
                    <div className="border-t border-app-border px-4 py-3">
                        <div className="space-y-2">
                            {extraData.map((item) => (
                                <div key={item.label} className="flex items-center justify-between gap-3 text-xs">
                                    <span className="text-app-fg-muted">{item.label}</span>
                                    <span className="truncate font-medium text-on-surface">{item.value}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className="border-t border-app-border px-4 py-1.5">
                    <button
                        type="button"
                        onClick={() => setTtsSettingsOpen(true)}
                        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-accent-soft"
                    >
                        <Volume2 size={13} />
                        {$t("tts.settings.title")}
                    </button>
                </div>

                <div className="flex items-center justify-between border-t border-app-border px-4 py-3">
                    <span className="text-[11px] text-app-fg-muted">
                        {APP_NAME} v{APP_VERSION}
                    </span>
                    <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger/10"
                    >
                        <LogOut size={13} />
                        {$t("user.sign_out")}
                    </button>
                </div>
            </PopoverContent>
        </Popover>
        <TtsSettingsDialog open={ttsSettingsOpen} onOpenChange={setTtsSettingsOpen} />
        </>
    );
}
