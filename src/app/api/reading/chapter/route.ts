
import { getDbPool } from '@/lib/mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { countWords } from '@/utils/reading';

export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        const readingChapterId = req.nextUrl.searchParams.get('readingChapterId');
        if (!readingBookId || !readingChapterId) {
            return NextResponse.json({ error: 'Missing readingBookId or readingChapterId' }, { status: 400 });
        }
        const db = await getDbPool();
        const chapter = await db.readingChapters.findOne(
            { readingBookId, readingChapterId },
            { projection: { _id: 0 } }
        );
        if (!chapter) {
            return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
        }
        return NextResponse.json({ payload: chapter, message: 'Chapter found successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 500 });
    }
}

export async function PUT(req: NextRequest) {
    try {
        const { readingBookId, readingChapterId, title, content } = await req.json();
        if (!readingBookId || !readingChapterId) {
            return NextResponse.json({ error: 'Missing ids' }, { status: 400 });
        }
        const db = await getDbPool();
        const chapter = await db.readingChapters.findOne({ readingBookId, readingChapterId });
        if (!chapter) {
            return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
        }
        const update: Record<string, unknown> = { update: Date.now() };
        if (typeof title === 'string' && title.trim()) update.title = title.trim();
        if (typeof content === 'string' && content.trim()) {
            update.content = content.trim();
            update.wordCount = countWords(content);
        }
        await db.readingChapters.updateOne({ readingBookId, readingChapterId }, { $set: update });
        if (typeof update.wordCount === 'number') {
            await db.readingBooks.updateOne(
                { readingBookId },
                { $inc: { totalWords: update.wordCount - chapter.wordCount }, $set: { update: Date.now() } }
            );
        }
        return NextResponse.json({ message: 'chapter updated successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const { readingBookId, readingChapterId } = await req.json();
        if (!readingBookId || !readingChapterId) {
            return NextResponse.json({ error: 'Missing ids' }, { status: 400 });
        }
        const db = await getDbPool();
        const chapter = await db.readingChapters.findOne({ readingBookId, readingChapterId });
        if (!chapter) {
            return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
        }
        await db.readingChapters.deleteOne({ readingBookId, readingChapterId });
        await db.readingBooks.updateOne(
            { readingBookId },
            { $inc: { totalChapters: -1, totalWords: -chapter.wordCount }, $set: { update: Date.now() } }
        );
        return NextResponse.json({ message: 'chapter delete successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}
