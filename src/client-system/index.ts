'use client'
import { useEffect, useRef, useState } from 'react'

type NavigatorWithHints = Navigator & {
    userAgentData?: { platform?: string }
}

// prefer the modern hint, then the legacy platform/UA strings
const isMacDevice = () => {
    if (typeof navigator === 'undefined') return false
    const nav = navigator as NavigatorWithHints
    const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || ''
    return /Mac|iPhone|iPad|iPod/i.test(platform)
}

const modifierKeyPrefix = () => isMacDevice() ? '⌘' : 'Ctrl'

const saveShortcutLabel = () => `${modifierKeyPrefix()}S`

// render 'Ctrl' on the server, then switch after mount so hydration stays stable
const useModifierKeyPrefix = () => {
    const [prefix, setPrefix] = useState('Ctrl')
    useEffect(() => {
        setPrefix(modifierKeyPrefix())
    }, [])
    return prefix
}

const useSaveShortcutLabel = () => {
    const prefix = useModifierKeyPrefix()
    return `${prefix}S`
}

// accept either modifier so an external keyboard never blocks saving
const useSaveShortcut = (onSave: () => void, enabled = true) => {
    const onSaveRef = useRef(onSave)
    useEffect(() => {
        onSaveRef.current = onSave
    }, [onSave])

    useEffect(() => {
        if (!enabled) return
        const handler = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey)) return
            if (event.key.toLowerCase() !== 's') return
            event.preventDefault()
            onSaveRef.current()
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [enabled])
}

export {
    isMacDevice,
    modifierKeyPrefix,
    saveShortcutLabel,
    useModifierKeyPrefix,
    useSaveShortcutLabel,
    useSaveShortcut,
}

export default {
    isMac: isMacDevice,
    modifierKeyPrefix,
    saveShortcutLabel,
    useModifierKeyPrefix,
    useSaveShortcutLabel,
    useSaveShortcut,
}
