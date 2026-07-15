import React from 'react'
import { TOKEN_COLOR, TOKENS } from '../tokens'

export function TokenBadge({ token, size = 24, showLabel = false }) {
  const c = TOKEN_COLOR[token] || TOKEN_COLOR['E']
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        style={{
          background: c.bg,
          color: c.text,
          width: size,
          height: size,
          borderRadius: 4,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: size * 0.5,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {token}
      </span>
      {showLabel && (
        <span style={{ fontSize: 12, color: '#54546A' }}>{c.label}</span>
      )}
    </span>
  )
}

export function TokenSequence({ seq, size = 26, gap = 3 }) {
  return (
    <div className="flex flex-wrap" style={{ gap }}>
      {seq.split('').map((tok, i) => (
        <TokenBadge key={i} token={tok} size={size} />
      ))}
    </div>
  )
}

export function TokenLegend({ compact = false }) {
  return (
    <div className={`flex flex-wrap ${compact ? 'gap-2' : 'gap-3'}`}>
      {TOKENS.map(tok => (
        <TokenBadge key={tok} token={tok} size={compact ? 20 : 24} showLabel />
      ))}
    </div>
  )
}

export function SectionHeader({ title, subtitle, tag }) {
  return (
    <div className="mb-8">
      {tag && (
        <div
          className="font-mono mb-2"
          style={{ fontSize: 10, letterSpacing: '0.14em', color: '#E0524A', textTransform: 'uppercase' }}
        >
          {tag}
        </div>
      )}
      <h2
        className="font-display font-semibold"
        style={{ fontSize: 28, color: '#1B1B2A', lineHeight: 1.15, letterSpacing: '-0.01em' }}
      >
        {title}
      </h2>
      {subtitle && (
        <p className="mt-2" style={{ fontSize: 14, color: '#54546A', lineHeight: 1.6, maxWidth: 600 }}>
          {subtitle}
        </p>
      )}
    </div>
  )
}

export function Stat({ label, value, sub }) {
  return (
    <div
      className="rounded-xl p-4"
      style={{ background: '#EFE8DC', border: '1px solid #DCD3C4' }}
    >
      <div style={{ fontSize: 11, color: '#A89F92', letterSpacing: '0.08em', textTransform: 'uppercase', fontFamily: "'IBM Plex Mono', monospace" }}>
        {label}
      </div>
      <div className="mt-1 font-display font-semibold" style={{ fontSize: 26, color: '#1B1B2A' }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 11, color: '#54546A', marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

export function Card({ children, className = '', style = {} }) {
  return (
    <div
      className={`rounded-2xl ${className}`}
      style={{
        background: '#FFFFFF',
        border: '1px solid #DCD3C4',
        boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

export function Tag({ children, color = '#E0524A' }) {
  return (
    <span
      className="font-mono inline-block px-2 py-0.5 rounded"
      style={{ background: color + '18', color, fontSize: 11, fontWeight: 600 }}
    >
      {children}
    </span>
  )
}