import request from './index';
import type { AddReadingAnnotationType, AddReadingBookType, UpdateReadingBookType, UpdateReadingChapterType } from '@/type/reading';

/**
 * Manage reading books
 */

export const getReadingBooks = ({ limit = 0, page = 1 }:{ limit?: number; page?: number }) => {
    return request({
        url: '/api/reading/books',
        method: 'get',
        params: { limit, page },
    });
};

export const addReadingBook = ({ bookName, bookDesc = '', chapters }: AddReadingBookType) => {
    return request({
        url: '/api/reading/books',
        method: 'post',
        data: { bookName, bookDesc, chapters },
    });
};

// non-text files (PDF etc.) are streamed to MongoDB with the book in one request
export const uploadReadingBookFile = ({ bookName, bookDesc = '', file }:{ bookName: string; bookDesc?: string; file: File }) => {
    const formData = new FormData();
    formData.append('bookName', bookName);
    formData.append('bookDesc', bookDesc);
    formData.append('file', file);
    return request({
        url: '/api/reading/file',
        method: 'post',
        data: formData,
        timeout: 120000,
    });
};

// resumable upload: one chunk at a time, server records which chunks arrived
export const uploadReadingFileChunk = ({ uploadId, index, total, file, chunk, signal }:{
    uploadId: string; index: number; total: number; file: File; chunk: Blob; signal?: AbortSignal
}) => {
    const formData = new FormData();
    formData.append('uploadId', uploadId);
    formData.append('index', String(index));
    formData.append('total', String(total));
    formData.append('fileName', file.name);
    formData.append('contentType', file.type || 'application/octet-stream');
    formData.append('size', String(file.size));
    formData.append('lastModified', String(file.lastModified));
    formData.append('chunk', chunk, `chunk-${index}`);
    return request({
        url: '/api/reading/upload',
        method: 'post',
        data: formData,
        timeout: 60000,
        signal,
    });
};

export const getReadingUploadProgress = ({ uploadId }:{ uploadId: string }) => {
    return request({
        url: '/api/reading/upload',
        method: 'get',
        params: { uploadId },
    });
};

export const completeReadingUpload = ({ uploadId, bookName, bookDesc = '' }:{ uploadId: string; bookName: string; bookDesc?: string }) => {
    return request({
        url: '/api/reading/upload',
        method: 'put',
        data: { uploadId, bookName, bookDesc },
        timeout: 120000,
    });
};

export const cancelReadingUpload = ({ uploadId }:{ uploadId: string }) => {
    return request({
        url: '/api/reading/upload',
        method: 'delete',
        params: { uploadId },
    });
};

export const getReadingBookFileUrl = (readingBookId: string, download = false) =>
    `/api/reading/file?readingBookId=${encodeURIComponent(readingBookId)}${download ? '&download=1' : ''}`;

// query-param routes: the dev rewrite `/api/:path*` shadows dynamic api segments
export const getReadingBook = (readingBookId: string) => {
    return request({
        url: '/api/reading/book',
        method: 'get',
        params: { readingBookId },
    });
};

export const updateReadingBook = ({ readingBookId, bookName, bookDesc }: UpdateReadingBookType) => {
    return request({
        url: '/api/reading/book',
        method: 'put',
        data: { readingBookId, bookName, bookDesc },
    });
};

export const deleteReadingBook = ({ readingBookId }:{ readingBookId: string }) => {
    return request({
        url: '/api/reading/books',
        method: 'delete',
        data: { readingBookId },
    });
};

export const deleteReadingBookList = ({ readingBookIdList }:{ readingBookIdList: string[] }) => {
    return request({
        url: '/api/reading/books',
        method: 'delete',
        data: { readingBookIdList },
    });
};

// cover image upload / download
export const uploadReadingBookCover = ({ readingBookId, file }:{ readingBookId: string; file: File }) => {
    const formData = new FormData();
    formData.append('readingBookId', readingBookId);
    formData.append('file', file);
    return request({
        url: '/api/reading/cover',
        method: 'post',
        data: formData,
        timeout: 20000,
    });
};

export const getReadingBookCoverUrl = (readingBookId: string, coverUpdate?: number) => {
    return `/api/reading/cover?readingBookId=${readingBookId}${coverUpdate ? `&v=${coverUpdate}` : ''}`;
};

// set the cover to an external image url, replacing any uploaded cover
export const setReadingBookCoverUrl = ({ readingBookId, coverUrl }:{ readingBookId: string; coverUrl: string }) => {
    return request({
        url: '/api/reading/cover',
        method: 'post',
        data: { readingBookId, coverUrl },
    });
};

// uploaded cover wins, otherwise fall back to the linked url
export const resolveReadingBookCover = (book: { readingBookId: string; hasCover?: boolean; coverUrl?: string; coverUpdate?: number }) => {
    if (book.coverUrl) return book.coverUrl;
    if (book.hasCover) return getReadingBookCoverUrl(book.readingBookId, book.coverUpdate);
    return '';
};

/**
 * Manage reading chapters
 */

export const getReadingChapters = (readingBookId: string) => {
    return request({
        url: '/api/reading/chapters',
        method: 'get',
        params: { readingBookId },
    });
};

export const getReadingChapter = (readingBookId: string, readingChapterId: string) => {
    return request({
        url: '/api/reading/chapter',
        method: 'get',
        params: { readingBookId, readingChapterId },
    });
};

export const addReadingChapter = ({ readingBookId, title, content }:{ readingBookId: string; title: string; content: string }) => {
    return request({
        url: '/api/reading/chapters',
        method: 'post',
        data: { readingBookId, title, content },
    });
};

export const updateReadingChapter = ({ readingBookId, readingChapterId, title, content }: UpdateReadingChapterType & { readingBookId: string; readingChapterId: string }) => {
    return request({
        url: '/api/reading/chapter',
        method: 'put',
        data: { readingBookId, readingChapterId, title, content },
    });
};

export const deleteReadingChapter = ({ readingBookId, readingChapterId }:{ readingBookId: string; readingChapterId: string }) => {
    return request({
        url: '/api/reading/chapter',
        method: 'delete',
        data: { readingBookId, readingChapterId },
    });
};

/**
 * Deep-reading annotations
 */

export const getReadingAnnotations = (readingBookId: string, readingChapterId: string) => {
    return request({
        url: '/api/reading/annotation',
        method: 'get',
        params: { readingBookId, readingChapterId },
    });
};

export const addReadingAnnotation = (data: AddReadingAnnotationType) => {
    return request({
        url: '/api/reading/annotation',
        method: 'post',
        data,
    });
};

export const updateReadingAnnotation = ({ annotationId, color, note }:{
    annotationId: string; color?: string; note?: string
}) => {
    return request({
        url: '/api/reading/annotation',
        method: 'put',
        data: { annotationId, color, note },
    });
};

export const deleteReadingAnnotation = (annotationId: string) => {
    return request({
        url: '/api/reading/annotation',
        method: 'delete',
        params: { annotationId },
    });
};
