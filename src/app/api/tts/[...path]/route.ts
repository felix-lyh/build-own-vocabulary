import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// The media-processor service that hosts TTS (and uploads). Same pattern as the
// /api/ai proxy to ai-tools.
const MEDIA_PROCESSOR_URL = (
    process.env.MEDIA_PROCESSOR_URL ||
    process.env.NEXT_PUBLIC_MEDIA_PROCESSOR_URL ||
    'http://127.0.0.1:8000'
).replace(/\/$/, '')

// Forward /api/tts/{path} to the media-processor's /api/v1/tts/{path}.
async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
    const { path } = await context.params
    const target = `${MEDIA_PROCESSOR_URL}/api/v1/tts/${path.join('/')}`

    try {
        const upstream = await fetch(target, {
            method: req.method,
            headers: req.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
            body: req.method === 'POST' ? await req.text() : undefined,
            cache: 'no-store',
            signal: req.signal,
        })

        if (!upstream.ok) {
            const detail = await upstream.text().catch(() => '')
            return NextResponse.json(
                { detail: detail || `TTS service returned ${upstream.status}` },
                { status: upstream.status },
            )
        }

        return new NextResponse(new Uint8Array(await upstream.arrayBuffer()), {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('content-type') || 'application/json',
                'Cache-Control': 'no-store',
            },
        })
    } catch (caught) {
        return NextResponse.json(
            { detail: caught instanceof Error ? caught.message : 'TTS service unreachable' },
            { status: 503 },
        )
    }
}

export const GET = handle
export const POST = handle
