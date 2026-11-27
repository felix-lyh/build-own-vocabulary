import request from './index';
import type { AddReadingBookType, UpdateReadingBookType, UpdateReadingChapterType } from '@/type/reading';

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
