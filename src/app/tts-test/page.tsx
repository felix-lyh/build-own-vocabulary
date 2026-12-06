"use client";

import { useState } from "react";
import { $t } from "@/utils";
import KokoroSpeechControl from "@/components/kokoro-speech-control";

export default function TtsTestPage() {
    const [text, setText] = useState($t("tts_test.default_text"));

    return (
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
            <h1 className="text-xl">{$t("tts_test.title")}</h1>

            <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="min-h-32 rounded-md border border-border bg-surface p-3 text-on-surface"
            />

            <KokoroSpeechControl
                text={text}
                label={$t("tts_test.generate")}
                variant="button"
                tone="teal"
            />

            <p className="text-sm text-muted-foreground">{$t("tts_test.hint")}</p>
        </main>
    );
}
