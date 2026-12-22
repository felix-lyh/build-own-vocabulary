/** AI-only API client. Every call stays same-origin and hits the /api/ai proxy. */

export type AiRole = 'system' | 'user' | 'assistant'
export type AiResponseFormat = 'text' | 'json'

export interface AiMessage {
    role: AiRole
    content: string
}

export interface AiCompletion {
    model: string
    text: string
    data: unknown | null
    warning: string | null
}

/** The page the chatbot is currently on, used to give the agent a data source. */
export type AiPageContext =
    | { type: 'vocabulary'; bookId: string; chapterId: string }
    | { type: 'reading'; readingBookId: string; readingChapterId: string }

/** Derive the agent's page context from the current pathname. */
export function parseAiPageContext(pathname: string): AiPageContext | null {
    const vocabMatch = pathname.match(/^\/vocabulary\/([^/]+)\/([^/]+)$/)
    if (vocabMatch) {
        return { type: 'vocabulary', bookId: decodeURIComponent(vocabMatch[1]), chapterId: decodeURIComponent(vocabMatch[2]) }
    }
    const readingMatch = pathname.match(/^\/reading\/(?!pdf\/)([^/]+)\/([^/]+)$/)
    if (readingMatch) {
        return { type: 'reading', readingBookId: decodeURIComponent(readingMatch[1]), readingChapterId: decodeURIComponent(readingMatch[2]) }
    }
    return null
}

const AI_BASE_URL = '/api/ai'

function errorMessage(detail: unknown, fallback: string) {
    if (typeof detail === 'string') return detail
    if (detail && typeof detail === 'object') return JSON.stringify(detail)
    return fallback
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const response = await fetch(`${AI_BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
    })
    if (!response.ok) {
        const payload = await response.json().catch(() => null) as { detail?: unknown; error?: unknown } | null
        throw new Error(errorMessage(payload?.detail ?? payload?.error, response.statusText))
    }
    return response.json() as Promise<T>
}

/** One-shot generation. Use responseFormat='json' with an explicit JSON prompt. */
export function generate(
    prompt: string,
    responseFormat: AiResponseFormat = 'json',
    system?: string,
    signal?: AbortSignal,
) {
    return postJson<AiCompletion>('/generate', {
        prompt,
        response_format: responseFormat,
        ...(system ? { system } : {}),
    }, signal)
}

/** Multi-turn chat. The chat widget uses this with responseFormat='text'. */
export function chat(messages: AiMessage[], responseFormat: AiResponseFormat = 'text', signal?: AbortSignal) {
    return postJson<AiCompletion>('/chat', {
        messages,
        response_format: responseFormat,
    }, signal)
}

/** POST + SSE streaming; EventSource cannot be used because this is a POST. */
export async function streamGenerate(
    prompt: string,
    onDelta: (text: string) => void,
    signal?: AbortSignal,
) {
    const response = await fetch(`${AI_BASE_URL}/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, response_format: 'text' }),
        signal,
    })
    if (!response.ok || !response.body) throw new Error(`Stream failed: ${response.status}`)

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const frames = buffer.split('\n\n')
        buffer = frames.pop() ?? ''
        for (const frame of frames) {
            const event = frame.match(/^event:\s*(.+)$/m)?.[1]
            const raw = frame.match(/^data:\s*(.+)$/m)?.[1]
            if (!event || !raw) continue
            const payload = JSON.parse(raw) as { content?: string; message?: string }
            if (event === 'delta') onDelta(payload.content ?? '')
            if (event === 'error') throw new Error(payload.message ?? 'Stream error')
        }
    }
}

export async function listModels(signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(`${AI_BASE_URL}/models`, { signal })
    if (!response.ok) throw new Error(`Models request failed: ${response.status}`)
    return response.json()
}

export async function llmHealth(signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(`${AI_BASE_URL}/health`, { signal })
    if (!response.ok) throw new Error(`Health request failed: ${response.status}`)
    return response.json()
}

/** Agent run: the server may call page-data tools before answering. Returns the final text. */
export function runAgent(
    messages: AiMessage[],
    page: AiPageContext | null,
    signal?: AbortSignal,
) {
    return postJson<{ text: string }>('/agent', { messages, page }, signal)
}
