import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MODEL_PREFIX = 'onnx-community/Kokoro-82M-v1.0-ONNX/';
const MIRROR_ORIGIN = 'https://hf-mirror.com';

type RouteContext = {
    params: Promise<{ path: string[] }>;
};

async function proxyModelFile(req: NextRequest, context: RouteContext, method: 'GET' | 'HEAD') {
    try {
        const { path } = await context.params;
        const modelPath = path.join('/');

        if (!modelPath.startsWith(MODEL_PREFIX) || modelPath.includes('..')) {
            return NextResponse.json({ error: 'Invalid model path' }, { status: 400 });
        }

        const upstreamUrl = new URL(`${MIRROR_ORIGIN}/${modelPath}`);
        req.nextUrl.searchParams.forEach((value, key) => {
            upstreamUrl.searchParams.set(key, value);
        });

        const upstream = await fetch(upstreamUrl, {
            method,
            headers: {
                Accept: req.headers.get('accept') ?? '*/*',
                ...(req.headers.get('range') ? { Range: req.headers.get('range') as string } : {}),
            },
            cache: 'no-store',
        });

        if (!upstream.ok && upstream.status !== 206) {
            return NextResponse.json(
                { error: `Model mirror returned ${upstream.status}` },
                { status: upstream.status }
            );
        }

        const headers = new Headers();
        for (const name of [
            'content-type',
            'content-length',
            'content-range',
            'accept-ranges',
            'etag',
            'last-modified',
        ]) {
            const value = upstream.headers.get(name);
            if (value) headers.set(name, value);
        }
        headers.set('cache-control', 'public, max-age=31536000, immutable');

        return new NextResponse(method === 'HEAD' ? null : upstream.body, {
            status: upstream.status,
            headers,
        });
    } catch (error) {
        console.error('Kokoro model proxy failed:', error);
        return NextResponse.json({ error: 'Kokoro model proxy failed' }, { status: 500 });
    }
}

export function GET(req: NextRequest, context: RouteContext) {
    return proxyModelFile(req, context, 'GET');
}

export function HEAD(req: NextRequest, context: RouteContext) {
    return proxyModelFile(req, context, 'HEAD');
}
