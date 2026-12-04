import React, { useMemo, useState } from 'react'
import { TOKEN_COLOR, CLUSTER_COLOR } from '../tokens'
import { useApp, titleOf } from '../AppState'

function MiniStrip({ seq, size = 11 }) {
  return (
    <div className="flex" style={{ gap: 2 }}>
      {seq.split('').map((t, i) => (
        <div
          key={i}
          style={{ width: size, height: size, borderRadius: 2, background: (TOKEN_COLOR[t] || TOKEN_COLOR['-']).bg }}
        />
      ))}
    </div>
  )
}

function DramaCard({ name, on, onToggle }) {
  const { data } = useApp()
  const ci = data.msa.names.indexOf(name)
  const cl = data.clustering.labels[ci]
  const clr = CLUSTER_COLOR[(cl - 1) % CLUSTER_COLOR.length]
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      className="text-left rounded-xl px-3.5 py-3 transition-all"
      style={{
        background: on ? '#1B1B2A' : '#FFFFFF',
        border: `1.5px solid ${on ? '#1B1B2A' : '#DCD3C4'}`,
        boxShadow: on ? '0 4px 14px rgba(27,27,42,0.18)' : '0 1px 3px rgba(0,0,0,0.04)',
      }}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div
            className="font-semibold truncate"
            style={{ fontSize: 13, color: on ? '#F7F2EA' : '#1B1B2A' }}
            title={titleOf(name)}
          >
            {titleOf(name)}
          </div>
          <div className="flex items-center gap-2 mt-0.5 font-mono" style={{ fontSize: 10, color: on ? '#A89F92' : '#A89F92' }}>
            <span className="inline-block rounded-full" style={{ width: 7, height: 7, background: clr }} />
            <span>C{cl}</span>
            <span>·</span>
            <span>{data.ratings[name]}★</span>
          </div>
        </div>
        <div
          className="flex items-center justify-center flex-shrink-0 rounded-full"
          style={{
            width: 20, height: 20, fontSize: 11, fontWeight: 700,
            background: on ? '#E0524A' : 'transparent',
            border: `1.5px solid ${on ? '#E0524A' : '#DCD3C4'}`,
            color: '#fff',
          }}
        >
          {on ? '✓' : ''}
        </div>
      </div>
      <div className="mt-2.5">
        <MiniStrip seq={data.msa.normalized[name]} />
      </div>
    </button>
  )
}

function Chip({ children, onClick, active, color }) {
  return (
    <button
      onClick={onClick}
      className="px-3 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1.5"
      style={{
        background: active ? '#1B1B2A' : '#EFE8DC',
        color: active ? '#F7F2EA' : '#54546A',
        border: `1.5px solid ${active ? '#1B1B2A' : '#DCD3C4'}`,
      }}
    >
      {color && <span className="inline-block rounded-full" style={{ width: 7, height: 7, background: color }} />}
      {children}
    </button>
  )
}

export default function DramaPicker({ maxHeight }) {
  const { data, all, selected, isSelected, toggle, setSelection, clear } = useApp()
  const [q, setQ] = useState('')

  const clusters = useMemo(() => {
    const out = {}
    all.forEach((n, i) => {
      const c = data.clustering.labels[i]
      ;(out[c] = out[c] || []).push(n)
    })
    return Object.entries(out)
      .map(([c, members]) => [Number(c), members])
      .filter(([, m]) => m.length > 1)
      .sort((a, b) => a[0] - b[0])
  }, [all, data])

  const topRated = useMemo(() => all.filter(n => data.ratings[n] >= 9.0), [all, data])

  const shown = all.filter(n => {
    const s = q.trim().toLowerCase()
    return !s || titleOf(n).toLowerCase().includes(s) || n.toLowerCase().includes(s)
  })

  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x))
  const surprise = () => {
    const pool = [...all]
    const pick = []
    while (pick.length < 4) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
    setSelection(pick)
  }

  return (
    <div>
      {/* Quick picks */}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="font-mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>QUICK PICKS</span>
        <Chip onClick={() => setSelection(topRated)} active={same(selected, topRated)}>Rated 9.0+</Chip>
        <Chip onClick={surprise}>🎲 Surprise me</Chip>
        <Chip onClick={() => setSelection(all)} active={selected.length === all.length}>All {all.length}</Chip>
        {selected.length > 0 && (
          <button onClick={clear} className="text-xs ml-1" style={{ color: '#A89F92' }}>× clear</button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="font-mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>NARRATIVE FAMILIES</span>
        {clusters.map(([c, members]) => (
          <Chip
            key={c}
            color={CLUSTER_COLOR[(c - 1) % CLUSTER_COLOR.length]}
            active={same(selected, members)}
            onClick={() => setSelection(members)}
          >
            C{c} · {members.length}
          </Chip>
        ))}
      </div>

      {/* Search */}
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Search dramas…"
        className="w-full rounded-lg px-3 py-2 outline-none mb-4"
        style={{ background: '#fff', border: '1.5px solid #DCD3C4', fontSize: 13, color: '#1B1B2A' }}
      />

      {/* Grid */}
      <div
        className="grid gap-2.5 overflow-y-auto pr-1"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', maxHeight }}
      >
        {shown.map(n => (
          <DramaCard key={n} name={n} on={isSelected(n)} onToggle={() => toggle(n)} />
        ))}
        {shown.length === 0 && (
          <div style={{ fontSize: 13, color: '#A89F92' }}>No drama matches “{q}”.</div>
        )}
      </div>
    </div>
  )
}
