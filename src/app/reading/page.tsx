"use client";
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import SvgIcon from '@/icons/svg-icon';
import { $t } from '@/utils/index';
import {
    getReadingBooks,
    deleteReadingBook,
    deleteReadingBookList,
    uploadReadingBookCover,
    resolveReadingBookCover,
    getReadingBookFileUrl,
} from '@/request/reading';
import type { ReadingBookType } from '@/type/reading';
import UploadBookDialog from './components/upload-book-dialog';
import CoverUrlDialog from './components/cover-url-dialog';
import AlertDialogTemplate from '@/components/alert-dialog-template';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// cycling gradients so books without a cover still look distinct on the shelf
const BOOK_COVERS = [
    'from-[#3498DB] to-[#21618C]',
    'from-[#6366F1] to-[#4338CA]',
    'from-[#1ABC9C] to-[#0E8C74]',
    'from-[#8E6B4F] to-[#5D4433]',
    'from-[#5D6D7E] to-[#2C3E50]',
    'from-[#9B59B6] to-[#6C3483]',
]

const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_COVER_SIZE = 2 * 1024 * 1024

const formatDate = (ts?: number) => {
    if (!ts) return ''
    const d = new Date(ts)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Page() {
    const router = useRouter()
    const [page, setPage] = useState(1)
    const [bookVisible, setBookVisible] = useState(false)
    const [uploadMode, setUploadMode] = useState<'custom' | 'file'>('custom')
    const [uploadMenuOpen, setUploadMenuOpen] = useState(false)
    const [bookList, setBookList] = useState<ReadingBookType[]>([])
    const [selectedBookIds, setSelectedBookIds] = useState<string[]>([])
    const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([])
    const [isEditState, setIsEditState] = useState(false)
    const [loading, setLoading] = useState(true)
    const [coverTargetId, setCoverTargetId] = useState('')
    const [coverUrlBook, setCoverUrlBook] = useState<ReadingBookType | null>(null)
    const [dragBookId, setDragBookId] = useState('')
    const coverInputRef = useRef<HTMLInputElement | null>(null)

    const getBookList = () => {
        getReadingBooks({ limit: 0, page }).then((res: any) => {
            setBookList(res?.payload || [])
        }).catch(() => {

        }).finally(() => {
            setLoading(false)
        })
    }

    useEffect(() => {
        getBookList()
    }, [])

    const addBookCallBack = (book: ReadingBookType) => {
        if (!book?.readingBookId) return
        setBookList(pre => [book, ...pre])
    }

    const openBook = (book: ReadingBookType) => {
        const isPdf = (book.file?.contentType || '').includes('pdf') || /\.pdf$/i.test(book.file?.fileName || '')
        if (isPdf) {
            window.open(getReadingBookFileUrl(book.readingBookId), '_blank', 'noopener,noreferrer')
            return
        }
        router.push(`/reading/${book.readingBookId}`)
    }

    const openUpload = (mode: 'custom' | 'file') => {
        setUploadMode(mode)
        setUploadMenuOpen(false)
        setBookVisible(true)
    }

    const pickCover = (readingBookId: string) => {
        setCoverTargetId(readingBookId)
        coverInputRef.current?.click()
    }
    const uploadCover = async (readingBookId: string, file: File) => {
        if (!COVER_TYPES.includes(file.type)) {
            toast.error($t('reading.cover_type'))
            return
        }
        if (file.size > MAX_COVER_SIZE) {
            toast.error($t('reading.cover_too_large'))
            return
        }
        try {
            const res: any = await uploadReadingBookCover({ readingBookId, file })
            const coverUpdate = res?.payload?.coverUpdate
            setBookList(pre => pre.map(book => book.readingBookId === readingBookId
                ? { ...book, hasCover: true, coverUrl: undefined, coverUpdate }
                : book))
            toast.success($t('reading.cover_success'))
        } catch (error) {
            toast.error($t('reading.cover_failed'))
        }
    }
    const handleCoverUrlSaved = (readingBookId: string, coverUrl: string, coverUpdate?: number) => {
        setBookList(pre => pre.map(book => book.readingBookId === readingBookId
            ? { ...book, hasCover: true, coverUrl, coverUpdate }
            : book))
    }
    const handleCoverChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        const readingBookId = coverTargetId
        event.target.value = ''
        setCoverTargetId('')
        if (!file || !readingBookId) return
        await uploadCover(readingBookId, file)
    }
    // drop an image anywhere on a book row to set it as the cover
    const handleRowDragOver = (event: React.DragEvent, readingBookId: string) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDragBookId(pre => pre === readingBookId ? pre : readingBookId)
    }
    const handleRowDragLeave = (event: React.DragEvent, readingBookId: string) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        setDragBookId(pre => pre === readingBookId ? '' : pre)
    }
    const handleRowDrop = (event: React.DragEvent, readingBookId: string) => {
        event.preventDefault()
        event.stopPropagation()
        setDragBookId('')
        const file = event.dataTransfer.files?.[0]
        if (file) uploadCover(readingBookId, file)
    }

    const handleSelectBook = (readingBookId: string, checked: boolean) => {
        setSelectedBookIds(pre => checked ? [...pre, readingBookId] : pre.filter(id => id !== readingBookId))
    }
    const allBooksSelected = bookList.length > 0 && selectedBookIds.length === bookList.length
    const handleSelectAllBooks = (checked: boolean) => {
        setSelectedBookIds(checked ? bookList.map(book => book.readingBookId) : [])
    }
    const toggleEditState = () => {
        setIsEditState(pre => {
            if (pre) setSelectedBookIds([])
            return !pre
        })
    }
    const handleDeleteBook = (readingBookId: string) => {
        if (!readingBookId) return
        setPendingDeleteIds([readingBookId])
    }
    const handleDeleteSelected = () => {
        if (!selectedBookIds.length) return
        setPendingDeleteIds(selectedBookIds)
    }
    const confirmDeleteBook = () => {
        const ids = pendingDeleteIds
        if (!ids.length) return
        const req = ids.length === 1
            ? deleteReadingBook({ readingBookId: ids[0] })
            : deleteReadingBookList({ readingBookIdList: ids })
        req.then(() => {
            setBookList(pre => pre.filter(book => !ids.includes(book.readingBookId)))
            setSelectedBookIds(pre => pre.filter(id => !ids.includes(id)))
        }).catch(() => {

        }).finally(() => {
            setPendingDeleteIds([])
        })
    }

    return (
        <>
            <div className='flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4'>
                <div className='flex items-center gap-4'>
                    <div className='shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3498DB] to-[#21618C] shadow-lg shadow-[#3498DB]/30 flex items-center justify-center'>
                        <SvgIcon width={24} height={24} name='reading' color='#fff'></SvgIcon>
                    </div>
                    <div className='min-w-0'>
                        <h3 className='font-headline-lg font-bold text-xl text-on-surface'>{$t('reading')}</h3>
                        <p className='text-sm text-app-fg-muted mt-0.5 max-w-xl'>{$t('reading_practice.header_desc')}</p>
                    </div>
                </div>
                <div className='flex items-center gap-3 shrink-0'>
                    {bookList.length > 0 &&
                        <div onClick={toggleEditState} className='flex items-center cursor-pointer bg-surface border border-[#3498DB]/50 text-[#21618C] rounded-xl h-fit py-[8px] px-4 text-sm font-medium shadow-sm hover:bg-[#EAF3FB] hover:border-[#3498DB] active:scale-95 transition-all'>
                            <SvgIcon width={18} height={18} name='edit' color='#21618C'></SvgIcon>
                            <span className='ml-2'>{isEditState ? $t('complete_btn') : $t('edit_btn')}</span>
                        </div>
                    }
                    <Popover open={uploadMenuOpen} onOpenChange={setUploadMenuOpen}>
                        <PopoverTrigger asChild>
                            <div className='flex items-center cursor-pointer bg-gradient-to-r from-[#3498DB] to-[#21618C] rounded-xl text-[#fff] h-fit py-[9px] px-4 text-sm font-medium shadow-md shadow-[#3498DB]/30 hover:shadow-lg hover:brightness-105 active:scale-95 transition-all'>
                                <SvgIcon width={18} height={18} name='addFile' color='#fff'></SvgIcon>
                                <span className='ml-2'>{$t('reading.add_book')}</span>
                            </div>
                        </PopoverTrigger>
                        <PopoverContent align='end' className='w-fit py-[6px] px-0'>
                            <ul className='min-w-[210px]'>
                                <li
                                    className='cursor-pointer px-[12px] py-2 hover:bg-surface-muted rounded-md'
                                    onClick={() => openUpload('custom')}
                                >
                                    <div className='text-sm font-medium text-app-fg'>{$t('reading.upload.custom')}</div>
                                    <div className='mt-0.5 text-xs text-app-fg-muted'>{$t('reading.upload.custom_desc')}</div>
                                </li>
                                <li
                                    className='cursor-pointer px-[12px] py-2 hover:bg-surface-muted rounded-md'
                                    onClick={() => openUpload('file')}
                                >
                                    <div className='text-sm font-medium text-app-fg'>{$t('reading.upload.files')}</div>
                                    <div className='mt-0.5 text-xs text-app-fg-muted'>{$t('reading.upload.files_desc')}</div>
                                </li>
                            </ul>
                        </PopoverContent>
                    </Popover>
                </div>
            </div>
            {isEditState && bookList.length > 0 &&
                <div className='mt-4 flex items-center justify-between'>
                    <label className='flex items-center gap-2 cursor-pointer select-none' onClick={(e) => e.preventDefault()}>
                        <Checkbox checked={allBooksSelected} onCheckedChange={(checked) => handleSelectAllBooks(checked === true)} />
                        <span className='text-sm text-app-fg-muted'>{$t('select_all')}</span>
                    </label>
                    <Button disabled={!selectedBookIds.length} onClick={handleDeleteSelected} className='bg-red-500 hover:bg-red-600 text-white'>
                        {$t('delete_btn')}{selectedBookIds.length ? ` (${selectedBookIds.length})` : ''}
                    </Button>
                </div>
            }
            <div className='mt-6 h-full'>
                <input
                    ref={coverInputRef}
                    type='file'
                    accept='image/jpeg,image/png,image/webp,image/gif'
                    className='hidden'
                    onChange={handleCoverChange}
                />
                {bookList.length ?
                    <ul className='flex flex-col gap-5 pb-8'>
                        {bookList.map((book, index) => {
                            const coverSrc = resolveReadingBookCover(book)
                            return (
                            <li
                                key={book.readingBookId}
                                onClick={() => openBook(book)}
                                onDragOver={(e) => handleRowDragOver(e, book.readingBookId)}
                                onDragLeave={(e) => handleRowDragLeave(e, book.readingBookId)}
                                onDrop={(e) => handleRowDrop(e, book.readingBookId)}
                            >
                                <div className={`group relative flex gap-5 sm:gap-6 rounded-2xl border bg-surface p-5 sm:p-6 shadow-[0_2px_10px_rgba(29,43,41,0.04)] cursor-pointer transition-all duration-300 ${dragBookId === book.readingBookId ? 'border-[#3498DB] shadow-[0_12px_28px_rgba(52,152,219,0.24)] -translate-y-0.5' : 'border-app-border hover:-translate-y-0.5 hover:border-[#3498DB]/40 hover:shadow-[0_12px_28px_rgba(52,152,219,0.14)]'}`}>
                                    {/* cover: uploaded image or a generated one */}
                                    <div className={`shrink-0 relative w-[112px] h-[152px] rounded-lg overflow-hidden shadow-md bg-gradient-to-br ${BOOK_COVERS[index % BOOK_COVERS.length]} text-white`}>
                                        {coverSrc ?
                                            <img
                                                src={coverSrc}
                                                alt={book.bookName}
                                                className='w-full h-full object-cover'
                                            />
                                            :
                                            <div className='relative h-full w-full p-3 pl-4 flex flex-col justify-between'>
                                                <div className='absolute left-0 top-0 h-full w-[6px] bg-black/20 border-r border-white/25'></div>
                                                <span className='text-[9px] tracking-[0.18em] uppercase font-bold text-white/80'>{$t('reading')}</span>
                                                <span className='absolute -right-2 -bottom-4 text-[64px] leading-none font-black text-white/10 select-none pointer-events-none'>
                                                    {book.bookName?.charAt(0)?.toUpperCase()}
                                                </span>
                                                <span className='relative text-xs font-semibold leading-snug line-clamp-3'>{book.bookName}</span>
                                            </div>
                                        }
                                        {dragBookId === book.readingBookId &&
                                            <div className='absolute inset-0 bg-[#21618C]/70 flex items-center justify-center p-2 text-center'>
                                                <span className='text-[11px] font-semibold leading-tight text-white'>{$t('reading.cover_drop_hint')}</span>
                                            </div>
                                        }
                                    </div>
                                    <div className='min-w-0 flex-1 flex flex-col'>
                                        <div className='flex items-start justify-between gap-3'>
                                            <div className='min-w-0'>
                                                <h3 className='text-xl sm:text-2xl font-bold leading-snug text-on-surface truncate'>{book.bookName}</h3>
                                                <p className='mt-1 text-sm italic text-app-fg-muted truncate'>
                                                    {!!book.update && <span>{$t('reading.updated_at')} {formatDate(book.update)}</span>}
                                                </p>
                                            </div>
                                            <div className='flex items-center gap-2 shrink-0'>
                                                {isEditState &&
                                                    <span onClick={(e) => e.stopPropagation()}>
                                                        <Checkbox
                                                            checked={selectedBookIds.includes(book.readingBookId)}
                                                            onCheckedChange={(checked) => handleSelectBook(book.readingBookId, checked === true)} />
                                                    </span>
                                                }
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <Popover>
                                                        <PopoverTrigger asChild>
                                                            <span className='flex justify-center items-center cursor-pointer p-[5px] text-app-fg-muted hover:bg-surface-muted rounded-[6px] opacity-0 group-hover:opacity-100 transition-all'>
                                                                <SvgIcon name='more' />
                                                            </span>
                                                        </PopoverTrigger>
                                                        <PopoverContent className='w-fit py-[6px] px-0'>
                                                            <ul>
                                                                <li className='cursor-pointer px-[10px] py-1 text-app-fg hover:bg-surface-muted'
                                                                    onClick={() => pickCover(book.readingBookId)}>{$t('reading.change_cover')}</li>
                                                                <li className='cursor-pointer px-[10px] py-1 text-app-fg hover:bg-surface-muted'
                                                                    onClick={() => setCoverUrlBook(book)}>{$t('reading.use_cover_url')}</li>
                                                                <li className='cursor-pointer px-[10px] py-1 text-red-500 hover:bg-red-500 hover:text-[#fff]'
                                                                    onClick={() => handleDeleteBook(book.readingBookId)}>{$t('delete_btn')}</li>
                                                            </ul>
                                                        </PopoverContent>
                                                    </Popover>
                                                </div>
                                            </div>
                                        </div>
                                        <div className='mt-3 border-t border-dashed border-app-border'></div>
                                        <p className='mt-3 text-[15px] leading-7 text-app-fg-muted line-clamp-2'>{book.bookDesc || $t('reading.empty_book_desc')}</p>
                                        <div className='mt-auto pt-3 flex items-center justify-end gap-5 text-sm text-app-fg-muted'>
                                            <span>{$t('reading.chapter_unit')}：{book.totalChapters}</span>
                                            <span>{$t('reading.word_unit')}：{book.totalWords}</span>
                                        </div>
                                    </div>
                                </div>
                            </li>
                            )
                        })}
                    </ul>
                    :
                    !loading &&
                    <div onClick={() => openUpload('custom')} className="group mt-[65px] bg-surface/50 border-2 border-dashed border-app-border rounded-xl flex flex-col items-center justify-center p-8 text-center hover:bg-accent-soft/20 hover:border-[#2EB7A3] transition-all cursor-pointer">
                        <div className="w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                            <SvgIcon width={32} height={32} name='addFile' color='#2EB7A3'></SvgIcon>
                        </div>
                        <h3 className="text-headline-lg font-headline-lg text-on-surface mb-2">{$t('reading.empty_books')}</h3>
                        <p className="text-on-surface-variant text-label-md font-label-md">{$t('reading.empty_books_desc')}</p>
                    </div>
                }
            </div>
            <UploadBookDialog
                key={uploadMode}
                mode={uploadMode}
                dialogVisible={bookVisible}
                callbackData={addBookCallBack}
                handleDialogVisible={setBookVisible}>
            </UploadBookDialog>
            <CoverUrlDialog
                book={coverUrlBook}
                callbackData={handleCoverUrlSaved}
                handleDialogVisible={() => setCoverUrlBook(null)}>
            </CoverUrlDialog>
            <AlertDialogTemplate
                visible={!!pendingDeleteIds.length}
                alertTitle={pendingDeleteIds.length === 1 ? $t('reading.delete_book_title') : $t('common.default_alert_title')}
                alertDescription={pendingDeleteIds.length === 1 ? $t('reading.delete_book_desc') : $t('common.default_alert_description')}
                comfirmCallback={confirmDeleteBook}
                cancelCallback={() => setPendingDeleteIds([])}>
            </AlertDialogTemplate>
        </>
    )
}
