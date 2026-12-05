import { titleFromFileName } from './reading'

/** Render page 1 of a PDF into a small JPEG suitable for the reading shelf. */
export async function generatePdfCover(source: Blob, fileName: string): Promise<File | null> {
    try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await source.arrayBuffer()) }).promise
        const page = await pdf.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: Math.min(2, 640 / Math.max(base.width, 1)) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const context = canvas.getContext('2d')
        if (!context) {
            await pdf.destroy()
            return null
        }
        await page.render({ canvasContext: context, viewport }).promise
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
        await pdf.destroy()
        if (!blob) return null
        return new File([blob], `${titleFromFileName(fileName)}-cover.jpg`, { type: 'image/jpeg' })
    } catch {
        return null
    }
}
