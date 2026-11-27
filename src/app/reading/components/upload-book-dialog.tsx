"use client"
import { useEffect, useRef, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import { addReadingBook, uploadReadingBookCover, setReadingBookCoverUrl } from '@/request/reading'
import { countWords, parseBookText, titleFromFileName } from '@/utils/reading'
import type { ParsedChapterType, ReadingBookType } from '@/type/reading'
import { toast } from 'sonner'

interface PropType {
    dialogVisible: boolean
    callbackData: (book: ReadingBookType) => void
    handleDialogVisible: (value: boolean) => void
}

const MAX_FILE_SIZE = 5 * 1024 * 1024
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_COVER_SIZE = 2 * 1024 * 1024

export default function UploadBookDialog({ dialogVisible, callbackData, handleDialogVisible }: PropType) {
    const [bookName, setBookName] = useState('')
    const [bookDesc, setBookDesc] = useState('')
    const [fileName, setFileName] = useState('')
    const [chapters, setChapters] = useState<ParsedChapterType[]>([])
    const [coverFile, setCoverFile] = useState<File | null>(null)
    const [coverPreview, setCoverPreview] = useState('')
    const [coverUrlInput, setCoverUrlInput] = useState('')
    const [coverUrlBroken, setCoverUrlBroken] = useState(false)
    const [coverDragging, setCoverDragging] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const inputRef = useRef<HTMLInputElement | null>(null)
    const coverInputRef = useRef<HTMLInputElement | null>(null)

    useEffect(() => {
        if (dialogVisible) {
            setBookName('')
            setBookDesc('')
            setFileName('')
            setChapters([])
            setCoverFile(null)
            setCoverDragging(false)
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
    }, [dialogVisible])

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
        event.dataTransfer.dropEffect = 'copy'
        setCoverDragging(true)
    }

    const handleCoverDragLeave = (event: React.DragEvent) => {
        // ignore bubbling from children so the highlight does not flicker
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        setCoverDragging(false)
    }

    const handleCoverDrop = (event: React.DragEvent) => {
        event.preventDefault()
        setCoverDragging(false)
        const file = event.dataTransfer.files?.[0]
        if (file) applyCoverFile(file)
    }

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        if (!file) return
        const ext = file.name.split('.').pop()?.toLowerCase()
        if (ext !== 'txt' && ext !== 'md') {
            toast.error($t('reading.unsupported_file'))
            return
        }
        if (file.size > MAX_FILE_SIZE) {
            toast.error($t('reading.file_too_large'))
            return
        }
        try {
            const text = await file.text()
            const fallbackTitle = titleFromFileName(file.name)
            const parsed = parseBookText(text, fallbackTitle)
            if (!parsed.length) {
                toast.error($t('reading.upload_empty'))
                return
            }
            setChapters(parsed)
            setFileName(file.name)
            setBookName(pre => pre || fallbackTitle)
        } catch (error) {
            toast.error($t('reading.upload_failed'))
        } finally {
            if (inputRef.current) inputRef.current.value = ''
        }
    }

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

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault()
        if (!bookName.trim() || submitting) return
        setSubmitting(true)
        addReadingBook({ bookName: bookName.trim(), bookDesc: bookDesc.trim(), chapters }).then(async (res: any) => {
            const book: ReadingBookType = res?.payload
            if (!book?.readingBookId) return
            callbackData(await attachCover(book))
            handleDialogVisible(false)
        }).catch(() => {
            toast.error($t('reading.create_failed'))
        }).finally(() => {
            setSubmitting(false)
        })
    }

    return (
        <Dialog open={dialogVisible} onOpenChange={(value) => handleDialogVisible(value)}>
            <DialogContent className='max-w-[90%] sm:max-w-[640px]'>
                <DialogTitle>{$t('reading.add_book')}</DialogTitle>
                <DialogDescription className='text-sm text-app-fg-muted'>{$t('reading.add_book_desc')}</DialogDescription>
                <form onSubmit={handleSubmit}>
                    <div className='mt-[20px]'>
                        <input
                            ref={inputRef}
                            type='file'
                            accept='.txt,.md,text/plain,text/markdown'
                            className='hidden'
                            onChange={handleFileChange}
                        />
                        {chapters.length === 0 ?
                            <div
                                onClick={() => inputRef.current?.click()}
                                className='group bg-surface/50 border-2 border-dashed border-app-border rounded-xl flex flex-col items-center justify-center p-8 text-center hover:bg-accent-soft/20 hover:border-[#2EB7A3] transition-all cursor-pointer'
                            >
                                <div className='w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center mb-4 group-hover:scale-110 transition-transform'>
                                    <SvgIcon width={32} height={32} name='upload' color='#2EB7A3'></SvgIcon>
                                </div>
                                <h3 className='text-headline-lg font-headline-lg text-on-surface mb-2'>{$t('reading.select_file')}</h3>
                                <p className='text-on-surface-variant text-label-md font-label-md'>{$t('reading.file_hint')}</p>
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
                        {chapters.length === 0 &&
                            <p className='mt-2 text-center text-xs text-app-fg-muted'>{$t('reading.empty_book_hint')}</p>
                        }
                    </div>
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
                    <div className='flex justify-end mt-[20px]'>
                        <Button onClick={() => handleDialogVisible(false)} type='button'>{$t('common.close')}</Button>
                        <Button className='ml-[20px]' disabled={!bookName.trim() || submitting} type='submit'>
                            {$t('common.save')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
