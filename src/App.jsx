import { useEffect, useRef, useState } from 'react'
import { supabase, isSupabaseConfigured } from './supabaseClient'

const CACHE_KEY = 'trefnu.captures.v1'

// --- Local cache helpers -----------------------------------------------------
// We keep the last-seen list in localStorage so the app shows your already
// loaded items instantly on launch and while offline.
function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function writeCache(items) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(items))
  } catch {
    // Ignore quota / private-mode errors — the cache is a nicety, not critical.
  }
}

// --- Time formatting ---------------------------------------------------------
function formatTime(iso) {
  const date = new Date(iso)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const time = date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
  if (sameDay) return `Today, ${time}`

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`

  const datePart = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  })
  return `${datePart}, ${time}`
}

export default function App() {
  const [items, setItems] = useState(() => readCache())
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const textareaRef = useRef(null)

  // Track connectivity so we can show a gentle offline notice.
  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  // Initial load + realtime sync across devices.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setError('Supabase isn’t configured yet. Add your keys to .env (see README).')
      return
    }

    let active = true

    async function load() {
      const { data, error: err } = await supabase
        .from('captures')
        .select('id, text, created_at')
        .order('created_at', { ascending: false })

      if (!active) return
      if (err) {
        // Likely offline — keep showing the cached list.
        setError(online ? 'Couldn’t reach the server. Showing your saved copy.' : '')
        return
      }
      setError('')
      setItems(data)
      writeCache(data)
    }

    load()

    // Live updates: anything inserted/deleted on another device shows up here.
    const channel = supabase
      .channel('captures-changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'captures' },
        (payload) => {
          setItems((prev) => {
            if (prev.some((i) => i.id === payload.new.id)) return prev
            const next = [payload.new, ...prev]
            writeCache(next)
            return next
          })
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'captures' },
        (payload) => {
          setItems((prev) => {
            const next = prev.filter((i) => i.id !== payload.old.id)
            writeCache(next)
            return next
          })
        },
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSave(e) {
    e.preventDefault()
    const value = text.trim()
    if (!value || saving) return

    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase isn’t configured yet. Add your keys to .env (see README).')
      return
    }

    setSaving(true)
    setError('')

    const { data, error: err } = await supabase
      .from('captures')
      .insert({ text: value })
      .select('id, text, created_at')
      .single()

    if (err) {
      setError('Couldn’t save right now. Check your connection and try again.')
      setSaving(false)
      return
    }

    setItems((prev) => {
      if (prev.some((i) => i.id === data.id)) return prev
      const next = [data, ...prev]
      writeCache(next)
      return next
    })
    setText('')
    setSaving(false)
    textareaRef.current?.focus()
  }

  async function handleDelete(id) {
    // Optimistic removal — restore on failure.
    const previous = items
    const next = items.filter((i) => i.id !== id)
    setItems(next)
    writeCache(next)

    if (!supabase) return

    const { error: err } = await supabase.from('captures').delete().eq('id', id)
    if (err) {
      setError('Couldn’t delete that. Restored it for now.')
      setItems(previous)
      writeCache(previous)
    }
  }

  // Cmd/Ctrl + Enter saves, for fast capture on a keyboard.
  function handleKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      handleSave(e)
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1 className="title">Trefnu</h1>
        <p className="subtitle">Capture a thought.</p>
      </header>

      <form className="capture" onSubmit={handleSave}>
        <textarea
          ref={textareaRef}
          className="capture-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="What’s on your mind?"
          rows={4}
          autoFocus
          aria-label="Capture a thought, task or note"
        />
        <button
          type="submit"
          className="capture-button"
          disabled={!text.trim() || saving}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>

      {!online && (
        <p className="notice notice-offline">
          You’re offline. Showing saved items — new captures will need a connection.
        </p>
      )}
      {error && <p className="notice notice-error">{error}</p>}

      <ul className="list">
        {items.length === 0 && !error ? (
          <li className="empty">Nothing yet. Your captures will appear here.</li>
        ) : (
          items.map((item) => (
            <li key={item.id} className="item">
              <div className="item-body">
                <p className="item-text">{item.text}</p>
                <time className="item-time" dateTime={item.created_at}>
                  {formatTime(item.created_at)}
                </time>
              </div>
              <button
                className="item-delete"
                onClick={() => handleDelete(item.id)}
                aria-label="Delete this capture"
                title="Delete"
              >
                {/* Trash icon */}
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}
