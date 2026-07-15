import React, { useMemo } from 'react'
import { TOKEN_COLOR, TOKENS } from '../tokens'

// Generate a random plausible-looking drama sequence
function randomSeq(len, seed) {
  // weighted token distribution (M is most common)
  const WEIGHTS = [0.32, 0.12, 0.10, 0.09, 0.12, 0.08, 0.09, 0.08]
  const cum = WEIGHTS.reduce((acc, w, i) => {
    acc.push((acc[i - 1] || 0) + w)
    return acc
  }, [])
  let s = seed
  const rnd = () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff }
  return Array.from({ length: len }, () => {
    const r = rnd()
    const ti = cum.findIndex(c => r < c)
    return TOKENS[ti >= 0 ? ti : TOKENS.length - 1]
  })
}

// One film-strip row
function Strip({ seq, y, opacity, speed, reverse, size = 22 }) {
  // double it so the scroll is seamless
  const doubled = [...seq, ...seq]
  const cls = reverse ? 'animate-driftReverse' : (speed === 'slow' ? 'animate-driftSlow' : 'animate-drift')

  return (
    <div
      className={`absolute flex gap-[3px] ${cls} whitespace-nowrap`}
      style={{ top: y, opacity, willChange: 'transform' }}
    >
      {doubled.map((tok, i) => {
        const c = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
        return (
          <div
            key={i}
            style={{
              background: c.bg,
              color: c.text,
              width: size,
              height: size,
              borderRadius: 3,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: size * 0.5,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {tok}
          </div>
        )
      })}
    </div>
  )
}

export default function AnimatedBackground() {
  const strips = useMemo(() => {
    const rows = []
    const configs = [
      { y: '3%',  opacity: 0.06, len: 60, speed: 'normal',  reverse: false, seed: 1 },
      { y: '10%', opacity: 0.05, len: 55, speed: 'slow',    reverse: true,  seed: 2 },
      { y: '19%', opacity: 0.07, len: 65, speed: 'normal',  reverse: false, seed: 3 },
      { y: '27%', opacity: 0.04, len: 50, speed: 'slow',    reverse: true,  seed: 4 },
      { y: '35%', opacity: 0.06, len: 58, speed: 'normal',  reverse: false, seed: 5 },
      { y: '43%', opacity: 0.05, len: 62, speed: 'slow',    reverse: false, seed: 6 },
      { y: '51%', opacity: 0.07, len: 54, speed: 'normal',  reverse: true,  seed: 7 },
      { y: '59%', opacity: 0.05, len: 60, speed: 'slow',    reverse: false, seed: 8 },
      { y: '67%', opacity: 0.06, len: 56, speed: 'normal',  reverse: true,  seed: 9 },
      { y: '75%', opacity: 0.04, len: 64, speed: 'slow',    reverse: false, seed: 10 },
      { y: '83%', opacity: 0.07, len: 50, speed: 'normal',  reverse: true,  seed: 11 },
      { y: '91%', opacity: 0.05, len: 58, speed: 'slow',    reverse: false, seed: 12 },
    ]
    configs.forEach((c, i) => {
      rows.push(<Strip key={i} seq={randomSeq(c.len, c.seed)} {...c} />)
    })
    return rows
  }, [])

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden"
      aria-hidden="true"
      style={{ zIndex: 0 }}
    >
      {strips}
      {/* Subtle radial vignette so the centre is always readable */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse 70% 60% at 50% 50%, transparent 30%, #F7F2EA 100%)',
        }}
      />
    </div>
  )
}