export const CHUNK_SIZE = 2 * 1024 * 1024;
export const MAX_READING_FILE_SIZE = 100 * 1024 * 1024;

export interface PendingReadingUpload {
    uploadId: string;
    fileName: string;
    size: number;
    lastModified: number;
    bookName: string;
    bookDesc: string;
}

const STORAGE_KEY = 'reading-pending-upload';

export const getFileKey = (file: Pick<File, 'name' | 'size' | 'lastModified'>) =>
    `${file.name}|${file.size}|${file.lastModified}`;

export function savePendingUpload(upload: PendingReadingUpload) {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(upload));
    } catch {
        // storage can be unavailable in private mode; uploading still works
    }
}

export function loadPendingUpload(): PendingReadingUpload | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) as PendingReadingUpload : null;
    } catch {
        return null;
    }
}

export function clearPendingUpload() {
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
}
