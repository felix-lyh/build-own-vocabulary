/** TTS client for the media-processor service, proxied through /api/tts. */

const TTS_BASE_URL = '/api/tts'

export type TtsFormat = 'wav' | 'mp3' | 'opus'

export interface TtsHealth {
    model_ready: boolean
    model?: string
    voices?: string[]
}

export interface TtsSynthesizeParams {
    text: string
    voice?: string
    speed?: number
    lang?: string
    format?: TtsFormat
}

export interface TtsSynthesizeResult {
    audio_url: string
}

function detailMessage(payload: unknown, fallback: string): string {
    if (!payload || typeof payload !== 'object') return fallback
    const detail = (payload as { detail?: unknown }).detail
    if (typeof detail === 'string') return detail
    if (detail && typeof detail === 'object') {
        const message = (detail as { message?: unknown }).message
        if (typeof message === 'string') return message
        return JSON.stringify(detail)
    }
    return fallback
}

async function parseError(response: Response): Promise<Error> {
    const payload = await response.json().catch(() => null)
    return new Error(detailMessage(payload, `TTS request failed: ${response.status}`))
}

export async function ttsHealth(signal?: AbortSignal): Promise<TtsHealth> {
    const response = await fetch(`${TTS_BASE_URL}/health`, { signal })
    if (!response.ok) throw await parseError(response)
    return response.json() as Promise<TtsHealth>
}

export async function ttsVoices(signal?: AbortSignal): Promise<{ voices: string[]; default_voice?: string }> {
    const response = await fetch(`${TTS_BASE_URL}/voices`, { signal })
    if (!response.ok) throw await parseError(response)
    return response.json() as Promise<{ voices: string[]; default_voice?: string }>
}

export async function synthesize(
    params: TtsSynthesizeParams,
    signal?: AbortSignal,
): Promise<TtsSynthesizeResult> {
    const response = await fetch(`${TTS_BASE_URL}/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal,
    })
    if (!response.ok) throw await parseError(response)
    return response.json() as Promise<TtsSynthesizeResult>
}

/** Fetch raw audio bytes and return an object URL ready for `new Audio(url).play()`. */
export async function synthesizeRaw(
    params: TtsSynthesizeParams,
    signal?: AbortSignal,
): Promise<string> {
    const response = await fetch(`${TTS_BASE_URL}/synthesize/raw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal,
    })
    if (!response.ok) throw await parseError(response)
    const blob = await response.blob()
    return URL.createObjectURL(blob)
}
