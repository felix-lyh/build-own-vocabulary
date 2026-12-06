import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import { once } from 'events';
import { finished } from 'stream/promises';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getReadingFileBucket } from '@/lib/reading-file';
import type { ReadingBookType } from '@/type/reading';

export const runtime = 'nodejs';

const PART_COLLECTION = 'readingUploadParts';
const CHUNK_SIZE = 2 * 1024 * 1024;
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_CHUNKS = Math.ceil(MAX_FILE_SIZE / CHUNK_SIZE);
const PART_TTL = 24 * 60 * 60 * 1000;

const partsOf = (db: Db) => db.collection(PART_COLLECTION);
const fileKeyOf = (fileName: string, size: number, lastModified: number) =>
    `${fileName}|${size}|${lastModified}`;

// BSON returns stored Buffers as Binary objects; GridFS needs a real Buffer
const toBuffer = (value: unknown): Buffer => {
    if (Buffer.isBuffer(value)) return value;
    if (value && typeof value === 'object' && 'buffer' in value) {
        const inner = (value as { buffer: unknown }).buffer;
        if (Buffer.isBuffer(inner)) return inner;
        if (inner instanceof Uint8Array) return Buffer.from(inner);
    }
    throw new Error('Invalid chunk data');
};

// which chunks already arrived — the client skips these when resuming
export async function GET(req: NextRequest) {
    try {
        const uploadId = req.nextUrl.searchParams.get('uploadId');
        if (!uploadId) {
            return NextResponse.json({ error: 'Missing uploadId' }, { status: 400 });
        }
        const db = await getDb();
        const parts = await partsOf(db).find({ uploadId }).sort({ index: 1 }).toArray();
        if (!parts.length) {
            return NextResponse.json({ payload: { uploaded: [], total: 0 } });
        }
        if (Number(parts[0].createTime) < Date.now() - PART_TTL) {
            await partsOf(db).deleteMany({ uploadId });
            return NextResponse.json({ payload: { uploaded: [], total: 0 } });
        }
        return NextResponse.json({
            payload: {
                uploaded: parts.map(part => part.index),
                total: parts[0].total,
                fileName: parts[0].fileName,
                size: parts[0].size,
            },
        });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
    }
}

// store one chunk; repeated uploads of the same index simply overwrite it
export async function POST(req: NextRequest) {
    try {
        const form = await req.formData();
        const uploadId = String(form.get('uploadId') || '').trim();
        const index = Number(form.get('index'));
        const total = Number(form.get('total'));
        const fileName = String(form.get('fileName') || '').trim();
        const contentType = String(form.get('contentType') || 'application/octet-stream');
        const size = Number(form.get('size'));
        const lastModified = Number(form.get('lastModified'));
        const chunk = form.get('chunk');
        if (!uploadId || !fileName || !Number.isInteger(index) || !Number.isInteger(total)) {
            return NextResponse.json({ error: 'Invalid upload metadata' }, { status: 400 });
        }
        if (index < 0 || total < 1 || index >= total || total > MAX_CHUNKS || size > MAX_FILE_SIZE) {
            return NextResponse.json({ error: 'Invalid chunk range' }, { status: 400 });
        }
        if (!(chunk instanceof Blob) || chunk.size > CHUNK_SIZE) {
            return NextResponse.json({ error: 'Invalid chunk' }, { status: 400 });
        }

        const db = await getDb();
        const fileKey = fileKeyOf(fileName, size, lastModified);
        const existing = await partsOf(db).findOne({ uploadId }, { projection: { fileKey: 1, total: 1 } });
        if (existing && (existing.fileKey !== fileKey || existing.total !== total)) {
            return NextResponse.json({ error: 'Upload id belongs to a different file' }, { status: 409 });
        }

        await partsOf(db).updateOne(
            { uploadId, index },
            {
                $set: {
                    uploadId,
                    index,
                    total,
                    fileName,
                    contentType,
                    size,
                    lastModified,
                    fileKey,
                    chunkSize: chunk.size,
                    data: Buffer.from(await chunk.arrayBuffer()),
                    createTime: Date.now(),
                },
            },
            { upsert: true }
        );
        return NextResponse.json({ payload: { index }, message: 'chunk saved' });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
    }
}

// assemble all chunks into GridFS and create the book
export async function PUT(req: NextRequest) {
    try {
        const { uploadId, bookName, bookDesc = '' } = await req.json();
        if (!uploadId || !String(bookName || '').trim()) {
            return NextResponse.json({ error: 'uploadId and bookName are required' }, { status: 400 });
        }
        const db = await getDb();
        const parts = await partsOf(db).find({ uploadId }).sort({ index: 1 }).toArray();
        if (!parts.length) {
            return NextResponse.json({ error: 'Upload not found' }, { status: 404 });
        }
        if (parts.length !== parts[0].total || parts.some((part, index) => part.index !== index)) {
            return NextResponse.json({ error: 'Chunks are incomplete' }, { status: 409 });
        }
        const totalSize = parts.reduce((sum, part) => sum + Number(part.chunkSize || 0), 0);
        if (totalSize > MAX_FILE_SIZE) {
            return NextResponse.json({ error: 'File is larger than 100MB' }, { status: 413 });
        }

        const readingBookId = new ObjectId().toString();
        const bucket = getReadingFileBucket(db);
        const uploadStream = bucket.openUploadStream(parts[0].fileName, {
            contentType: parts[0].contentType,
            metadata: { readingBookId },
        });
        for (const part of parts) {
            if (!uploadStream.write(toBuffer(part.data))) {
                await once(uploadStream, 'drain');
            }
        }
        uploadStream.end();
        await finished(uploadStream);
        const fileId = uploadStream.id as ObjectId;

        const now = Date.now();
        const book: ReadingBookType = {
            readingBookId,
            bookName: String(bookName).trim(),
            bookDesc: String(bookDesc).trim(),
            totalChapters: 0,
            totalWords: 0,
            file: {
                fileId: fileId.toString(),
                fileName: parts[0].fileName,
                contentType: parts[0].contentType,
                size: totalSize,
                upload: now,
            },
            createTime: now,
            update: now,
        };
        try {
            await db.collection('readingBooks').insertOne(book);
        } catch (error) {
            await bucket.delete(fileId).catch(() => undefined);
            throw error;
        }
        await partsOf(db).deleteMany({ uploadId });
        return NextResponse.json({ payload: book, message: 'reading file saved successfully' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const uploadId = req.nextUrl.searchParams.get('uploadId');
        if (!uploadId) {
            return NextResponse.json({ error: 'Missing uploadId' }, { status: 400 });
        }
        const db = await getDb();
        await partsOf(db).deleteMany({ uploadId });
        return NextResponse.json({ message: 'upload cancelled' }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
    }
}
