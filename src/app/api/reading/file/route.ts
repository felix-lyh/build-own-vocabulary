import { ObjectId } from 'mongodb';
import { Readable } from 'stream';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import {
    MAX_READING_FILE_SIZE,
    getReadingFileBucket,
    storeReadingFile,
} from '@/lib/reading-file';
import type { ReadingBookType } from '@/type/reading';

export const runtime = 'nodejs';

// download the original file stored for a reading book
export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        if (!readingBookId) {
            return NextResponse.json({ error: 'Missing readingBookId' }, { status: 400 });
        }
        const db = await getDb();
        const book = await db.collection('readingBooks').findOne(
            { readingBookId },
            { projection: { file: 1 } }
        );
        if (!book?.file?.fileId) {
            return NextResponse.json({ error: 'File not found' }, { status: 404 });
        }
        const bucket = getReadingFileBucket(db);
        const stream = bucket.openDownloadStream(new ObjectId(book.file.fileId));
        const fileName: string = book.file.fileName || 'file';
        const contentType: string = book.file.contentType || 'application/octet-stream';
        const isPdf = contentType.includes('pdf') || /\.pdf$/i.test(fileName);
        const forceDownload = req.nextUrl.searchParams.get('download') === '1';
        // PDFs open inline by default so clicking a book reads it; `download=1` still saves it
        const disposition = forceDownload || !isPdf ? 'attachment' : 'inline';
        // the plain filename parameter must be ASCII; non-ASCII names live in filename*
        const safeName = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\;\r\n]/g, '_') || 'file';
        const headers = new Headers({
            'Content-Type': contentType,
            'Content-Length': String(book.file.size || 0),
            'Content-Disposition': `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        });
        return new NextResponse(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers });
    } catch (error) {
        console.error('[reading/file] GET failed:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : String(error) },
            { status: 500 }
        );
    }
}

// create a book and store its original bytes (PDF and other non-text files)
export async function POST(req: NextRequest) {
    try {
        const form = await req.formData();
        const bookName = String(form.get('bookName') || '').trim();
        const bookDesc = String(form.get('bookDesc') || '').trim();
        const file = form.get('file');
        if (!bookName) {
            return NextResponse.json({ error: 'bookName is required' }, { status: 400 });
        }
        if (!(file instanceof File)) {
            return NextResponse.json({ error: 'Missing file' }, { status: 400 });
        }
        if (file.size > MAX_READING_FILE_SIZE) {
            return NextResponse.json({ error: 'File is larger than 100MB' }, { status: 413 });
        }

        const db = await getDb();
        const readingBookId = new ObjectId().toString();
        const fileId = await storeReadingFile(db, file, readingBookId);
        const now = Date.now();
        const book: ReadingBookType = {
            readingBookId,
            bookName,
            bookDesc,
            totalChapters: 0,
            totalWords: 0,
            file: {
                fileId: fileId.toString(),
                fileName: file.name,
                contentType: file.type || 'application/octet-stream',
                size: file.size,
                upload: now,
            },
            createTime: now,
            update: now,
        };
        try {
            await db.collection('readingBooks').insertOne(book);
        } catch (error) {
            await getReadingFileBucket(db).delete(fileId).catch(() => undefined);
            throw error;
        }
        return NextResponse.json({ payload: book, message: 'reading file saved successfully' }, { status: 200 });
    } catch (error) {
        console.error('[reading/file] POST failed:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : String(error) },
            { status: 400 }
        );
    }
}
