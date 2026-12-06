import { MongoClient } from 'mongodb';
import type { Collection, Db } from 'mongodb';

const collectionList = [
    'users',
    'books',
    'chapter',
    'vocabulary',
    'articleList',
    'article',
    'works',
    'notes',
    'comments',
    'readingBooks',
    'readingChapters',
    'readingCovers',
    'readingUploadParts',
    'readingAnnotations',
] as const;

type CollectionName = typeof collectionList[number];

let dbPool: Record<CollectionName, Collection> | null = null;
let dbPromise: Promise<Db> | null = null;
const uri:string = process.env.NEXT_PUBLIC_MONGO_DB_URI!;

// one client/db for both collection access and GridFS file streams
export async function getDb(): Promise<Db> {
    if (!uri) {
        throw new Error('MONGO_DB_URI is not defined');
    }
    if (!dbPromise) {
        const client = new MongoClient(uri);
        dbPromise = client.connect().then(connected => connected.db('build-own-vocabulary'));
    }
    return dbPromise;
}

export async function getDbPool() {
    if (dbPool) {
        return dbPool;
    }

    const db = await getDb();

    dbPool = {} as Record<CollectionName, Collection>;

    for (const collectionName of collectionList) {
        dbPool[collectionName] = db.collection(collectionName);
    }

    return dbPool;
}