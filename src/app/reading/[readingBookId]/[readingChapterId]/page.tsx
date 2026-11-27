"use client"
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import HeaderBar from '@/components/header-bar'
import BackBtn from '@/components/back-btn'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import { getReadingChapter, getReadingChapters } from '@/request/reading'
import { stripInlineMarkdown } from '@/utils/reading'
import type { ReadingChapterDetailType, ReadingChapterType } from '@/type/reading'

export default function Page() {
    const params = useParams()
    const router = useRouter()
    const readingBookId = params.readingBookId as string
    const readingChapterId = params.readingChapterId as string
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const [chapter, setChapter] = useState<ReadingChapterDetailType | null>(null)
    const [chapterList, setChapterList] = useState<ReadingChapterType[]>([])
    const [progress, setProgress] = useState(0)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        setLoading(true)
        Promise.all([
            getReadingChapter(readingBookId, readingChapterId),
            getReadingChapters(readingBookId),
        ]).then(([chapterRes, listRes]: any[]) => {
            setChapter(chapterRes?.payload || null)
            setChapterList(listRes?.payload || [])
            if (chapterRes?.payload) {
                window.localStorage.setItem('reading:last', JSON.stringify({ readingBookId, readingChapterId }))
            }
        }).catch(() => {
            setChapter(null)
        }).finally(() => {
            setLoading(false)
        })
    }, [readingBookId, readingChapterId])

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0
        setProgress(0)
    }, [readingChapterId])

    const paragraphs = useMemo(() => {
        return (chapter?.content || '')
            .split(/\n{2,}/)
            .map(paragraph => stripInlineMarkdown(paragraph).trim())
            .filter(Boolean)
    }, [chapter])

    const readMinutes = Math.max(1, Math.ceil((chapter?.wordCount || 0) / 300))
    const currentIndex = chapterList.findIndex(item => item.readingChapterId === readingChapterId)
    const prevChapter = currentIndex > 0 ? chapterList[currentIndex - 1] : null
    const nextChapter = currentIndex >= 0 && currentIndex < chapterList.length - 1 ? chapterList[currentIndex + 1] : null

    const handleScroll = () => {
        const el = scrollRef.current
        if (!el) return
        const max = el.scrollHeight - el.clientHeight
        setProgress(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 0)
    }

    return (
        <>
            <HeaderBar
                needLogo={true}
                leftContent={<BackBtn path={`/reading/${readingBookId}`}></BackBtn>}
                rightContent={
                    chapter &&
                    <span className='text-xs text-app-fg-muted'>
                        {chapter.wordCount} {$t('reading.word_unit')}
                    </span>
                }
            >
            </HeaderBar>
            <div ref={scrollRef} onScroll={handleScroll} className='h-[calc(100vh-100px)] overflow-y-auto'>
                <div className='sticky top-0 z-10 h-[3px] w-full bg-app-border'>
                    <div style={{ width: `${progress}%` }} className='h-full bg-gradient-to-r from-[#3498DB] to-[#21618C] transition-[width] duration-150'></div>
                </div>
                {chapter &&
                    <article className='w-[86%] max-w-[880px] mx-auto my-6 bg-surface rounded-2xl border border-app-border shadow-[0_4px_12px_rgba(29,43,41,0.06)] overflow-hidden'>
                        <div className='h-[6px] w-full bg-gradient-to-r from-[#3498DB] to-[#21618C]'></div>
                        <header className='px-6 sm:px-10 pt-8 pb-6 border-b border-app-border'>
                            <div className='flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#21618C]'>
                                <SvgIcon width={16} height={16} name='reading' color='#21618C'></SvgIcon>
                                <span>{$t('reading')}</span>
                                {currentIndex >= 0 &&
                                    <span className='text-app-fg-muted'>· {$t('reading.chapter_unit')} {currentIndex + 1}</span>
                                }
                            </div>
                            <h1 className='mt-3 text-2xl sm:text-3xl font-bold leading-tight text-on-surface'>{chapter.title}</h1>
                            <div className='mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-app-fg-muted'>
                                <span>{chapter.wordCount} {$t('reading.word_unit')}</span>
                                <span>{$t('reading.read_time')} {readMinutes} {$t('reading.minutes')}</span>
                            </div>
                        </header>
                        <div className='px-6 sm:px-10 py-8 text-[17px] leading-8 text-on-surface'>
                            {paragraphs.length ?
                                paragraphs.map((paragraph, index) => (
                                    <p key={index} className='mb-5 last:mb-0 whitespace-pre-line'>{paragraph}</p>
                                ))
                                :
                                <p className='text-sm text-app-fg-muted'>{$t('reading.empty_content')}</p>
                            }
                        </div>
                        <nav className='px-6 sm:px-10 py-5 border-t border-app-border flex items-center justify-between gap-3'>
                            <button
                                type='button'
                                disabled={!prevChapter}
                                onClick={() => prevChapter && router.push(`/reading/${readingBookId}/${prevChapter.readingChapterId}`)}
                                className='flex items-center gap-2 rounded-lg border border-app-border px-4 py-2 text-sm text-app-fg hover:border-[#3498DB] hover:text-[#21618C] disabled:opacity-40 disabled:cursor-not-allowed transition-all'
                            >
                                <span className='rotate-180'><SvgIcon width={14} height={14} name='next' color='currentColor'></SvgIcon></span>
                                <span>{$t('reading.prev_chapter')}</span>
                            </button>
                            <button
                                type='button'
                                disabled={!nextChapter}
                                onClick={() => nextChapter && router.push(`/reading/${readingBookId}/${nextChapter.readingChapterId}`)}
                                className='flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#3498DB] to-[#21618C] px-4 py-2 text-sm text-white shadow-sm disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-105 active:scale-95 transition-all'
                            >
                                <span>{$t('reading.next_chapter')}</span>
                                <SvgIcon width={14} height={14} name='next' color='#fff'></SvgIcon>
                            </button>
                        </nav>
                    </article>
                }
                {!loading && !chapter &&
                    <div className='w-[86%] max-w-[880px] mx-auto mt-10 border-2 border-dashed border-app-border rounded-xl p-10 text-center'>
                        <p className='text-sm text-app-fg-muted'>{$t('reading.chapter_not_found')}</p>
                    </div>
                }
            </div>
        </>
    )
}
