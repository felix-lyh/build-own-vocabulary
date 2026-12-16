"use client"
import { useCallback, useEffect, useRef, useState, type WheelEvent as ReactWheelEvent } from 'react'
import { useParams } from 'next/navigation'
import HeaderBar from '@/components/header-bar'
import BackBtn from '@/components/back-btn'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils'
import { getReadingBookFileUrl } from '@/request/reading'
import { loadPdfPage, savePdfPage } from '@/utils/reading-pdf'

export default function PdfReaderPage() {
    const params = useParams()
    const readingBookId = params.readingBookId as string
    const [numPages, setNumPages] = useState(0)
    const [pageNumber, setPageNumber] = useState(1)
    const [pageInput, setPageInput] = useState('1')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [restored, setRestored] = useState(false)
    const [containerWidth, setContainerWidth] = useState(0)
    const [retryKey, setRetryKey] = useState(0)
    const [thumbnailUrls, setThumbnailUrls] = useState<(string | null)[]>([])
    const [pageReady, setPageReady] = useState(false)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const containerRef = useRef<HTMLDivElement | null>(null)
    const sidebarRef = useRef<HTMLDivElement | null>(null)
    const pdfRef = useRef<any>(null)
    const renderTaskRef = useRef<any>(null)
    const documentTokenRef = useRef(0)
    const scrollAdvanceLockRef = useRef(0)
    const thumbnailUrlsRef = useRef<(string | null)[]>([])
    const thumbnailElementsRef = useRef<Map<number, HTMLButtonElement>>(new Map())
    const thumbnailTasksRef = useRef<Map<number, any>>(new Map())
    const thumbnailPendingRef = useRef<Set<number>>(new Set())

    useEffect(() => {
        let cancelled = false
        documentTokenRef.current += 1
        thumbnailTasksRef.current.forEach(task => task.cancel())
        thumbnailTasksRef.current.clear()
        thumbnailPendingRef.current.clear()
        thumbnailUrlsRef.current = []
        setThumbnailUrls([])
        setLoading(true)
        setError('')
        setRestored(false)
        setNumPages(0)
        setPageNumber(1)
        setPageReady(false)

        const load = async () => {
            try {
                const pdfjs = await import('pdfjs-dist')
                pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
                const pdf = await pdfjs.getDocument({
                    url: getReadingBookFileUrl(readingBookId),
                    rangeChunkSize: 64 * 1024,
                    disableAutoFetch: true,
                    disableStream: true,
                }).promise
                if (cancelled) {
                    await pdf.destroy()
                    return
                }
                pdfRef.current = pdf
                const savedPage = loadPdfPage(readingBookId)
                const initialPage = Math.min(Math.max(savedPage, 1), pdf.numPages)
                thumbnailUrlsRef.current = Array(pdf.numPages).fill(null)
                setThumbnailUrls(thumbnailUrlsRef.current)
                setNumPages(pdf.numPages)
                setPageNumber(initialPage)
                setPageInput(String(initialPage))
                setRestored(savedPage > 1 && savedPage <= pdf.numPages)
                savePdfPage(readingBookId, initialPage)
            } catch {
                if (!cancelled) setError('load')
            } finally {
                if (!cancelled) setLoading(false)
            }
        }

        load()
        return () => {
            cancelled = true
            documentTokenRef.current += 1
            renderTaskRef.current?.cancel()
            thumbnailTasksRef.current.forEach(task => task.cancel())
            thumbnailTasksRef.current.clear()
            thumbnailPendingRef.current.clear()
            pdfRef.current?.destroy().catch(() => undefined)
            pdfRef.current = null
        }
    }, [readingBookId, retryKey])

    const updateThumbnail = useCallback((page: number, url: string) => {
        if (!thumbnailUrlsRef.current.length) return
        const next = [...thumbnailUrlsRef.current]
        next[page - 1] = url
        thumbnailUrlsRef.current = next
        setThumbnailUrls(next)
    }, [])

    const renderThumbnail = useCallback(async (page: number) => {
        const pdf = pdfRef.current
        const token = documentTokenRef.current
        if (!pdf || !thumbnailUrlsRef.current.length) return
        if (thumbnailPendingRef.current.has(page) || thumbnailUrlsRef.current[page - 1]) return

        thumbnailPendingRef.current.add(page)
        try {
            const pdfPage = await pdf.getPage(page)
            if (documentTokenRef.current !== token) return
            const base = pdfPage.getViewport({ scale: 1 })
            const scale = Math.min(0.5, 112 / Math.max(base.width, 1))
            const viewport = pdfPage.getViewport({ scale })
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.floor(viewport.width))
            canvas.height = Math.max(1, Math.floor(viewport.height))
            const context = canvas.getContext('2d')
            if (!context) return
            const task = pdfPage.render({ canvasContext: context, viewport })
            thumbnailTasksRef.current.set(page, task)
            await task.promise
            thumbnailTasksRef.current.delete(page)
            if (documentTokenRef.current !== token) return
            updateThumbnail(page, canvas.toDataURL('image/jpeg', 0.6))
        } catch {
            // A failed thumbnail is not fatal; the page can still be read normally.
        } finally {
            thumbnailPendingRef.current.delete(page)
            thumbnailTasksRef.current.delete(page)
        }
    }, [updateThumbnail])

    const renderVisibleThumbnails = useCallback(() => {
        const root = sidebarRef.current
        if (!root) return
        const rootRect = root.getBoundingClientRect()
        thumbnailElementsRef.current.forEach((element, page) => {
            const rect = element.getBoundingClientRect()
            if (rect.bottom >= rootRect.top - 240 && rect.top <= rootRect.bottom + 240) {
                void renderThumbnail(page)
            }
        })
    }, [renderThumbnail])

    useEffect(() => {
        const root = sidebarRef.current
        if (!root || !numPages || loading || error || !pageReady) return
        renderVisibleThumbnails()
        root.addEventListener('scroll', renderVisibleThumbnails, { passive: true })
        return () => root.removeEventListener('scroll', renderVisibleThumbnails)
    }, [numPages, loading, error, pageReady, retryKey, renderVisibleThumbnails])

    useEffect(() => {
        thumbnailElementsRef.current.get(pageNumber)?.scrollIntoView({ block: 'nearest' })
    }, [pageNumber])

    useEffect(() => {
        const container = containerRef.current
        if (!container) return
        const update = () => setContainerWidth(container.clientWidth)
        update()
        const observer = new ResizeObserver(update)
        observer.observe(container)
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        setPageInput(String(pageNumber))
    }, [pageNumber])

    useEffect(() => {
        const canvas = canvasRef.current
        const pdf = pdfRef.current
        if (!canvas || !pdf || loading || !pageNumber || error) return

        let cancelled = false
        setPageReady(false)
        const render = async () => {
            try {
                renderTaskRef.current?.cancel()
                const page = await pdf.getPage(pageNumber)
                if (cancelled) return
                const base = page.getViewport({ scale: 1 })
                const width = containerWidth || 900
                const fitScale = Math.min(2, Math.max(0.4, (width - 32) / Math.max(base.width, 1)))
                const pixelRatio = Math.min(2, window.devicePixelRatio || 1)
                const displayViewport = page.getViewport({ scale: fitScale })
                const renderViewport = page.getViewport({ scale: fitScale * pixelRatio })
                const context = canvas.getContext('2d')
                if (!context) return
                canvas.width = Math.floor(renderViewport.width)
                canvas.height = Math.floor(renderViewport.height)
                canvas.style.width = `${Math.floor(displayViewport.width)}px`
                canvas.style.height = `${Math.floor(displayViewport.height)}px`
                const task = page.render({ canvasContext: context, viewport: renderViewport })
                renderTaskRef.current = task
                await task.promise
                if (!cancelled) {
                    setPageReady(true)
                    savePdfPage(readingBookId, pageNumber)
                }
            } catch (caught) {
                const isCancel = cancelled || (
                    caught instanceof Error &&
                    (caught.name === 'RenderingCancelledException' || (caught as any).type === 'RenderingCancelledException')
                )
                if (!isCancel) setError('render')
            }
        }

        render()
        return () => {
            cancelled = true
            renderTaskRef.current?.cancel()
        }
    }, [pageNumber, numPages, containerWidth, loading, error, readingBookId, retryKey])

    useEffect(() => {
        return () => {
            if (!loading && numPages > 0) savePdfPage(readingBookId, pageNumber)
        }
    }, [readingBookId, pageNumber, numPages, loading])

    const goToPage = useCallback((target: number) => {
        if (!numPages || loading || !Number.isFinite(target)) return
        const next = Math.min(Math.max(Math.floor(target), 1), numPages)
        if (next === pageNumber) {
            setPageInput(String(next))
            return
        }
        setPageNumber(next)
        savePdfPage(readingBookId, next)
        window.requestAnimationFrame(() => containerRef.current?.scrollTo({ top: 0 }))
    }, [numPages, loading, pageNumber, readingBookId])

    const handleReaderWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
        const container = containerRef.current
        if (!container || event.deltaY === 0 || loading || error || !numPages || !pageReady) return
        const atTop = container.scrollTop <= 4
        const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 4
        let target = pageNumber
        if (event.deltaY < 0 && atTop) target = pageNumber - 1
        else if (event.deltaY > 0 && atBottom) target = pageNumber + 1
        else return
        if (target < 1 || target > numPages || target === pageNumber) return
        const now = performance.now()
        if (now - scrollAdvanceLockRef.current < 800) return
        scrollAdvanceLockRef.current = now
        goToPage(target)
    }

    const commitPageInput = () => {
        const target = Number.parseInt(pageInput, 10)
        if (Number.isFinite(target)) goToPage(target)
        else setPageInput(String(pageNumber))
    }

    const retry = () => {
        setError('')
        setRetryKey(pre => pre + 1)
    }

    return (
        <>
            <HeaderBar
                needLogo={true}
                leftContent={<BackBtn path={`/reading/${readingBookId}`}></BackBtn>}
                rightContent={
                    <a
                        href={getReadingBookFileUrl(readingBookId, true)}
                        download
                        className='flex items-center bg-surface border border-[#3498DB]/50 text-[#21618C] rounded-lg h-fit py-[7px] px-3 text-sm font-medium shadow-sm hover:bg-[#EAF3FB] hover:border-[#3498DB] active:scale-95 transition-all'
                    >
                        <SvgIcon width={16} height={16} name='download' color='#21618C'></SvgIcon>
                        <span className='ml-2'>{$t('reading.download_file')}</span>
                    </a>
                }
            >
            </HeaderBar>
            <div className='flex h-[calc(100vh-64px)] flex-col'>
                <div className='flex flex-wrap items-center justify-center gap-3 border-b border-app-border bg-surface px-4 py-2'>
                    <button
                        type='button'
                        onClick={() => goToPage(pageNumber - 1)}
                        disabled={loading || pageNumber <= 1}
                        aria-label={$t('reading.pdf_prev')}
                        className='flex items-center rounded-md border border-app-border px-2 py-1 text-sm text-app-fg hover:bg-surface-muted disabled:opacity-40'
                    >
                        <span className='transform rotate-180'><SvgIcon name='next' width={16} height={16}></SvgIcon></span>
                        <span className='ml-1'>{$t('reading.pdf_prev')}</span>
                    </button>
                    <div className='flex items-center gap-2 text-sm text-app-fg-muted'>
                        <span>{$t('reading.pdf_page')}</span>
                        <input
                            type='number'
                            min={1}
                            max={numPages || 1}
                            value={pageInput}
                            disabled={loading || numPages === 0}
                            aria-label={$t('reading.pdf_page')}
                            onChange={(event) => setPageInput(event.target.value)}
                            onBlur={commitPageInput}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') commitPageInput()
                                if (event.key === 'Escape') setPageInput(String(pageNumber))
                            }}
                            className='w-16 rounded-md border border-app-border bg-surface px-2 py-1 text-center text-app-fg outline-none focus:border-[#3498DB]'
                        />
                        <span>/ {numPages || '--'}</span>
                    </div>
                    <button
                        type='button'
                        onClick={() => goToPage(pageNumber + 1)}
                        disabled={loading || numPages === 0 || pageNumber >= numPages}
                        aria-label={$t('reading.pdf_next')}
                        className='flex items-center rounded-md border border-app-border px-2 py-1 text-sm text-app-fg hover:bg-surface-muted disabled:opacity-40'
                    >
                        <span>{$t('reading.pdf_next')}</span>
                        <span className='ml-1'><SvgIcon name='next' width={16} height={16}></SvgIcon></span>
                    </button>
                    {restored && !loading && <span className='text-xs text-app-fg-muted'>{$t('reading.pdf_restored')}</span>}
                </div>
                {!!error &&
                    <div className='flex items-center justify-center gap-3 bg-red-50 px-4 py-2 text-sm text-red-600'>
                        <span>{error === 'load' ? $t('reading.pdf_load_failed') : $t('reading.pdf_render_failed')}</span>
                        <button type='button' onClick={retry} className='rounded-md border border-red-300 px-2 py-0.5 hover:bg-red-100'>
                            {$t('reading.pdf_retry')}
                        </button>
                    </div>
                }
                <div className='flex min-h-0 flex-1'>
                    {numPages > 0 &&
                        <aside
                            ref={sidebarRef}
                            aria-label={$t('reading.pdf_pages')}
                            onWheel={(event) => event.stopPropagation()}
                            className='w-[112px] shrink-0 overflow-y-auto overscroll-contain border-r border-app-border bg-surface sm:w-[140px]'
                        >
                            <div className='sticky top-0 z-10 border-b border-app-border bg-surface px-2 py-2 text-center text-xs font-medium text-app-fg-muted'>
                                {$t('reading.pdf_pages')}
                            </div>
                            <div className='flex flex-col gap-3 p-2'>
                                {Array.from({ length: numPages }, (_, index) => index + 1).map(page => {
                                    const thumbnail = thumbnailUrls[page - 1]
                                    return (
                                        <button
                                            key={page}
                                            data-page={page}
                                            ref={(element) => {
                                                if (element) thumbnailElementsRef.current.set(page, element)
                                                else thumbnailElementsRef.current.delete(page)
                                            }}
                                            type='button'
                                            onClick={() => goToPage(page)}
                                            aria-label={`${$t('reading.pdf_page')} ${page}`}
                                            className={`flex flex-col items-center rounded-md border px-1 py-1 transition-colors ${page === pageNumber ? 'border-[#3498DB] bg-[#EAF3FB] text-[#21618C]' : 'border-transparent text-app-fg-muted hover:bg-surface-muted'}`}
                                        >
                                            <span className='flex h-[88px] w-full items-center justify-center overflow-hidden rounded border border-app-border bg-white sm:h-[112px]'>
                                                {thumbnail ?
                                                    <img
                                                        src={thumbnail}
                                                        alt={`${page}`}
                                                        className='h-full w-full object-contain'
                                                    />
                                                    :
                                                    <span className='text-xs text-app-fg-muted'>{page}</span>
                                                }
                                            </span>
                                            <span className='mt-1 text-xs'>{page}</span>
                                        </button>
                                    )
                                })}
                            </div>
                        </aside>
                    }
                    <div ref={containerRef} onWheel={handleReaderWheel} className='min-w-0 flex-1 overflow-auto overscroll-contain bg-[#e9edf2] px-4 py-6'>
                        <div className='mx-auto flex w-fit flex-col items-center'>
                            <canvas ref={canvasRef} className='rounded-md bg-white shadow-lg'></canvas>
                            {loading && <div className='my-8 text-sm text-app-fg-muted'>{$t('reading.pdf_loading')}</div>}
                        </div>
                    </div>
                </div>
            </div>
        </>
    )
}
