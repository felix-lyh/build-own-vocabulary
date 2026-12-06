import type { ParsedChapterType } from '@/type/reading'

const MD_HEADING = /^(#{1,3})\s+(.+?)\s*#*$/
const CN_CHAPTER = /^第[一二三四五六七八九十百千万零〇\d]+[章节回卷篇]/
const EN_CHAPTER = /^(chapter|part|book)\s+[\divxlcdm]+\b/i

/**
 * count CJK characters plus latin words
 */
export const countWords = (text: string) => {
    const plain = text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[#>*_`~\-[\]()!]/g, ' ')
        .trim()
    if (!plain) return 0
    const cjk = (plain.match(/[\u4e00-\u9fff]/g) || []).length
    const latin = plain
        .replace(/[\u4e00-\u9fff]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length
    return cjk + latin
}

export const titleFromFileName = (fileName: string) =>
    fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()

/**
 * strip inline markdown so the reader renders clean text
 */
export const stripInlineMarkdown = (text: string) =>
    text
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')

/**
 * split a txt / md file into chapters.
 * headings (#, ##, ###), "第X章" and "Chapter N" are treated as chapter starts.
 */
export function parseBookText(raw: string, fallbackTitle: string): ParsedChapterType[] {
    const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    if (!text.trim()) return []

    const lines = text.split('\n')
    const marks: { line: number; title: string }[] = []
    let inCodeBlock = false

    lines.forEach((line, index) => {
        const value = line.trim()
        if (value.startsWith('```')) {
            inCodeBlock = !inCodeBlock
            return
        }
        if (inCodeBlock || !value || value.length > 80) return

        const md = value.match(MD_HEADING)
        if (md) {
            const title = md[2].trim()
            if (title) marks.push({ line: index, title })
            return
        }
        if (CN_CHAPTER.test(value) || EN_CHAPTER.test(value)) {
            marks.push({ line: index, title: value })
        }
    })

    if (!marks.length) {
        return [{ title: fallbackTitle, content: text.trim() }]
    }

    const chapters: ParsedChapterType[] = []
    const preface = lines.slice(0, marks[0].line).join('\n').trim()
    if (preface) chapters.push({ title: fallbackTitle, content: preface })

    marks.forEach((mark, index) => {
        const end = index + 1 < marks.length ? marks[index + 1].line : lines.length
        const content = lines.slice(mark.line + 1, end).join('\n').trim()
        chapters.push({ title: mark.title, content })
    })

    // heading-only sections carry no content
    return chapters.filter(chapter => chapter.content)
}
