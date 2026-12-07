"use client"
import { useEffect, useMemo, useRef, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import {
    addReadingBook,
    uploadReadingBookCover,
    setReadingBookCoverUrl,
    uploadReadingFileChunk,
    getReadingUploadProgress,
    completeReadingUpload,
    cancelReadingUpload,
} from '@/request/reading'
import { countWords, parseBookText, titleFromFileName } from '@/utils/reading'
import { generatePdfCover } from '@/utils/reading-pdf'
import {
    CHUNK_SIZE,
    MAX_READING_FILE_SIZE,
    getFileKey,
    loadPendingUpload,
    savePendingUpload,
    clearPendingUpload,
    type PendingReadingUpload,
} from '@/utils/reading-upload'
import type { ParsedChapterType, ReadingBookType } from '@/type/reading'
import { toast } from 'sonner'

interface PropType {
    mode: 'custom' | 'file'
    dialogVisible: boolean
    callbackData: (book: ReadingBookType) => void
    handleDialogVisible: (value: boolean) => void
}

const MAX_FILE_SIZE = 5 * 1024 * 1024
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_COVER_SIZE = 2 * 1024 * 1024

export default function UploadBookDialog({ mode, dialogVisible, callbackData, handleDialogVisible }: PropType) {
    const [bookName, setBookName] = useState('')
    const [bookDesc, setBookDesc] = useState('')
    const [fileName, setFileName] = useState('')
    const [parsedChapters, setParsedChapters] = useState<ParsedChapterType[]>([])
    const [binaryFile, setBinaryFile] = useState<File | null>(null)
    const [customText, setCustomText] = useState('')
    const [uploadId, setUploadId] = useState('')
    const [uploadProgress, setUploadProgress] = useState(0)
    const [uploading, setUploading] = useState(false)
    const [paused, setPaused] = useState(false)
    const [pendingUpload, setPendingUpload] = useState<PendingReadingUpload | null>(null)
    const [coverFile, setCoverFile] = useState<File | null>(null)
    const [coverPreview, setCoverPreview] = useState('')
    const [coverUrlInput, setCoverUrlInput] = useState('')
    const [coverUrlBroken, setCoverUrlBroken] = useState(false)
    const [coverDragging, setCoverDragging] = useState(false)
    const [fileDragging, setFileDragging] = useState(false)
    const [activeMode, setActiveMode] = useState<'custom' | 'file'>(mode)
    const [submitting, setSubmitting] = useState(false)
    const inputRef = useRef<HTMLInputElement | null>(null)
    const coverInputRef = useRef<HTMLInputElement | null>(null)
    const uploadAbortRef = useRef<AbortController | null>(null)

    useEffect(() => {
        if (!dialogVisible) {
            // closing the dialog pauses an in-flight upload; chunks stay on the server
            if (uploadAbortRef.current) uploadAbortRef.current.abort()
            return
        }
        if (dialogVisible) {
            setPendingUpload(loadPendingUpload())
            setBookName('')
            setBookDesc('')
            setFileName('')
            setParsedChapters([])
            setBinaryFile(null)
            setCustomText('')
            setUploadId('')
            setUploadProgress(0)
            setUploading(false)
            setPaused(false)
            setCoverFile(null)
            setCoverDragging(false)
            setFileDragging(false)
            setActiveMode(mode)
            setCoverUrlInput('')
            setCoverUrlBroken(false)
            setCoverPreview(pre => {
                if (pre) URL.revokeObjectURL(pre)
                return ''
            })
            setSubmitting(false)
            if (inputRef.current) inputRef.current.value = ''
            if (coverInputRef.current) coverInputRef.current.value = ''
        }
    }, [dialogVisible, mode])

    // shared by the file picker and drag & drop
    const applyCoverFile = (file: File) => {
        if (!COVER_TYPES.includes(file.type)) {
            toast.error($t('reading.cover_type'))
            return
        }
        if (file.size > MAX_COVER_SIZE) {
            toast.error($t('reading.cover_too_large'))
            return
        }
        setCoverPreview(pre => {
            if (pre) URL.revokeObjectURL(pre)
            return URL.createObjectURL(file)
        })
        setCoverFile(file)
        // a chosen file wins over a pasted url
        setCoverUrlInput('')
    }

    const handleCoverUrlChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const value = event.target.value
        setCoverUrlInput(value)
        setCoverUrlBroken(false)
        if (value.trim()) {
            setCoverPreview(pre => {
                if (pre) URL.revokeObjectURL(pre)
                return ''
            })
            setCoverFile(null)
        }
    }

    const handleCoverChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        if (!file) return
        applyCoverFile(file)
        event.target.value = ''
    }

    const handleCoverDragOver = (event: React.DragEvent) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'copy'
        setCoverDragging(true)
    }

    const handleCoverDragLeave = (event: React.DragEvent) => {
        // ignore bubbling from children so the highlight does not flicker
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        event.stopPropagation()
        setCoverDragging(false)
    }

    const handleCoverDrop = (event: React.DragEvent) => {
        event.preventDefault()
        event.stopPropagation()
        setCoverDragging(false)
        const file = event.dataTransfer.files?.[0]
        if (file) applyCoverFile(file)
    }

    // the whole dialog accepts a dropped book file, not just the small select box
    const handleDialogDragOver = (event: React.DragEvent) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setFileDragging(true)
    }

    const handleDialogDragLeave = (event: React.DragEvent) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        setFileDragging(false)
    }

    const handleDialogDrop = (event: React.DragEvent) => {
        event.preventDefault()
        setFileDragging(false)
        const files = event.dataTransfer.files
        if (!files?.length) return
        if (activeMode !== 'file') setActiveMode('file')
        if (files.length > 1) toast.info($t('reading.file_drop_multi'))
        void handleSelectedFile(files[0])
    }

    // shared by the file picker and drag & drop
    const handleSelectedFile = async (file: File) => {
        const ext = file.name.split('.').pop()?.toLowerCase()
        const fallbackTitle = titleFromFileName(file.name)

        // .txt / .md keep the original behaviour: parse into chapters locally
        if (ext === 'txt' || ext === 'md') {
            if (file.size > MAX_FILE_SIZE) {
                toast.error($t('reading.file_too_large'))
                return
            }
            if (pendingUpload?.uploadId) {
                cancelReadingUpload({ uploadId: pendingUpload.uploadId }).catch(() => undefined)
            }
            clearPendingUpload()
            setPendingUpload(null)
            setUploadId('')
            setUploadProgress(0)
            setPaused(false)
            try {
                const text = await file.text()
                const parsed = parseBookText(text, fallbackTitle)
                if (!parsed.length) {
                    toast.error($t('reading.upload_empty'))
                    return
                }
                setParsedChapters(parsed)
                setBinaryFile(null)
                setFileName(file.name)
                setBookName(pre => pre || fallbackTitle)
            } catch (error) {
                toast.error($t('reading.upload_failed'))
            } finally {
                if (inputRef.current) inputRef.current.value = ''
            }
            return
        }

        // every other file (PDF etc.) is uploaded in chunks, so it can be resumed
        if (file.size > MAX_READING_FILE_SIZE) {
            toast.error($t('reading.binary_too_large'))
            return
        }
        const pending = loadPendingUpload()
        const sameFile = !!pending && getFileKey({
            name: pending.fileName,
            size: pending.size,
            lastModified: pending.lastModified,
        }) === getFileKey(file)
        const newUploadId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`
        const record: PendingReadingUpload = {
            uploadId: sameFile && pending ? pending.uploadId : newUploadId,
            fileName: file.name,
            size: file.size,
            lastModified: file.lastModified,
            bookName: sameFile && pending ? pending.bookName : fallbackTitle,
            bookDesc: sameFile && pending ? pending.bookDesc : '',
        }
        savePendingUpload(record)
        setPendingUpload(record)
        setUploadId(record.uploadId)
        setUploadProgress(0)
        setPaused(false)
        setBinaryFile(file)
        setParsedChapters([])
        setFileName(file.name)
        setBookName(pre => pre || record.bookName)
        setBookDesc(pre => pre || record.bookDesc)
        if (inputRef.current) inputRef.current.value = ''
        if (ext === 'pdf' || (file.type || '').includes('pdf')) {
            const generated = await generatePdfCover(file, file.name)
            if (generated) applyCoverFile(generated)
        }
    }

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        if (inputRef.current) inputRef.current.value = ''
        if (file) void handleSelectedFile(file)
    }

    const handleCustomTextChange = (value: string) => {
        if (new TextEncoder().encode(value).length > MAX_FILE_SIZE) {
            toast.error($t('reading.custom_too_large'))
            return
        }
        setCustomText(value)
    }

    const chapters = useMemo(() => {
        if (activeMode === 'custom') {
            return parseBookText(customText, bookName.trim() || $t('reading.book.name'))
        }
        return parsedChapters
    }, [activeMode, customText, bookName, parsedChapters])

    const totalWords = chapters.reduce((sum, chapter) => sum + countWords(chapter.content), 0)

    // the book must exist first, so the cover is attached right after creation
    const attachCover = async (book: ReadingBookType) => {
        if (coverFile) {
            try {
                const coverRes: any = await uploadReadingBookCover({ readingBookId: book.readingBookId, file: coverFile })
                return { ...book, hasCover: true, coverUpdate: coverRes?.payload?.coverUpdate }
            } catch (error) {
                toast.error($t('reading.cover_failed'))
                return book
            }
        }
        const coverUrl = coverUrlInput.trim()
        if (coverUrl) {
            try {
                const coverRes: any = await setReadingBookCoverUrl({ readingBookId: book.readingBookId, coverUrl })
                return { ...book, hasCover: true, coverUrl, coverUpdate: coverRes?.payload?.coverUpdate }
            } catch (error) {
                toast.error($t('reading.cover_failed'))
                return book
            }
        }
        return book
    }

    // upload chunks sequentially; already-saved chunks are skipped on resume
    const runUpload = async () => {
        if (!binaryFile || !uploadId || uploading) return
        setUploading(true)
        setPaused(false)
        const controller = new AbortController()
        uploadAbortRef.current = controller
        try {
            const progressRes: any = await getReadingUploadProgress({ uploadId })
            const uploaded = new Set<number>(progressRes?.payload?.uploaded || [])
            const total = Math.ceil(binaryFile.size / CHUNK_SIZE)
            setUploadProgress(Math.round(uploaded.size / total * 100))
            for (let index = 0; index < total; index++) {
                if (uploaded.has(index)) continue
                if (controller.signal.aborted) return
                const start = index * CHUNK_SIZE
                const chunk = binaryFile.slice(start, Math.min(start + CHUNK_SIZE, binaryFile.size))
                await uploadReadingFileChunk({ uploadId, index, total, file: binaryFile, chunk, signal: controller.signal })
                uploaded.add(index)
                setUploadProgress(Math.round(uploaded.size / total * 100))
            }
            if (controller.signal.aborted) return
            const res: any = await completeReadingUpload({
                uploadId,
                bookName: bookName.trim(),
                bookDesc: bookDesc.trim(),
            })
            const book: ReadingBookType = res?.payload
            if (!book?.readingBookId) throw new Error('Missing readingBookId')
            callbackData(await attachCover(book))
            clearPendingUpload()
            setPendingUpload(null)
            handleDialogVisible(false)
        } catch (error) {
            if (controller.signal.aborted) return
            toast.error($t('reading.upload_failed'))
            setPaused(true)
        } finally {
            uploadAbortRef.current = null
            setUploading(false)
        }
    }

    const pauseUpload = () => {
        uploadAbortRef.current?.abort()
        uploadAbortRef.current = null
        setUploading(false)
        setPaused(true)
    }

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!bookName.trim() || submitting || uploading) return
        if (activeMode === 'file' && binaryFile) {
            const record: PendingReadingUpload = {
                uploadId,
                fileName: binaryFile.name,
                size: binaryFile.size,
                lastModified: binaryFile.lastModified,
                bookName: bookName.trim(),
                bookDesc: bookDesc.trim(),
            }
            savePendingUpload(record)
            setPendingUpload(record)
            await runUpload()
            return
        }
        setSubmitting(true)
        try {
            const res: any = await addReadingBook({ bookName: bookName.trim(), bookDesc: bookDesc.trim(), chapters })
            const book: ReadingBookType = res?.payload
            if (!book?.readingBookId) throw new Error('Missing readingBookId')
            callbackData(await attachCover(book))
            handleDialogVisible(false)
        } catch (error) {
            toast.error($t('reading.create_failed'))
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog open={dialogVisible} onOpenChange={(value) => handleDialogVisible(value)}>
            <DialogContent
                className={`max-w-[90%] sm:max-w-[640px] h-[90%] overflow-y-auto ${fileDragging ? 'ring-2 ring-[#2EB7A3] ring-offset-2' : ''}`}
                onDragOver={handleDialogDragOver}
                onDragLeave={handleDialogDragLeave}
                onDrop={handleDialogDrop}
            >
                <DialogTitle>{$t('reading.add_book')}</DialogTitle>
                <DialogDescription className='text-sm text-app-fg-muted'>{$t('reading.add_book_desc')}</DialogDescription>
                <form onSubmit={handleSubmit}>
                    <div className='grid grid-cols-2 gap-1 mt-4 rounded-xl bg-surface-muted/50 p-1'>
                        <button
                            type='button'
                            aria-pressed={activeMode === 'custom'}
                            onClick={() => setActiveMode('custom')}
                            className={`rounded-lg py-2 text-sm font-medium transition-all ${activeMode === 'custom' ? 'bg-surface text-accent-strong shadow-sm' : 'text-app-fg-muted hover:text-app-fg'}`}
                        >
                            {$t('reading.upload.custom')}
                        </button>
                        <button
                            type='button'
                            aria-pressed={activeMode === 'file'}
                            onClick={() => setActiveMode('file')}
                            className={`rounded-lg py-2 text-sm font-medium transition-all ${activeMode === 'file' ? 'bg-surface text-accent-strong shadow-sm' : 'text-app-fg-muted hover:text-app-fg'}`}
                        >
                            {$t('reading.upload.files')}
                        </button>
                    </div>
                    <div className='flex items-center mt-[15px]'>
                        <label className='shrink-0 text-sm text-app-fg'>{$t('reading.book.name')}</label>
                        <Input
                            value={bookName}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBookName(e.target.value)}
                            className='flex-1 ml-[15px]'
                            placeholder={$t('reading.book.name')}
                        />
                    </div>
                    <div className='flex items-center mt-[15px]'>
                        <label className='shrink-0 text-sm text-app-fg'>{$t('reading.book.desc')}</label>
                        <Input
                            value={bookDesc}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBookDesc(e.target.value)}
                            className='flex-1 ml-[15px]'
                            placeholder={$t('reading.book.desc')}
                        />
                    </div>
                    {activeMode === 'custom' ?
                        <div className='mt-[20px]'>
                            <label className='text-sm text-app-fg'>{$t('reading.custom.content')}</label>
                            <Textarea
                                value={customText}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => handleCustomTextChange(e.target.value)}
                                className='mt-2 min-h-[180px] resize-y'
                                placeholder={$t('reading.custom.content_ph')}
                            />
                            <p className='mt-2 text-xs text-app-fg-muted'>{$t('reading.custom.file_hint')}</p>
                            {customText.trim() &&
                                <div className='mt-3 flex items-center gap-4 text-xs text-app-fg-muted'>
                                    <span>{$t('reading.parsed_chapters')}: {chapters.length}</span>
                                    <span>{$t('reading.total_words')}: {totalWords}</span>
                                </div>
                            }
                        </div>
                        :
                        <div className='mt-[20px]'>
                            {pendingUpload && !binaryFile &&
                                <p className='mb-3 rounded-lg bg-accent-soft/30 px-3 py-2 text-xs text-app-fg-muted'>
                                    {$t('reading.upload.pending_hint')}：{pendingUpload.fileName}
                                </p>
                            }
                            <input
                                ref={inputRef}
                                type='file'
                                className='hidden'
                                onChange={handleFileChange}
                            />
                            {binaryFile ?
                                <div className='rounded-xl border border-app-border bg-surface-muted/50 p-4'>
                                    <div className='flex items-center justify-between gap-3'>
                                        <div className='flex items-center gap-2 min-w-0'>
                                            <SvgIcon width={18} height={18} name='reading' color='#0E8C74'></SvgIcon>
                                            <span className='text-sm text-app-fg truncate'>{fileName}</span>
                                        </div>
                                        <button
                                            type='button'
                                            onClick={() => inputRef.current?.click()}
                                            className='shrink-0 text-xs font-medium text-accent-strong hover:underline'
                                        >
                                            {$t('reading.change_file')}
                                        </button>
                                    </div>
                                    <p className='mt-2 text-xs text-app-fg-muted'>{$t('reading.binary.selected')}</p>
                                    {uploadId &&
                                        <div className='mt-3'>
                                            <div className='flex items-center justify-between text-xs text-app-fg-muted'>
                                                <span>
                                                    {uploading
                                                        ? $t('reading.upload.uploading')
                                                        : paused
                                                            ? $t('reading.upload.paused')
                                                            : $t('reading.upload.ready')}
                                                </span>
                                                <span>{uploadProgress}%</span>
                                            </div>
                                            <div className='mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted'>
                                                <div className='h-full bg-[#2EB7A3] transition-all' style={{ width: `${uploadProgress}%` }} />
                                            </div>
                                        </div>
                                    }
                                </div>
                                : chapters.length === 0 ?
                                    <div
                                        onClick={() => inputRef.current?.click()}
                                        className={`group relative bg-surface/50 border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-8 text-center transition-all cursor-pointer ${fileDragging ? 'border-[#2EB7A3] bg-accent-soft/40' : 'border-app-border hover:bg-accent-soft/20 hover:border-[#2EB7A3]'}`}
                                    >
                                        <div className='w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center mb-4 group-hover:scale-110 transition-transform'>
                                            <SvgIcon width={32} height={32} name='upload' color='#2EB7A3'></SvgIcon>
                                        </div>
                                        <h3 className='text-headline-lg font-headline-lg text-on-surface mb-2'>{$t('reading.select_file')}</h3>
                                        <p className='text-on-surface-variant text-label-md font-label-md'>{$t('reading.file_hint_all')}</p>
                                        <p className='mt-1 text-xs text-accent-strong'>{$t('reading.file_drag_tip')}</p>
                                        {fileDragging &&
                                            <div className='absolute inset-0 flex items-center justify-center rounded-xl bg-[#2EB7A3]/80 p-2'>
                                                <span className='text-sm font-semibold text-white'>{$t('reading.file_drop_hint')}</span>
                                            </div>
                                        }
                                    </div>
                                    :
                                    <div className='rounded-xl border border-app-border bg-surface-muted/50 p-4'>
                                        <div className='flex items-center justify-between gap-3'>
                                            <div className='flex items-center gap-2 min-w-0'>
                                                <SvgIcon width={18} height={18} name='reading' color='#0E8C74'></SvgIcon>
                                                <span className='text-sm text-app-fg truncate'>{fileName}</span>
                                            </div>
                                            <button
                                                type='button'
                                                onClick={() => inputRef.current?.click()}
                                                className='shrink-0 text-xs font-medium text-accent-strong hover:underline'
                                            >
                                                {$t('reading.change_file')}
                                            </button>
                                        </div>
                                        <div className='mt-2 flex items-center gap-3 text-xs text-app-fg-muted'>
                                            <span>{$t('reading.parsed_chapters')}: {chapters.length}</span>
                                            <span>{$t('reading.total_words')}: {totalWords}</span>
                                        </div>
                                        <ul className='mt-3 max-h-[180px] overflow-y-auto divide-y divide-app-border'>
                                            {chapters.map((chapter, index) => (
                                                <li key={`${chapter.title}-${index}`} className='flex items-center justify-between gap-3 py-1.5'>
                                                    <span className='text-[13px] text-app-fg truncate'>
                                                        <span className='text-app-fg-muted mr-2'>{index + 1}.</span>
                                                        {chapter.title}
                                                    </span>
                                                    <span className='shrink-0 text-[11px] text-app-fg-muted'>{countWords(chapter.content)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                            }
                            {!binaryFile && chapters.length === 0 &&
                                <p className='mt-2 text-center text-xs text-app-fg-muted'>{$t('reading.empty_book_hint')}</p>
                            }
                        </div>
                    }
                    <div className='flex items-center mt-[20px]'>
                        <label className='shrink-0 text-sm text-app-fg'>{$t('reading.book.cover')}</label>
                        <div
                            className='flex items-center gap-[15px] ml-[15px]'
                            onDragOver={handleCoverDragOver}
                            onDragLeave={handleCoverDragLeave}
                            onDrop={handleCoverDrop}
                        >
                            <input
                                ref={coverInputRef}
                                type='file'
                                accept='image/jpeg,image/png,image/webp,image/gif'
                                className='hidden'
                                onChange={handleCoverChange}
                            />
                            <div
                                onClick={() => coverInputRef.current?.click()}
                                className={`relative shrink-0 w-[72px] h-[98px] rounded-lg border-2 border-dashed flex items-center justify-center overflow-hidden cursor-pointer transition-all ${coverDragging ? 'border-[#2EB7A3] bg-accent-soft/50 scale-105' : 'border-app-border bg-surface-muted/50 hover:border-[#2EB7A3]'}`}
                            >
                                {(coverPreview || (coverUrlInput.trim() && !coverUrlBroken)) ?
                                    <img
                                        src={coverPreview || coverUrlInput.trim()}
                                        alt='cover'
                                        className='w-full h-full object-cover'
                                        onError={() => setCoverUrlBroken(true)}
                                    />
                                    :
                                    <SvgIcon width={22} height={22} name='upload' color='#2EB7A3'></SvgIcon>
                                }
                                {coverDragging &&
                                    <div className='absolute inset-0 bg-[#2EB7A3]/75 flex items-center justify-center p-1 text-center'>
                                        <span className='text-[10px] leading-tight font-semibold text-white'>{$t('reading.cover_drop_hint')}</span>
                                    </div>
                                }
                            </div>
                            <div className='min-w-0 flex flex-col gap-1'>
                                <button
                                    type='button'
                                    onClick={() => coverInputRef.current?.click()}
                                    className='w-fit text-xs font-medium text-accent-strong hover:underline'
                                >
                                    {coverPreview ? $t('reading.change_cover') : $t('reading.select_cover')}
                                </button>
                                <span className='text-xs text-app-fg-muted'>
                                    {coverDragging
                                        ? $t('reading.cover_drop_hint')
                                        : `${$t('reading.cover_hint')}，${$t('reading.cover_drag_tip')}`}
                                </span>
                            </div>
                        </div>
                    </div>
                    <div className='flex items-center mt-[15px]'>
                        <label className='shrink-0 text-sm text-app-fg'>{$t('reading.cover.by_url')}</label>
                        <Input
                            value={coverUrlInput}
                            onChange={handleCoverUrlChange}
                            className='flex-1 ml-[15px]'
                            placeholder={$t('reading.cover.url_ph')}
                        />
                    </div>
                    <DialogFooter className='position-absolute bottom-0 left-0 right-0 bg-surface/80 backdrop-blur-[2px] border-t border-app-border mt-[20px] py-[15px] px-[20px]'>
                        <div className='flex justify-end items-center gap-[20px] mt-[20px]'>
                            {activeMode === 'file' && binaryFile && uploadId && (uploading || (paused && uploadProgress < 100)) &&
                                <Button type='button' onClick={uploading ? pauseUpload : runUpload}>
                                    {uploading ? $t('reading.upload.pause') : $t('reading.upload.resume')}
                                </Button>
                            }
                            <Button onClick={() => handleDialogVisible(false)} type='button'>{$t('common.close')}</Button>
                            <Button disabled={!bookName.trim() || submitting || uploading} type='submit'>
                                {uploading ? $t('reading.upload.uploading') : $t('common.save')}
                            </Button>
                        </div>
                    </DialogFooter>
                    
                </form>
            </DialogContent>
        </Dialog>
    )
}
