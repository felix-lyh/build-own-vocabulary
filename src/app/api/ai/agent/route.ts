import { NextRequest, NextResponse } from 'next/server'
import { runAgent } from '@/lib/ai-agent'
import type { AiMessage, AiPageContext } from '@/request/ai'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null) as { messages?: AiMessage[]; page?: AiPageContext | null } | null
    const messages = body?.messages
    const page = body?.page ?? null

    if (!Array.isArray(messages) || messages.length === 0) {
        return NextResponse.json({ error: 'Missing messages' }, { status: 400 })
    }

    try {
        const text = await runAgent(messages, page, req.signal)
        return NextResponse.json({ text })
    } catch (caught) {
        return NextResponse.json(
            { error: caught instanceof Error ? caught.message : 'AI service unreachable' },
            { status: 502 },
        )
    }
}
