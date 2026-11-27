"use client"
import { useEffect, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import { setReadingBookCoverUrl } from '@/request/reading'
import type { ReadingBookType } from '@/type/reading'
import { toast } from 'sonner'

interface PropType {
    book: ReadingBookType | null
    callbackData: (readingBookId: string, coverUrl: string, coverUpdate?: number) => void
    handleDialogVisible: () => void
}

export default function CoverUrlDialog({ book, callbackData, handleDialogVisible }: PropType) {
    const [coverUrl, setCoverUrl] = useState('')
    const [broken, setBroken] = useState(false)
    const [submitting, setSubmitting] = useState(false)

    useEffect(() => {
        if (book) {
            setCoverUrl(book.coverUrl || '')
            setBroken(false)
            setSubmitting(false)
        }
    }, [book])

    const url = coverUrl.trim()
    const isValid = /^https?:\/\/.+/i.test(url)

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault()
        if (!book || !isValid || submitting) return
        setSubmitting(true)
        setReadingBookCoverUrl({ readingBookId: book.readingBookId, coverUrl: url }).then((res: any) => {
            callbackData(book.readingBookId, url, res?.payload?.coverUpdate)
            toast.success($t('reading.cover_success'))
            handleDialogVisible()
        }).catch(() => {
            toast.error($t('reading.cover_failed'))
        }).finally(() => {
            setSubmitting(false)
        })
    }

    return (
        <Dialog open={!!book} onOpenChange={(value) => { if (!value) handleDialogVisible() }}>
            <DialogContent className='max-w-[90%] sm:max-w-[520px]'>
                <DialogTitle>{$t('reading.cover.url_title')}</DialogTitle>
                <DialogDescription className='text-sm text-app-fg-muted'>{$t('reading.cover.url_desc')}</DialogDescription>
                <form onSubmit={handleSubmit}>
                    <div className='mt-[20px] flex items-start gap-4'>
                        <div className='shrink-0 w-[72px] h-[98px] rounded-lg border border-app-border bg-surface-muted/50 flex items-center justify-center overflow-hidden'>
                            {isValid && !broken ?
                                <img src={url} alt='cover' className='w-full h-full object-cover' onError={() => setBroken(true)} />
                                :
                                <SvgIcon width={22} height={22} name='upload' color='#2EB7A3'></SvgIcon>
                            }
                        </div>
                        <div className='flex-1 min-w-0'>
                            <Input
                                value={coverUrl}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                    setCoverUrl(e.target.value)
                                    setBroken(false)
                                }}
                                placeholder={$t('reading.cover.url_ph')}
                            />
                            <p className='mt-2 text-xs text-app-fg-muted'>
                                {url && !isValid ? $t('reading.cover.url_invalid') : $t('reading.cover_hint')}
                            </p>
                        </div>
                    </div>
                    <div className='flex justify-end mt-[20px]'>
                        <Button onClick={handleDialogVisible} type='button'>{$t('common.close')}</Button>
                        <Button className='ml-[20px]' disabled={!isValid || submitting} type='submit'>
                            {$t('common.save')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
