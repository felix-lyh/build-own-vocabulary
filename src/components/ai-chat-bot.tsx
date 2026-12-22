"use client"
import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, MessageCircle, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { streamGenerate, runAgent, parseAiPageContext, type AiMessage } from '@/request/ai'
import { $t } from '@/utils/index'
import { usePathname } from 'next/navigation'

interface ChatItem extends AiMessage {
    id: number
}

export default function AiChatBot() {
    const [open, setOpen] = useState(false)
    const [input, setInput] = useState('')
    const [messages, setMessages] = useState<ChatItem[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const listRef = useRef<HTMLDivElement | null>(null)
    const abortRef = useRef<AbortController | null>(null)
    const idRef = useRef(0)
    const [agentTurn, setAgentTurn] = useState(false)
    const pathname = usePathname()

    useEffect(() => () => abortRef.current?.abort(), [])

    useEffect(() => {
        if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
    }, [messages, loading, error, open])

    const closeChat = () => {
        setOpen(false)
        abortRef.current?.abort()
        abortRef.current = null
        setLoading(false)
    }

    const sendMessage = async () => {
        const text = input.trim()
        if (!text || loading) return

        setInput('')
        setError('')
        const userMessage: ChatItem = { id: ++idRef.current, role: 'user', content: text }
        const conversation = [...messages, userMessage]
        setMessages(conversation)
        setLoading(true)

        const assistantId = ++idRef.current
        setMessages(previous => [...previous, { id: assistantId, role: 'assistant', content: '' }])

        const controller = new AbortController()
        abortRef.current = controller
        try {
            const page = parseAiPageContext(pathname)
            if (page) {
                setAgentTurn(true)
                const { text: reply } = await runAgent(conversation, page, controller.signal)
                setMessages(previous => previous.map(message =>
                    message.id === assistantId ? { ...message, content: reply || $t('ai.chat.empty_reply') } : message
                ))
            } else {
                setAgentTurn(false)
                const transcript = conversation
                    .map(message => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`)
                    .join('\n')
                const prompt = `${$t('ai.chat.system')}\n\n${transcript}\n\nAssistant:`
                await streamGenerate(prompt, delta => {
                    setMessages(previous => previous.map(message =>
                        message.id === assistantId ? { ...message, content: message.content + delta } : message
                    ))
                }, controller.signal)
                setMessages(previous => previous.map(message =>
                    message.id === assistantId && !message.content
                        ? { ...message, content: $t('ai.chat.empty_reply') }
                        : message
                ))
            }
        } catch (caught) {
            if (!controller.signal.aborted) {
                setError(caught instanceof Error ? caught.message : $t('ai.chat.error'))
            }
        } finally {
            if (abortRef.current === controller) abortRef.current = null
            setAgentTurn(false)
            setLoading(false)
        }
    }

    const waitingForFirstDelta = loading && !messages.some(message => message.role === 'assistant' && message.content)

    if (!open) {
        return (
            <Button
                type='button'
                size='icon'
                onClick={() => setOpen(true)}
                aria-label={$t('ai.chat.open')}
                title={$t('ai.chat.open')}
                className='fixed bottom-20 right-4 z-[60] h-12 w-12 rounded-full shadow-lg md:bottom-6 md:right-6'
            >
                <MessageCircle className='h-6 w-6' />
            </Button>
        )
    }

    return (
        <div className='fixed bottom-20 right-4 z-[60] flex h-[min(520px,calc(100vh-140px))] w-[calc(100%-2rem)] max-w-[380px] flex-col overflow-hidden rounded-2xl border border-app-border bg-surface shadow-2xl md:bottom-6 md:right-6'>
            <div className='flex items-center gap-2 border-b border-app-border px-4 py-3'>
                <span className='flex h-8 w-8 items-center justify-center rounded-full bg-[#E6F6F4] text-[#0E8C74]'>
                    <Bot className='h-4 w-4' />
                </span>
                <div className='min-w-0 flex-1'>
                    <p className='truncate text-sm font-semibold text-on-surface'>{$t('ai.chat.title')}</p>
                    <p className='truncate text-xs text-app-fg-muted'>{$t('ai.chat.subtitle')}</p>
                </div>
                <Button type='button' size='icon' variant='ghost' onClick={closeChat} aria-label={$t('ai.chat.close')}>
                    <X className='h-4 w-4' />
                </Button>
            </div>

            <div ref={listRef} role='log' aria-live='polite' className='min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3'>
                {!messages.length &&
                    <p className='rounded-xl bg-surface-muted px-3 py-2 text-sm text-app-fg-muted'>
                        {$t('ai.chat.empty')}
                    </p>
                }
                {messages.filter(message => !(message.role === 'assistant' && !message.content)).map(message => (
                    <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm leading-relaxed ${message.role === 'user' ? 'bg-primary text-primary-foreground' : 'border border-app-border bg-surface-muted text-on-surface'}`}>
                            {message.content}
                        </div>
                    </div>
                ))}
                {waitingForFirstDelta &&
                    <div className='flex justify-start'>
                        <div className='flex items-center gap-2 rounded-xl border border-app-border bg-surface-muted px-3 py-2 text-xs text-app-fg-muted'>
                            <Loader2 className='h-3 w-3 animate-spin' />
                            {agentTurn ? $t('ai.chat.agent_thinking') : $t('ai.chat.thinking')}
                        </div>
                    </div>
                }
                {!!error &&
                    <p className='rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600'>{error}</p>
                }
            </div>

            <div className='border-t border-app-border p-3'>
                <div className='flex items-end gap-2'>
                    <Textarea
                        rows={1}
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault()
                                void sendMessage()
                            }
                        }}
                        placeholder={$t('ai.chat.placeholder')}
                        aria-label={$t('ai.chat.placeholder')}
                        className='max-h-28 min-h-10 flex-1 resize-none'
                    />
                    <Button
                        type='button'
                        size='icon'
                        onClick={() => void sendMessage()}
                        disabled={!input.trim() || loading}
                        aria-label={$t('ai.chat.send')}
                    >
                        <Send className='h-4 w-4' />
                    </Button>
                </div>
            </div>
        </div>
    )
}
