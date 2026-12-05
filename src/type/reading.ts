export interface ReadingFileType {
    fileId: string;
    fileName: string;
    contentType: string;
    size: number;
    upload: number;
}

export interface ReadingBookType {
    readingBookId: string;
    bookName: string;
    bookDesc: string;
    totalChapters: number;
    totalWords: number;
    file?: ReadingFileType;
    hasCover?: boolean;
    coverUrl?: string;
    coverUpdate?: number;
    createTime: number;
    update: number;
}

export interface ReadingChapterType {
    readingBookId: string;
    readingChapterId: string;
    title: string;
    order: number;
    wordCount: number;
    excerpt?: string;
    createTime: number;
    update: number;
}

export interface ReadingChapterDetailType extends ReadingChapterType {
    content: string;
}

export type AddReadingBookType = {
    bookName: string;
    bookDesc?: string;
    chapters: ParsedChapterType[];
    file?: ReadingFileType;
}

export type UpdateReadingBookType = {
    readingBookId: string;
    bookName?: string;
    bookDesc?: string;
}

export type AddReadingChapterType = {
    readingBookId: string;
    title: string;
    content: string;
}

export type UpdateReadingChapterType = {
    readingChapterId: string;
    title?: string;
    content?: string;
}

export type ParsedChapterType = {
    title: string;
    content: string;
}
