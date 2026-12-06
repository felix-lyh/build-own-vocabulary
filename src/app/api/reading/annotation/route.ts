import { ObjectId } from 'mongodb';
import { getDbPool } from '@/lib/mongodb';
import { NextRequest, NextResponse } from 'next/server';
import type { ReadingAnnotationType } from '@/type/reading';

const COLLECTION = 'readingAnnotations';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const fail = (message: string, status = 400) =>
    NextResponse.json({ error: message }, { status });

const report = (scope: string, error: unknown, status = 500) => {
    console.error(`[reading/annotation] ${scope} failed:`, error);
    return fail(error instanceof Error ? error.message : String(error), status);
};

// list every annotation for one chapter
export async function GET(req: NextRequest) {
    try {
        const readingBookId = req.nextUrl.searchParams.get('readingBookId');
        const readingChapterId = req.nextUrl.searchParams.get('readingChapterId');
        if (!readingBookId || !readingChapterId) {
            return fail('Missing readingBookId or readingChapterId');
        }
        const db = await getDbPool();
        const annotations = await db[COLLECTION]
            .find({ readingBookId, readingChapterId }, { projection: { _id: 0 } })
            .sort({ paragraphIndex: 1, start: 1 })
            .toArray();
        return NextResponse.json({ payload: annotations as unknown as ReadingAnnotationType[] }, { status: 200 });
    } catch (error) {
        return report('GET', error);
    }
}

// create a highlight + note
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { readingBookId, readingChapterId, paragraphIndex, start, end, text, color, note } = body ?? {};
        if (!readingBookId || !readingChapterId) return fail('Missing readingBookId or readingChapterId');
        if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) return fail('Invalid paragraphIndex');
        if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return fail('Invalid text range');
        if (typeof text !== 'string' || !text.trim()) return fail('Selected text is empty');
        if (typeof color !== 'string' || !HEX_COLOR.test(color)) return fail('Invalid highlight color');

        const now = Date.now();
        const annotation: ReadingAnnotationType = {
            annotationId: new ObjectId().toString(),
            readingBookId,
            readingChapterId,
            paragraphIndex,
            start,
            end,
            text: text.trim(),
            color,
            note: typeof note === 'string' ? note : '',
            createTime: now,
            update: now,
        };
        const db = await getDbPool();
        await db[COLLECTION].insertOne(annotation);
        const saved = await db[COLLECTION].findOne(
            { annotationId: annotation.annotationId },
            { projection: { _id: 0 } }
        );
        return NextResponse.json({ payload: saved as unknown as ReadingAnnotationType }, { status: 200 });
    } catch (error) {
        return report('POST', error);
    }
}

// update the color and/or note of an existing highlight
export async function PUT(req: NextRequest) {
    try {
        const body = await req.json();
        const { annotationId, color, note } = body ?? {};
        if (!annotationId) return fail('Missing annotationId');
        const update: Record<string, unknown> = { update: Date.now() };
        if (typeof color === 'string' && HEX_COLOR.test(color)) update.color = color;
        if (typeof note === 'string') update.note = note;
        if (Object.keys(update).length === 1) return fail('Nothing to update');

        const db = await getDbPool();
        const result = await db[COLLECTION].updateOne(
            { annotationId },
            { $set: update }
        );
        if (!result.matchedCount) return fail('Annotation not found', 404);
        const saved = await db[COLLECTION].findOne(
            { annotationId },
            { projection: { _id: 0 } }
        );
        return NextResponse.json({ payload: saved as unknown as ReadingAnnotationType }, { status: 200 });
    } catch (error) {
        return report('PUT', error);
    }
}

export async function DELETE(req: NextRequest) {
    try {
        let annotationId = req.nextUrl.searchParams.get('annotationId');
        if (!annotationId) {
            try {
                annotationId = (await req.json())?.annotationId;
            } catch {
                // no body supplied; handled by the missing-id check below
            }
        }
        if (!annotationId) return fail('Missing annotationId');
        const db = await getDbPool();
        const result = await db[COLLECTION].deleteOne({ annotationId });
        if (!result.deletedCount) return fail('Annotation not found', 404);
        return NextResponse.json({ message: 'annotation deleted successfully' }, { status: 200 });
    } catch (error) {
        return report('DELETE', error);
    }
}
