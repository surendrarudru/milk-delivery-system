import { useEffect, useState } from 'react'

export default function GlassThemeToggle() {
  const [dark, setDark] = useState(() => localStorage.getItem('mm_glass_theme') === 'dark')

  useEffect(() => {
    const root = document.documentElement
    if (dark) {
      root.classList.add('dark-glass')
      localStorage.setItem('mm_glass_theme', 'dark')
    } else {
      root.classList.remove('dark-glass')
      localStorage.setItem('mm_glass_theme', 'light')
    }
  }, [dark])

  return (
    <button
      type="button"
      onClick={() => setDark(d => !d)}
      title="Switch Light / Dark Liquid Glass"
      style={{
        position: 'fixed',
        bottom: '18px',
        right: '18px',
        zIndex: 9999,
        padding: '10px 16px',
        borderRadius: '999px',
        border: '1px solid rgba(255,255,255,0.45)',
        background: dark ? 'rgba(15, 23, 42, 0.82)' : 'rgba(255, 255, 255, 0.82)',
        backdropFilter: 'blur(16px) saturate(180%)',
        WebkitBackdropFilter: 'blur(16px) saturate(180%)',
        color: dark ? '#f8fafc' : '#0f4c2e',
        fontWeight: 800,
        fontSize: '13px',
        boxShadow: '0 10px 26px rgba(0,0,0,0.22)',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '7px'
      }}
    >
      <span>{dark ? '☀️' : '🌙'}</span>
      <span>{dark ? 'Light Glass' : 'Dark Glass'}</span>
    </button>
  )
}