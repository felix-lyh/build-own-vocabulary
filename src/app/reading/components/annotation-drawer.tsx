"use client"
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import SvgIcon from '@/icons/svg-icon'
import { $t } from '@/utils/index'
import { HIGHLIGHT_COLORS } from '@/utils/reading-annotation'
import { useSaveShortcut, useSaveShortcutLabel } from '@/client-system'
import {
    addReadingAnnotation,
    updateReadingAnnotation,
    deleteReadingAnnotation,
} from '@/request/reading'
import type { ReadingAnnotationType } from '@/type/reading'
import { toast } from 'sonner'

interface PropType {
    draft: ReadingAnnotationType | null
    onClose: () => void
    onSaved: (annotation: ReadingAnnotationType) => void
    onDeleted: (annotationId: string) => void
}

export default function AnnotationDrawer({ draft, onClose, onSaved, onDeleted }: PropType) {
    const [color, setColor] = useState<string>(HIGHLIGHT_COLORS[0])
    const [note, setNote] = useState('')
    const [saving, setSaving] = useState(false)
    const shortcutLabel = useSaveShortcutLabel()

    useEffect(() => {
        if (draft) {
            setColor(draft.color || HIGHLIGHT_COLORS[0])
            setNote(draft.note || '')
        }
    }, [draft])

    useSaveShortcut(() => handleSave(), !!draft)

    const handleSave = async () => {
        if (!draft || saving) return
        setSaving(true)
        try {
            const res: any = draft.annotationId
                ? await updateReadingAnnotation({ annotationId: draft.annotationId, color, note })
                : await addReadingAnnotation({
                    readingBookId: draft.readingBookId,
                    readingChapterId: draft.readingChapterId,
                    paragraphIndex: draft.paragraphIndex,
                    start: draft.start,
                    end: draft.end,
                    text: draft.text,
                    color,
                    note,
                })
            onSaved(res?.payload || { ...draft, color, note, update: Date.now() })
            toast.success($t('reading.annotation.saved'))
            onClose()
        } catch (error) {
            toast.error($t('reading.annotation.failed'))
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async () => {
        if (!draft?.annotationId || saving) return
        setSaving(true)
        try {
            await deleteReadingAnnotation(draft.annotationId)
            onDeleted(draft.annotationId)
            toast.success($t('reading.annotation.deleted'))
            onClose()
        } catch (error) {
            toast.error($t('reading.annotation.failed'))
        } finally {
            setSaving(false)
        }
    }

    if (!draft) return null

    return (
        <div className='fixed inset-0 z-50 flex justify-end bg-black/40' onMouseDown={onClose}>
            <aside
                className='flex h-full w-full max-w-[440px] flex-col bg-surface shadow-2xl'
                onMouseDown={event => event.stopPropagation()}
            >
                <div className='flex items-center justify-between border-b border-app-border px-5 py-4'>
                    <div className='flex items-center gap-2'>
                        <SvgIcon width={18} height={18} name='reading' color='#21618C'></SvgIcon>
                        <h2 className='text-base font-semibold text-on-surface'>{$t('reading.annotation.title')}</h2>
                    </div>
                    <button
                        type='button'
                        onClick={onClose}
                        aria-label={$t('common.close')}
                        className='rounded-lg p-1.5 text-app-fg-muted hover:bg-surface-muted hover:text-app-fg transition-all'
                    >
                        <X className='h-4 w-4' />
                    </button>
                </div>

                <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5'>
                    <div>
                        <p className='mb-2 text-xs font-medium text-app-fg-muted'>{$t('reading.annotation.selected')}</p>
                        <blockquote
                            className='rounded-lg border-l-4 bg-surface-muted/50 px-4 py-3 text-sm leading-6 text-on-surface'
                            style={{ borderColor: color }}
                        >
                            {draft.text}
                        </blockquote>
                    </div>

                    <div>
                        <p className='mb-2 text-xs font-medium text-app-fg-muted'>{$t('reading.annotation.color')}</p>
                        <div className='flex flex-wrap items-center gap-2'>
                            {HIGHLIGHT_COLORS.map(item => (
                                <button
                                    key={item}
                                    type='button'
                                    aria-label={item}
                                    onClick={() => setColor(item)}
                                    style={{ backgroundColor: item }}
                                    className={`h-8 w-8 rounded-full border transition-all ${color.toLowerCase() === item.toLowerCase() ? 'ring-2 ring-[#21618C] ring-offset-2 border-transparent scale-110' : 'border-app-border hover:scale-105'}`}
                                />
                            ))}
                            <label className='ml-1 flex cursor-pointer items-center gap-2 rounded-lg border border-app-border px-2.5 py-1.5 text-xs text-app-fg-muted hover:border-[#3498DB] transition-all'>
                                <input
                                    type='color'
                                    value={color}
                                    onChange={event => setColor(event.target.value)}
                                    className='h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0'
                                />
                                <span>{$t('reading.annotation.custom_color')}</span>
                            </label>
                        </div>
                    </div>

                    <div className='flex min-h-[280px] flex-1 flex-col'>
                        <p className='mb-2 text-xs font-medium text-app-fg-muted'>{$t('reading.annotation.note_ph')}</p>
                        <Textarea
                            value={note}
                            onChange={event => setNote(event.target.value)}
                            className='min-h-[280px] flex-1 resize-none text-sm leading-6'
                            placeholder={$t('reading.annotation.note_ph')}
                        />
                    </div>
                </div>

                <div className='flex items-center justify-end gap-3 border-t border-app-border px-5 py-4'>
                    {draft.annotationId &&
                        <Button type='button' variant='destructive' disabled={saving} onClick={handleDelete}>
                            {$t('reading.annotation.delete')}
                        </Button>
                    }
                    <Button type='button' onClick={onClose}>{$t('common.close')}</Button>
                    <Button type='button' disabled={saving} onClick={handleSave} className='flex items-center gap-2'>
                        {$t('reading.annotation.save')}
                        <kbd className='rounded border border-white/40 px-1.5 py-0.5 text-[10px] font-normal opacity-90'>
                            {shortcutLabel}
                        </kbd>
                    </Button>
                </div>
            </aside>
        </div>
    )
}
