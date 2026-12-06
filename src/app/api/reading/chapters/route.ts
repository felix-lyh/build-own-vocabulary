
import { getDbPool } from '@/lib/mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { countWords } from '@/utils/reading';

// chapter list without content, keeps the payload small
export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        const db = await getDbPool();
        // return a short excerpt instead of the full content so the list can show a preview
        const chapters = await db.readingChapters
            .aggregate([
                { $match: { readingBookId } },
                { $sort: { order: 1 } },
                {
                    $project: {
                        _id: 0,
                        readingBookId: 1,
                        readingChapterId: 1,
                        title: 1,
                        order: 1,
                        wordCount: 1,
                        createTime: 1,
                        update: 1,
                        excerpt: { $substrCP: ['$content', 0, 180] },
                    },
                },
            ])
            .toArray();
        return NextResponse.json({ payload: chapters, total: chapters.length }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { readingBookId, title, content } = await req.json();
        if (!readingBookId || !content?.trim()) {
            return NextResponse.json({ error: 'readingBookId and content are required' }, { status: 400 });
        }
        const db = await getDbPool();
        const book = await db.readingBooks.findOne({ readingBookId });
        if (!book) {
            return NextResponse.json({ error: 'Book not found' }, { status: 404 });
        }
        const total = await db.readingChapters.countDocuments({ readingBookId });
        const now = Date.now();
        const chapter = {
            readingBookId,
            readingChapterId: new ObjectId().toString(),
            title: title?.trim() || `Chapter ${total + 1}`,
            order: total,
            content: content.trim(),
            wordCount: countWords(content),
            createTime: now,
            update: now,
        };
        await db.readingChapters.insertOne(chapter);
        await db.readingBooks.updateOne(
            { readingBookId },
            { $inc: { totalChapters: 1, totalWords: chapter.wordCount }, $set: { update: now } }
        );
        return NextResponse.json({ payload: chapter, message: 'chapter saved successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}
