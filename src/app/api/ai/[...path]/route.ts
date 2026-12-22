import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Server-side only: the browser must not need CORS to reach ai-tools.
const AI_TOOLS_URL = (
    process.env.AI_TOOLS_URL ||
    process.env.NEXT_PUBLIC_AI_TOOLS_URL ||
    'http://127.0.0.1:8011'
).replace(/\/$/, '')

const ALLOWED_PATHS = new Set(['generate', 'chat', 'stream', 'models', 'health'])

async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
    const { path } = await context.params
    const name = path.join('/')
    if (!ALLOWED_PATHS.has(name)) {
        return NextResponse.json({ error: 'Unsupported AI path' }, { status: 404 })
    }

    const readOnly = name === 'models' || name === 'health'
    const expectedMethod = readOnly ? 'GET' : 'POST'
    if (req.method !== expectedMethod) {
        return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
    }

    try {
        const response = await fetch(`${AI_TOOLS_URL}/api/v1/llm/${name}`, {
            method: req.method,
            headers: req.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
            body: req.method === 'POST' ? await req.text() : undefined,
            cache: 'no-store',
            signal: req.signal,
        })

        if (!response.ok) {
            const detail = await response.text().catch(() => '')
            return NextResponse.json(
                { error: detail || `AI service returned ${response.status}` },
                { status: response.status },
            )
        }

        return new NextResponse(response.body, {
            status: response.status,
            headers: {
                'Content-Type': response.headers.get('content-type') || 'application/json',
                'Cache-Control': 'no-store',
            },
        })
    } catch (caught) {
        return NextResponse.json(
            { error: caught instanceof Error ? caught.message : 'AI service unreachable' },
            { status: 503 },
        )
    }
}

export const GET = handle
export const POST = handle
