"use client";

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { getVocabularyList } from '@/request/vocabulary'
import type { VocabularyDataType } from '@/type/vocabulary'
import { $t } from '@/utils/index'

type ExportFormat = 'json' | 'csv'
type FieldKey = 'vocabulary' | 'translations' | 'definitions' | 'examples' | 'SourceWeb'

const FIELD_OPTIONS: { key: FieldKey; label: string }[] = [
    { key: 'vocabulary', label: 'collect_words.vocabulary' },
    { key: 'translations', label: 'collect_words.translation' },
    { key: 'definitions', label: 'collect_words.definitions' },
    { key: 'examples', label: 'collect_words.examples' },
    { key: 'SourceWeb', label: 'vocabulary_data_source' },
]
const DEFAULT_FIELDS: FieldKey[] = FIELD_OPTIONS.map(field => field.key)

interface PropType {
    visible: boolean
    bookId: string
    chapterId: string
    chapterName?: string
    vocabulary?: VocabularyDataType[]
    handleDialogVisible: (visible: boolean) => void
}

function escapeCsv(value: string) {
    return `"${value.replace(/"/g, '""')}"`
}

function toCsv(rows: Record<string, string | string[]>[], fields: FieldKey[]) {
    const columns = FIELD_OPTIONS.filter(field => fields.includes(field.key))
    const header = columns.map(column => escapeCsv($t(column.label))).join(',')
    const body = rows.map(row => columns
        .map(column => {
            const value = row[column.key]
            return escapeCsv(Array.isArray(value) ? value.join(' | ') : value)
        })
        .join(','))
    return [header, ...body].join('\r\n')
}

function safeFileName(name: string) {
    return name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 60) || 'vocabulary'
}

export default function ExportVocabularyDialog({
    visible,
    bookId,
    chapterId,
    chapterName,
    vocabulary,
    handleDialogVisible,
}: PropType) {
    const [fields, setFields] = useState<FieldKey[]>(DEFAULT_FIELDS)
    const [format, setFormat] = useState<ExportFormat>('json')
    const [rows, setRows] = useState<VocabularyDataType[]>([])
    const [loading, setLoading] = useState(false)
    const [loadFailed, setLoadFailed] = useState(false)

    useEffect(() => {
        if (!visible) return
        setFields(DEFAULT_FIELDS)
        setFormat('json')
        setLoadFailed(false)

        if (vocabulary) {
            setRows(vocabulary)
            setLoading(false)
            return
        }

        setLoading(true)
        getVocabularyList({ bookId, chapterId, page: 1, limit: 0 })
            .then((res: any) => setRows(res?.payload || []))
            .catch(() => {
                setRows([])
                setLoadFailed(true)
            })
            .finally(() => setLoading(false))
    }, [visible, bookId, chapterId, vocabulary])

    const toggleField = (field: FieldKey, checked: boolean) => {
        setFields(pre => checked ? [...pre, field] : pre.filter(item => item !== field))
    }

    const handleExport = () => {
        if (!rows.length || !fields.length) return
        try {
            const exportRows = rows.map(row => {
                const item: Record<string, string | string[]> = {}
                fields.forEach(field => {
                    item[field] = field === 'definitions'
                        ? [...(row.definitions || [])]
                        : String(row[field] ?? '')
                })
                return item
            })
            const content = format === 'json'
                ? JSON.stringify(exportRows, null, 2)
                : toCsv(exportRows, fields)
            const blob = new Blob([format === 'csv' ? `\uFEFF${content}` : content], {
                type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
            })
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `${safeFileName(chapterName || chapterId)}.${format}`
            document.body.appendChild(link)
            link.click()
            link.remove()
            window.setTimeout(() => URL.revokeObjectURL(url), 0)
            toast.success($t('vocabulary.export.success'))
            handleDialogVisible(false)
        } catch {
            toast.error($t('vocabulary.export.failed'))
        }
    }

    return (
        <Dialog open={visible} onOpenChange={handleDialogVisible}>
            <DialogContent className='sm:max-w-md' onClick={(event) => event.stopPropagation()}>
                <DialogHeader>
                    <DialogTitle>{$t('vocabulary.export.title')}</DialogTitle>
                    <DialogDescription>{$t('vocabulary.export.desc')}</DialogDescription>
                </DialogHeader>
                <div className='space-y-4'>
                    <div className='space-y-2'>
                        <p className='text-xs font-medium text-app-fg-muted'>{$t('vocabulary.export.fields')}</p>
                        <div className='grid grid-cols-2 gap-2'>
                            {FIELD_OPTIONS.map(field => (
                                <label key={field.key} className='flex items-center gap-2 rounded-md border border-app-border px-2 py-1.5 text-sm text-on-surface'>
                                    <Checkbox
                                        checked={fields.includes(field.key)}
                                        onCheckedChange={(checked) => toggleField(field.key, checked === true)}
                                    />
                                    <span>{$t(field.label)}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                    <div className='space-y-1'>
                        <label className='text-xs font-medium text-app-fg-muted' htmlFor='vocabulary-export-format'>
                            {$t('vocabulary.export.format')}
                        </label>
                        <select
                            id='vocabulary-export-format'
                            value={format}
                            onChange={(event) => setFormat(event.target.value as ExportFormat)}
                            className='w-full rounded-md border border-app-border bg-surface px-2 py-1.5 text-sm text-on-surface outline-none focus:border-[#1ABC9C]'
                        >
                            <option value='json'>JSON</option>
                            <option value='csv'>CSV</option>
                        </select>
                    </div>
                    {loading && <p className='text-xs text-app-fg-muted'>{$t('vocabulary.export.loading')}</p>}
                    {loadFailed && <p className='text-xs text-red-500'>{$t('vocabulary.export.load_failed')}</p>}
                    {!loading && !loadFailed && !rows.length &&
                        <p className='text-xs text-app-fg-muted'>{$t('vocabulary.export.empty')}</p>
                    }
                </div>
                <DialogFooter>
                    <Button type='button' variant='outline' onClick={() => handleDialogVisible(false)}>
                        {$t('common.cancel')}
                    </Button>
                    <Button
                        type='button'
                        disabled={loading || loadFailed || !rows.length || !fields.length}
                        onClick={handleExport}
                    >
                        {$t('vocabulary.export.confirm')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
