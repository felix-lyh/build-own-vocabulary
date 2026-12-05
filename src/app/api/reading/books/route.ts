
import { getDb, getDbPool } from '@/lib/mongodb';
import { deleteReadingFiles } from '@/lib/reading-file';
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { paginate } from '@/lib/dbhandle';
import { countWords } from '@/utils/reading';
import type { AddReadingBookType, ReadingBookType } from '@/type/reading';

export async function GET(req: NextRequest) {
    const { page, limit } = Object.fromEntries(req.nextUrl.searchParams.entries());
    try {
        const db = await getDbPool();
        const books = await paginate(db.readingBooks, { page, limit, sort: 'createTime', sortBy: '-1' }, {});
        return NextResponse.json(books);
    } catch (error) {
        console.log('reading books error', error);
        return NextResponse.json({ error }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { bookName, bookDesc = '', chapters = [] } = await req.json() as AddReadingBookType;
        const name = bookName?.trim();
        if (!name) {
            return NextResponse.json({ error: 'bookName is required' }, { status: 400 });
        }
        // chapters are optional: a book can be created empty and filled later
        const validChapters = (chapters || []).filter(chapter => chapter?.content?.trim());

        const now = Date.now();
        const readingBookId = new ObjectId().toString();
        const chapterDocs = validChapters.map((chapter, index) => {
            const content = chapter.content.trim();
            return {
                readingBookId,
                readingChapterId: new ObjectId().toString(),
                title: chapter.title?.trim() || `Chapter ${index + 1}`,
                order: index,
                content,
                wordCount: countWords(content),
                createTime: now,
                update: now,
            };
        });
        const book: ReadingBookType = {
            readingBookId,
            bookName: name,
            bookDesc: bookDesc?.trim() || '',
            totalChapters: chapterDocs.length,
            totalWords: chapterDocs.reduce((sum, chapter) => sum + chapter.wordCount, 0),
            createTime: now,
            update: now,
        };

        const db = await getDbPool();
        await db.readingBooks.insertOne(book);
        if (chapterDocs.length) {
            await db.readingChapters.insertMany(chapterDocs);
        }
        return NextResponse.json({ payload: book, message: 'reading book saved successfully' }, { status: 200 });
    } catch (error) {
        console.log('reading book create error', error);
        return NextResponse.json({ error }, { status: 400 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const { readingBookId, readingBookIdList } = await req.json();
        const ids: string[] = readingBookIdList?.length ? readingBookIdList : readingBookId ? [readingBookId] : [];
        if (!ids.length) {
            return NextResponse.json({ error: 'Invalid request there is no id' }, { status: 400 });
        }
        const db = await getDbPool();
        await deleteReadingFiles(await getDb(), ids);
        await db.readingBooks.deleteMany({ readingBookId: { $in: ids } });
        await db.readingChapters.deleteMany({ readingBookId: { $in: ids } });
        await db.readingCovers.deleteMany({ readingBookId: { $in: ids } });
        return NextResponse.json({ message: 'reading book delete successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
}
