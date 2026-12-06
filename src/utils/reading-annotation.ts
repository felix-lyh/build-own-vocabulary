export const HIGHLIGHT_COLORS = [
    '#FFF3A3', // yellow
    '#B9F6CA', // green
    '#BBDEFB', // blue
    '#F8BBD0', // pink
    '#E1BEE7', // purple
    '#FFE0B2', // orange
] as const;

export type SelectedParagraphText = {
    paragraphIndex: number;
    start: number;
    end: number;
    text: string;
};

// count every character before the selection point inside this paragraph
const offsetWithin = (root: HTMLElement, node: Node, offset: number) => {
    if (!root.contains(node)) return -1;
    try {
        const range = document.createRange();
        range.selectNodeContents(root);
        range.setEnd(node, offset);
        return range.toString().length;
    } catch {
        return -1;
    }
};

const paragraphOf = (node: Node | null) => {
    if (!node) return null;
    const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
    return element?.closest('[data-paragraph-index]') as HTMLElement | null;
}

// map a browser text selection back to offsets in one rendered paragraph
export const readSelectedParagraphText = (): SelectedParagraphText | null => {
    if (typeof window === 'undefined') return null;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    if (!selection.anchorNode || !selection.focusNode) return null;

    const paragraph = paragraphOf(selection.anchorNode);
    if (!paragraph || paragraph !== paragraphOf(selection.focusNode)) return null;

    const paragraphIndex = Number(paragraph.dataset.paragraphIndex);
    if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) return null;

    const anchorOffset = offsetWithin(paragraph, selection.anchorNode, selection.anchorOffset);
    const focusOffset = offsetWithin(paragraph, selection.focusNode, selection.focusOffset);
    if (anchorOffset < 0 || focusOffset < 0) return null;

    let start = Math.min(anchorOffset, focusOffset);
    let end = Math.max(anchorOffset, focusOffset);
    const raw = (paragraph.textContent || '').slice(start, end);
    const leading = raw.length - raw.trimStart().length;
    const trailing = raw.length - raw.trimEnd().length;
    start += leading;
    end -= trailing;
    const text = raw.trim();
    if (!text || end <= start) return null;

    return { paragraphIndex, start, end, text };
};
