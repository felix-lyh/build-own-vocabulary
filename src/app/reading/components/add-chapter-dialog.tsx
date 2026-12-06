"use client"
import { useEffect, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { $t } from '@/utils/index'
import { addReadingChapter } from '@/request/reading'
import { countWords } from '@/utils/reading'
import type { ReadingChapterDetailType } from '@/type/reading'
import { toast } from 'sonner'

interface PropType {
    dialogVisible: boolean
    readingBookId: string
    callbackData: (chapter: ReadingChapterDetailType) => void
    handleDialogVisible: (value: boolean) => void
}

export default function AddChapterDialog({ dialogVisible, readingBookId, callbackData, handleDialogVisible }: PropType) {
    const [title, setTitle] = useState('')
    const [content, setContent] = useState('')
    const [submitting, setSubmitting] = useState(false)

    useEffect(() => {
        if (dialogVisible) {
            setTitle('')
            setContent('')
            setSubmitting(false)
        }
    }, [dialogVisible])

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault()
        if (!content.trim() || submitting) return
        setSubmitting(true)
        addReadingChapter({ readingBookId, title: title.trim(), content }).then((res: any) => {
            const chapter = res?.payload
            if (chapter?.readingChapterId) callbackData(chapter)
            handleDialogVisible(false)
        }).catch(() => {
            toast.error($t('reading.upload_failed'))
        }).finally(() => {
            setSubmitting(false)
        })
    }

    return (
        <Dialog open={dialogVisible} onOpenChange={(value) => handleDialogVisible(value)}>
            <DialogContent className='max-w-[90%] sm:max-w-[680px]'>
                <DialogTitle>{$t('reading.add_chapter')}</DialogTitle>
                <DialogDescription className='text-sm text-app-fg-muted'>{$t('reading.add_chapter_desc')}</DialogDescription>
                <form onSubmit={handleSubmit}>
                    <div className='flex items-center mt-[20px]'>
                        <label className='shrink-0 text-sm text-app-fg'>{$t('reading.chapter.title')}</label>
                        <Input
                            value={title}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
                            className='flex-1 ml-[15px]'
                            placeholder={$t('reading.chapter.title_ph')}
                        />
                    </div>
                    <div className='mt-[15px]'>
                        <div className='flex items-center justify-between mb-2'>
                            <label className='text-sm text-app-fg'>{$t('reading.chapter.content')}</label>
                            <span className='text-xs text-app-fg-muted'>{countWords(content)} {$t('reading.word_unit')}</span>
                        </div>
                        <Textarea
                            rows={12}
                            value={content}
                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setContent(e.target.value)}
                            placeholder={$t('reading.chapter.content_ph')}
                        />
                    </div>
                    <div className='flex justify-end mt-[20px]'>
                        <Button onClick={() => handleDialogVisible(false)} type='button'>{$t('common.close')}</Button>
                        <Button className='ml-[20px]' disabled={!content.trim() || submitting} type='submit'>
                            {$t('common.save')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
