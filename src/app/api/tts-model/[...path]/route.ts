import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

// The Kokoro model proxy has been removed with the kokoro-js package.
export function GET() {
    return NextResponse.json({ error: 'TTS model proxy removed' }, { status: 404 });
}

export function HEAD() {
    return new NextResponse(null, { status: 404 });
}
