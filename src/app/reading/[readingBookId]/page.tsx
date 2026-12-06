"use client"
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import HeaderBar from '@/components/header-bar'
import BackBtn from '@/components/back-btn'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import { getReadingBook, getReadingChapters, deleteReadingChapter, getReadingBookFileUrl, uploadReadingBookCover } from '@/request/reading'
import { generatePdfCover } from '@/utils/reading-pdf'
import { toast } from 'sonner'
import type { ReadingBookType, ReadingChapterType, ReadingChapterDetailType } from '@/type/reading'
import AddChapterDialog from '../components/add-chapter-dialog'

// cycling cover colors so chapters read like a shelf of books
const CHAPTER_COVERS = [
    'from-[#3498DB] to-[#21618C]',
    'from-[#1ABC9C] to-[#0E8C74]',
    'from-[#6366F1] to-[#4338CA]',
    'from-[#8E6B4F] to-[#5D4433]',
    'from-[#5D6D7E] to-[#2C3E50]',
    'from-[#9B59B6] to-[#6C3483]',
]

const formatDate = (ts?: number) => {
    if (!ts) return ''
    const d = new Date(ts)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
import { Checkbox } from '@/components/ui/checkbox'
import AlertDialogTemplate from '@/components/alert-dialog-template'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export default function Page() {
    const params = useParams()
    const router = useRouter()
    const readingBookId = params.readingBookId as string
    const [book, setBook] = useState<ReadingBookType | null>(null)
    const [chapterList, setChapterList] = useState<ReadingChapterType[]>([])
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([])
    const [isEditState, setIsEditState] = useState(false)
    const [chapterDialogVisible, setChapterDialogVisible] = useState(false)
    const [loading, setLoading] = useState(true)
    const [generatingCover, setGeneratingCover] = useState(false)

    const getDetail = () => {
        Promise.all([
            getReadingBook(readingBookId),
            getReadingChapters(readingBookId),
        ]).then(([bookRes, chapterRes]: any[]) => {
            setBook(bookRes?.payload || null)
            setChapterList(chapterRes?.payload || [])
        }).catch(() => {

        }).finally(() => {
            setLoading(false)
        })
    }

    useEffect(() => {
        setLoading(true)
        getDetail()
    }, [readingBookId])

    const makePdfCover = async () => {
        if (!book?.file) return
        setGeneratingCover(true)
        try {
            const response = await fetch(getReadingBookFileUrl(readingBookId))
            if (!response.ok) throw new Error('file fetch failed')
            const cover = await generatePdfCover(await response.blob(), book.file.fileName)
            if (!cover) throw new Error('cover render failed')
            const res: any = await uploadReadingBookCover({ readingBookId, file: cover })
            setBook(pre => pre ? {
                ...pre,
                hasCover: true,
                coverUrl: undefined,
                coverUpdate: res?.payload?.coverUpdate,
            } : pre)
            toast.success($t('reading.cover_success'))
        } catch {
            toast.error($t('reading.cover_failed'))
        } finally {
            setGeneratingCover(false)
        }
    }

    const handleChapterAdded = (chapter: ReadingChapterDetailType) => {
        const { content, ...meta } = chapter
        setChapterList(pre => [...pre, meta])
        setBook(pre => pre ? {
            ...pre,
            totalChapters: pre.totalChapters + 1,
            totalWords: pre.totalWords + chapter.wordCount,
        } : pre)
    }

    const toggleEditState = () => {
        setIsEditState(pre => {
            if (pre) setSelectedIds([])
            return !pre
        })
    }
    const handleSelect = (readingChapterId: string, checked: boolean) => {
        setSelectedIds(pre => checked ? [...pre, readingChapterId] : pre.filter(id => id !== readingChapterId))
    }
    const allSelected = chapterList.length > 0 && selectedIds.length === chapterList.length
    const handleSelectAll = (checked: boolean) => {
        setSelectedIds(checked ? chapterList.map(chapter => chapter.readingChapterId) : [])
    }
    const handleDelete = (readingChapterId: string) => {
        setPendingDeleteIds([readingChapterId])
    }
    const handleDeleteSelected = () => {
        if (!selectedIds.length) return
        setPendingDeleteIds(selectedIds)
    }
    const confirmDelete = () => {
        const ids = pendingDeleteIds
        if (!ids.length) return
        const deleted = chapterList.filter(chapter => ids.includes(chapter.readingChapterId))
        Promise.all(ids.map(id => deleteReadingChapter({ readingBookId, readingChapterId: id })))
            .then(() => {
                setChapterList(pre => pre.filter(chapter => !ids.includes(chapter.readingChapterId)))
                setSelectedIds(pre => pre.filter(id => !ids.includes(id)))
                setBook(pre => pre ? {
                    ...pre,
                    totalChapters: Math.max(0, pre.totalChapters - deleted.length),
                    totalWords: Math.max(0, pre.totalWords - deleted.reduce((sum, chapter) => sum + chapter.wordCount, 0)),
                } : pre)
            })
            .catch(() => {

            })
            .finally(() => {
                setPendingDeleteIds([])
            })
    }

    return (
        <>
            <HeaderBar
                needLogo={true}
                leftContent={<BackBtn path='/reading'></BackBtn>}
                rightContent={
                    <div className='flex items-center gap-3'>
                        {book?.file &&
                            <>
                                {((book.file.contentType || '').includes('pdf') || /\.pdf$/i.test(book.file.fileName || '')) &&
                                    <>
                                    <button
                                        type='button'
                                        onClick={makePdfCover}
                                        disabled={generatingCover}
                                        className='flex items-center bg-surface border border-[#3498DB]/50 text-[#21618C] rounded-lg h-fit py-[7px] px-3 text-sm font-medium shadow-sm hover:bg-[#EAF3FB] hover:border-[#3498DB] active:scale-95 transition-all disabled:opacity-50'
                                    >
                                        <SvgIcon width={16} height={16} name='upload' color='#21618C'></SvgIcon>
                                        <span className='ml-2'>{generatingCover ? $t('reading.cover_generating') : $t('reading.use_pdf_cover')}</span>
                                    </button>
                                    <a
                                        href={getReadingBookFileUrl(readingBookId)}
                                        target='_blank'
                                        rel='noopener noreferrer'
                                        className='flex items-center bg-primary text-[#fff] rounded-lg h-fit py-[7px] px-3 text-sm font-medium shadow-sm hover:brightness-105 active:scale-95 transition-all'
                                    >
                                        <SvgIcon width={16} height={16} name='reading' color='#fff'></SvgIcon>
                                        <span className='ml-2'>{$t('reading.read_file')}</span>
                                    </a>
                                    </>
                                }
                                <a
                                    href={getReadingBookFileUrl(readingBookId, true)}
                                    download={book.file.fileName}
                                    className='flex items-center bg-surface border border-[#3498DB]/50 text-[#21618C] rounded-lg h-fit py-[7px] px-3 text-sm font-medium shadow-sm hover:bg-[#EAF3FB] hover:border-[#3498DB] active:scale-95 transition-all'
                                >
                                    <SvgIcon width={16} height={16} name='download' color='#21618C'></SvgIcon>
                                    <span className='ml-2'>{$t('reading.download_file')}</span>
                                </a>
                            </>
                        }
                        {chapterList.length > 0 &&
                            <span onClick={toggleEditState} className='flex items-center cursor-pointer bg-surface border border-[#3498DB]/50 text-[#21618C] rounded-lg h-fit py-[7px] px-3 text-sm font-medium shadow-sm hover:bg-[#EAF3FB] hover:border-[#3498DB] active:scale-95 transition-all'>
                                <SvgIcon width={16} height={16} name='edit' color='#21618C'></SvgIcon>
                                <span className='ml-2'>{isEditState ? $t('complete_btn') : $t('edit_btn')}</span>
                            </span>
                        }
                        <span onClick={() => setChapterDialogVisible(true)} className='bg-primary rounded-lg text-sm text-[#fff] py-[8px] px-[10px] cursor-pointer'>
                            {$t('reading.add_chapter')}
                        </span>
                    </div>
                }
            >
            </HeaderBar>
            <div className='pt-[30px] h-[calc(100vh-100px)] overflow-y-auto'>
                {book &&
                    <div className='w-[78%] max-w-[980px] mx-auto mb-6 rounded-2xl border border-app-border bg-surface overflow-hidden shadow-sm'>
                        <div className='h-[6px] w-full bg-gradient-to-r from-[#3498DB] to-[#21618C]'></div>
                        <div className='p-6'>
                            <h1 className='font-headline-lg text-2xl font-bold text-on-surface'>{book.bookName}</h1>
                            {book.bookDesc && <p className='mt-2 text-sm text-app-fg-muted leading-relaxed'>{book.bookDesc}</p>}
                            <div className='mt-3 flex items-center gap-3 text-xs text-app-fg-muted'>
                                <span>{book.totalChapters} {$t('reading.chapter_unit')}</span>
                                <span className='w-1 h-1 rounded-full bg-app-border'></span>
                                <span>{book.totalWords} {$t('reading.word_unit')}</span>
                            </div>
                        </div>
                    </div>
                }
                {isEditState && chapterList.length > 0 &&
                    <div className='w-[78%] max-w-[980px] mx-auto mb-4 flex items-center justify-between'>
                        <label className='flex items-center gap-2 cursor-pointer select-none' onClick={(e) => e.preventDefault()}>
                            <Checkbox checked={allSelected} onCheckedChange={(checked) => handleSelectAll(checked === true)} />
                            <span className='text-sm text-app-fg-muted'>{$t('select_all')}</span>
                        </label>
                        <button disabled={!selectedIds.length} onClick={handleDeleteSelected} className='bg-red-500 hover:bg-red-600 disabled:opacity-40 text-white rounded-xl py-[7px] px-4 text-sm font-medium shadow-sm active:scale-95 transition-all'>
                            {$t('delete_btn')}{selectedIds.length ? ` (${selectedIds.length})` : ''}
                        </button>
                    </div>
                }
                <ul className='w-[78%] max-w-[980px] mx-auto flex flex-col gap-5 pb-8'>
                    {chapterList.map((chapter, index) => {
                        const readMinutes = Math.max(1, Math.ceil(chapter.wordCount / 300))
                        const excerpt = chapter.excerpt?.replace(/\s+/g, ' ').trim()
                        return (
                            <li key={chapter.readingChapterId} onClick={() => router.push(`/reading/${readingBookId}/${chapter.readingChapterId}`)}>
                                <div className='group relative flex gap-5 sm:gap-6 rounded-2xl border border-app-border bg-surface p-5 sm:p-6 shadow-[0_2px_10px_rgba(29,43,41,0.04)] cursor-pointer hover:-translate-y-0.5 hover:border-[#3498DB]/40 hover:shadow-[0_12px_28px_rgba(52,152,219,0.14)] transition-all duration-300'>
                                    {/* chapter cover */}
                                    <div className={`shrink-0 relative w-[92px] h-[124px] rounded-lg bg-gradient-to-br ${CHAPTER_COVERS[index % CHAPTER_COVERS.length]} text-white shadow-md overflow-hidden p-3 flex flex-col justify-between`}>
                                        <div className='absolute left-0 top-0 h-full w-[6px] bg-black/20 border-r border-white/25'></div>
                                        <span className='text-[10px] tracking-[0.18em] uppercase font-bold text-white/80'>{$t('reading.chapter_unit')}</span>
                                        <span className='text-4xl font-black leading-none'>{String(index + 1).padStart(2, '0')}</span>
                                        <span className='absolute -right-3 -bottom-4 text-[64px] leading-none font-black text-white/10 select-none pointer-events-none'>
                                            {chapter.title?.charAt(0)?.toUpperCase()}
                                        </span>
                                    </div>
                                    <div className='min-w-0 flex-1 flex flex-col'>
                                        <div className='flex items-start justify-between gap-3'>
                                            <div className='min-w-0'>
                                                <h3 className='text-xl sm:text-2xl font-bold leading-snug text-on-surface truncate'>{chapter.title}</h3>
                                                <p className='mt-1 text-sm italic text-app-fg-muted truncate'>
                                                    Chapter {index + 1}
                                                    {!!chapter.update && <span className='not-italic'> · {$t('reading.updated_at')} {formatDate(chapter.update)}</span>}
                                                </p>
                                            </div>
                                            <div className='flex items-center gap-2 shrink-0'>
                                                {isEditState &&
                                                    <span onClick={(e) => e.stopPropagation()}>
                                                        <Checkbox
                                                            checked={selectedIds.includes(chapter.readingChapterId)}
                                                            onCheckedChange={(checked) => handleSelect(chapter.readingChapterId, checked === true)} />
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
                                                                <li className='cursor-pointer px-[10px] py-1 text-red-500 hover:bg-red-500 hover:text-[#fff]'
                                                                    onClick={() => handleDelete(chapter.readingChapterId)}>{$t('delete_btn')}</li>
                                                            </ul>
                                                        </PopoverContent>
                                                    </Popover>
                                                </div>
                                            </div>
                                        </div>
                                        <div className='mt-3 border-t border-dashed border-app-border'></div>
                                        <p className='mt-3 text-[15px] leading-7 text-app-fg-muted line-clamp-2'>{excerpt || $t('reading.empty_content')}</p>
                                        <div className='mt-auto pt-3 flex items-center justify-end gap-5 text-sm text-app-fg-muted'>
                                            <span>{$t('reading.word_count')}：{chapter.wordCount}</span>
                                            <span>{$t('reading.read_time')}：{readMinutes} {$t('reading.minutes')}</span>
                                        </div>
                                    </div>
                                </div>
                            </li>
                        )
                    })}
                </ul>
                {!loading && !chapterList.length &&
                    <div className='w-[78%] max-w-[980px] mx-auto mt-8 border-2 border-dashed border-app-border rounded-xl p-10 text-center'>
                        <p className='text-sm text-app-fg-muted'>{$t('reading.empty_chapters')}</p>
                    </div>
                }
            </div>
            <AddChapterDialog
                dialogVisible={chapterDialogVisible}
                readingBookId={readingBookId}
                callbackData={handleChapterAdded}
                handleDialogVisible={setChapterDialogVisible}>
            </AddChapterDialog>
            <AlertDialogTemplate
                visible={!!pendingDeleteIds.length}
                alertTitle={pendingDeleteIds.length === 1 ? $t('reading.delete_chapter_title') : $t('common.default_alert_title')}
                alertDescription={pendingDeleteIds.length === 1 ? $t('reading.delete_chapter_desc') : $t('common.default_alert_description')}
                comfirmCallback={confirmDelete}
                cancelCallback={() => setPendingDeleteIds([])}>
            </AlertDialogTemplate>
        </>
    )
}
