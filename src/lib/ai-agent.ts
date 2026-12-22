import { getDbPool } from '@/lib/mongodb'
import type { AiMessage, AiPageContext } from '@/request/ai'

// Server-side only: mirrors the proxy in src/app/api/ai/[...path]/route.ts.
const AI_TOOLS_URL = (
    process.env.AI_TOOLS_URL ||
    process.env.NEXT_PUBLIC_AI_TOOLS_URL ||
    'http://127.0.0.1:8011'
).replace(/\/$/, '')

// The ai-tools ChatMessage.content caps at 100000 chars; keep injected data well under it.
const MAX_RESULT_LENGTH = 80000

interface ChatTurn {
    role: 'system' | 'user' | 'assistant'
    content: string
}

function clamp(text: string): string {
    if (text.length <= MAX_RESULT_LENGTH) return text
    return `${text.slice(0, MAX_RESULT_LENGTH)}\n…（内容过长，已截断）`
}

// Fetch the data behind the current page, the same data the page's own GET APIs read.
async function fetchPageData(page: AiPageContext): Promise<string> {
    const db = await getDbPool()
    if (page.type === 'vocabulary') {
        const rows = await db.vocabulary.find({ bookId: page.bookId, chapterId: page.chapterId }).toArray()
        if (!rows.length) return '（当前章节没有单词）'
        return clamp(rows.map(row => [row.vocabulary, row.translations, row.examples].filter(Boolean).join(' | ')).join('\n'))
    }
    const chapter = await db.readingChapters.findOne(
        { readingBookId: page.readingBookId, readingChapterId: page.readingChapterId },
        { projection: { _id: 0 } },
    )
    if (!chapter) return '（未找到文章）'
    return clamp(`标题：${chapter.title}\n\n${chapter.content}`)
}

function buildSystemPrompt(page: AiPageContext | null, pageData: string | null): string {
    const base = '你是一位耐心的英语词汇老师。请用用户使用的语言简洁回答。'
    if (!page || !pageData) return base
    if (page.type === 'vocabulary') {
        return `${base}\n\n以下是用户当前章节的全部单词（格式：单词 | 释义 | 例句）。当用户要求复习、测试、造句、写故事或练习时，必须只使用列表中的这些单词：\n${pageData}`
    }
    return `${base}\n\n以下是用户正在阅读的文章，请结合文章内容回答用户的问题：\n${pageData}`
}

async function callChat(messages: ChatTurn[], signal?: AbortSignal): Promise<string> {
    const response = await fetch(`${AI_TOOLS_URL}/api/v1/llm/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, response_format: 'text' }),
        signal,
    })
    if (!response.ok) throw new Error(`AI service returned ${response.status}`)
    const payload = await response.json() as { text?: string }
    return payload.text ?? ''
}

/**
 * Ground the assistant in the current page's data. When `page` is provided the
 * relevant data is always fetched and injected, so answers use the real words
 * or article rather than the model guessing.
 */
export async function runAgent(
    messages: AiMessage[],
    page: AiPageContext | null,
    signal?: AbortSignal,
): Promise<string> {
    const pageData = page ? await fetchPageData(page) : null
    const history: ChatTurn[] = [
        { role: 'system', content: buildSystemPrompt(page, pageData) },
        ...messages.map(message => ({ role: message.role, content: message.content })),
    ]
    return callChat(history, signal)
}
