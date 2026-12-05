import { GridFSBucket, ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import { Readable } from 'stream';

export const READING_FILES_BUCKET = 'readingFiles';
export const MAX_READING_FILE_SIZE = 100 * 1024 * 1024;

export const getReadingFileBucket = (db: Db) =>
    new GridFSBucket(db, { bucketName: READING_FILES_BUCKET });

/** Store the original bytes in GridFS; documents over 16MB cannot be embedded in MongoDB. */
export async function storeReadingFile(db: Db, file: File, readingBookId: string): Promise<ObjectId> {
    const bucket = getReadingFileBucket(db);
    const uploadStream = bucket.openUploadStream(file.name || 'file', {
        contentType: file.type || 'application/octet-stream',
        metadata: { readingBookId },
    });
    const buffer = Buffer.from(await file.arrayBuffer());
    await new Promise<void>((resolve, reject) => {
        const source = Readable.from(buffer);
        source.on('error', reject);
        uploadStream.on('error', reject);
        uploadStream.on('finish', () => resolve());
        source.pipe(uploadStream);
    });
    return uploadStream.id as ObjectId;
}

/** Remove stored files when their reading books are deleted. */
export async function deleteReadingFiles(db: Db, readingBookIds: string[]) {
    if (!readingBookIds.length) return;
    const books = await db.collection('readingBooks').find(
        { readingBookId: { $in: readingBookIds } },
        { projection: { file: 1 } }
    ).toArray();
    const bucket = getReadingFileBucket(db);
    const fileIds = books
        .map(book => book.file?.fileId)
        .filter((id): id is string => !!id);
    await Promise.all(fileIds.map(id =>
        bucket.delete(new ObjectId(id)).catch(() => undefined)
    ));
}
