
import { getDb, getDbPool } from '@/lib/mongodb';
import { deleteReadingFiles } from '@/lib/reading-file';
import { NextRequest, NextResponse } from 'next/server';

// query-param based routes (instead of /books/[id]) because the dev rewrite
// /api/:path* -> remote server is evaluated before dynamic api routes
export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        const db = await getDbPool();
        const book = await db.readingBooks.findOne({ readingBookId }, { projection: { _id: 0 } });
        if (!book) {
            return NextResponse.json({ error: 'Book not found' }, { status: 404 });
        }
        return NextResponse.json({ payload: book, message: 'Book found successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 500 });
    }
}

export async function PUT(req: NextRequest) {
    try {
        const { readingBookId, bookName, bookDesc } = await req.json();
        if (!readingBookId || !bookName?.trim()) {
            return NextResponse.json({ error: 'readingBookId and bookName are required' }, { status: 400 });
        }
        const db = await getDbPool();
        await db.readingBooks.updateOne(
            { readingBookId },
            { $set: { bookName: bookName.trim(), bookDesc: bookDesc?.trim() || '', update: Date.now() } }
        );
        return NextResponse.json({ message: 'reading book updated successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const { readingBookId } = await req.json();
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        const db = await getDbPool();
        await deleteReadingFiles(await getDb(), [readingBookId]);
        await db.readingBooks.deleteOne({ readingBookId });
        await db.readingChapters.deleteMany({ readingBookId });
        await db.readingCovers.deleteMany({ readingBookId });
        return NextResponse.json({ message: 'reading book delete successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error }, { status: 400 });
    }
}
