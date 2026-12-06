import { getDbPool } from '@/lib/mongodb';
import { NextRequest, NextResponse } from 'next/server';

const MAX_COVER_SIZE = 2 * 1024 * 1024;
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// cover bytes are stored in their own collection so the book list stays small
export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        const db = await getDbPool();
        const cover = await db.readingCovers.findOne({ readingBookId });
        if (!cover) {
            return NextResponse.json({ error: 'Cover not found' }, { status: 404 });
        }
        // mongo returns the binary either as a Buffer or a Binary wrapper holding one
        const stored = cover.data?.buffer ?? cover.data;
        const bytes = ArrayBuffer.isView(stored)
            ? new Uint8Array(stored.buffer, stored.byteOffset, stored.byteLength)
            : new Uint8Array(stored);
        return new NextResponse(bytes, {
            status: 200,
            headers: {
                'Content-Type': cover.contentType || 'image/png',
                // the url carries a version param, so the bytes never change under the same url
                'Cache-Control': 'public, max-age=31536000, immutable',
            },
        });
    } catch (error) {
        return NextResponse.json({ error }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const contentType = req.headers.get('content-type') || '';
        // a json body sets the cover to an external image url instead of uploading bytes
        if (contentType.includes('application/json')) {
            const { readingBookId, coverUrl } = await req.json();
            return await saveCoverUrl(readingBookId, coverUrl);
        }
        const form = await req.formData();
        const readingBookId = String(form.get('readingBookId') || '');
        const file = form.get('file');
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        if (!(file instanceof File)) {
            return NextResponse.json({ error: 'Missing file' }, { status: 400 });
        }
        if (!COVER_TYPES.includes(file.type)) {
            return NextResponse.json({ error: 'Unsupported cover type' }, { status: 400 });
        }
        if (file.size > MAX_COVER_SIZE) {
            return NextResponse.json({ error: 'Cover is larger than 2MB' }, { status: 400 });
        }
        const db = await getDbPool();
        const book = await db.readingBooks.findOne({ readingBookId });
        if (!book) {
            return NextResponse.json({ error: 'Book not found' }, { status: 404 });
        }
        const coverUpdate = Date.now();
        await db.readingCovers.updateOne(
            { readingBookId },
            {
                $set: {
                    readingBookId,
                    contentType: file.type,
                    data: Buffer.from(await file.arrayBuffer()),
                    update: coverUpdate,
                },
            },
            { upsert: true }
        );
        await db.readingBooks.updateOne(
            { readingBookId },
            {
                $set: { hasCover: true, coverUpdate },
                // an uploaded file replaces the previously linked url
                $unset: { coverUrl: '' },
            }
        );
        return NextResponse.json({
            payload: { readingBookId, hasCover: true, coverUpdate },
            message: 'cover saved successfully',
        }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}

// store an external cover url, dropping any uploaded bytes for this book
async function saveCoverUrl(readingBookId?: string, coverUrl?: string) {
    const bookId = readingBookId?.trim();
    const url = coverUrl?.trim();
    if (!bookId) {
        return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
    }
    if (!url) {
        return NextResponse.json({ error: 'Missing coverUrl' }, { status: 400 });
    }
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch (error) {
        return NextResponse.json({ error: 'Invalid coverUrl' }, { status: 400 });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return NextResponse.json({ error: 'Invalid coverUrl' }, { status: 400 });
    }
    const db = await getDbPool();
    const book = await db.readingBooks.findOne({ readingBookId: bookId });
    if (!book) {
        return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    const coverUpdate = Date.now();
    await db.readingCovers.deleteOne({ readingBookId: bookId });
    await db.readingBooks.updateOne(
        { readingBookId: bookId },
        { $set: { hasCover: true, coverUrl: url, coverUpdate } }
    );
    return NextResponse.json({
        payload: { readingBookId: bookId, hasCover: true, coverUrl: url, coverUpdate },
        message: 'cover saved successfully',
    }, { status: 200 });
}
