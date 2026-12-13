'use client';
import { useEffect, useRef } from 'react';

// Vocabulary-flavoured words for the background field.
const WORDS = [
    'serendipity', 'ephemeral', 'ubiquitous', 'eloquent', 'resilient', 'pragmatic',
    'meticulous', 'ambiguous', 'lucid', 'coherent', 'tenacious', 'candid',
    'fervent', 'benign', 'astute', 'profound', 'vivid', 'quaint', 'brisk',
    'somber', 'nimble', 'ornate', 'stark', 'serene', 'lexicon', 'syntax',
    'syllable', 'phoneme', 'grammar', 'idiom', 'fluent', 'accent', 'dialect',
    'etymology', 'semantics', 'rhetoric', 'prose', 'verse', 'mnemonic',
    'cognition', 'memorize', 'recall', 'practice', 'focus', 'learn',
    'words', 'vocab', 'phrase', 'verb', 'noun', 'adjective',
    'neural', 'synapse', 'cortex', 'matrix', 'cyber', 'nexus', 'orbit',
    'cipher', 'vector', 'plasma', 'nebula', 'pulse', 'binary', 'delta',
    'sigma', 'theta', 'omega', 'node', 'stream', 'signal', 'kernel',
];

const TEXT_RGB = '150, 220, 205';
const HIGHLIGHT_COLOR = '#DFFFF6';

interface FloatingWord {
    text: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    alpha: number;
    phase: number;
    bob: number;
    highlightUntil: number;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pickWord = () => WORDS[Math.floor(Math.random() * WORDS.length)];

export default function WordsRain({ className }: { className?: string }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let width = 0;
        let height = 0;
        let words: FloatingWord[] = [];
        let rafId = 0;
        let lastTime = 0;
        let running = false;
        let nextHighlight = 0;

        const createWord = (scatter = false): FloatingWord => ({
            text: pickWord(),
            x: random(0, width),
            y: scatter ? random(0, height) : random(height * 0.4, height),
            vx: random(-5, 5),
            vy: random(-9, -3),
            size: Math.round(random(11, 17)),
            alpha: random(0.08, 0.22),
            phase: random(0, Math.PI * 2),
            bob: random(0.4, 1),
            highlightUntil: 0,
        });

        const setup = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            canvas.width = Math.max(1, Math.floor(width * dpr));
            canvas.height = Math.max(1, Math.floor(height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            const count = Math.max(12, Math.min(42, Math.round((width * height) / 26000)));
            words = Array.from({ length: count }, () => createWord(true));
        };

        const draw = (now: number, dt: number) => {
            ctx.clearRect(0, 0, width, height);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (!prefersReducedMotion && now > nextHighlight) {
                const target = words[Math.floor(Math.random() * words.length)];
                if (target) target.highlightUntil = now + random(1800, 3200);
                nextHighlight = now + random(2800, 5200);
            }

            for (const word of words) {
                if (!prefersReducedMotion) {
                    word.x += word.vx * dt;
                    word.y += word.vy * dt;

                    const margin = 96;
                    if (word.x < -margin) word.x = width + margin;
                    if (word.x > width + margin) word.x = -margin;
                    if (word.y < -margin) {
                        word.y = height + margin;
                        word.x = random(0, width);
                        word.text = pickWord();
                    }
                }

                const highlighted = word.highlightUntil > now;
                const breathe = 0.82 + Math.sin(now / 1400 + word.phase) * 0.18;
                const alpha = highlighted
                    ? Math.min(0.85, word.alpha * 3.4)
                    : word.alpha * breathe;

                ctx.font = `500 ${word.size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
                if (highlighted) {
                    ctx.shadowColor = `rgba(${TEXT_RGB}, 0.8)`;
                    ctx.shadowBlur = 14;
                    ctx.fillStyle = HIGHLIGHT_COLOR;
                } else {
                    ctx.shadowBlur = 0;
                    ctx.fillStyle = `rgba(${TEXT_RGB}, ${alpha})`;
                }

                const y = word.y + (prefersReducedMotion ? 0 : Math.sin((now / 900) * word.bob + word.phase) * 6);
                ctx.fillText(word.text, word.x, y);
                ctx.shadowBlur = 0;
            }
        };

        const tick = (time: number) => {
            if (!running) return;
            const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0.016;
            lastTime = time;
            draw(time, dt);
            rafId = requestAnimationFrame(tick);
        };

        const start = () => {
            if (running || prefersReducedMotion) return;
            running = true;
            lastTime = 0;
            rafId = requestAnimationFrame(tick);
        };

        const stop = () => {
            running = false;
            cancelAnimationFrame(rafId);
        };

        const handleVisibility = () => {
            if (document.hidden) stop();
            else start();
        };

        let resizeTimer: ReturnType<typeof setTimeout>;
        const handleResize = () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                stop();
                setup();
                if (prefersReducedMotion) draw(performance.now(), 0);
                else start();
            }, 150);
        };

        setup();
        if (prefersReducedMotion) draw(performance.now(), 0);
        else start();
        window.addEventListener('resize', handleResize);
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            stop();
            clearTimeout(resizeTimer);
            window.removeEventListener('resize', handleResize);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className={className ?? 'absolute inset-0 h-full w-full'}
        />
    );
}
