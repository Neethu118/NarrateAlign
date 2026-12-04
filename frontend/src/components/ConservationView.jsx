import React, { useState } from 'react'
import { TOKEN_COLOR, TOKENS } from '../tokens'
import { SectionHeader, Card, Stat, Tag } from './UI'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'

function ConservationBar({ pos, raw, corrected, dominant, bg, isConserved, hovered, onHover }) {
  const c = TOKEN_COLOR[dominant] || TOKEN_COLOR['E']
  const maxH = 120
  const rawH = Math.max(2, raw * maxH)
  const bgH  = Math.max(2, (bg[dominant] || 0) * maxH)

  return (
    <div
      className="flex flex-col items-center cursor-default group"
      style={{ width: 36, flexShrink: 0 }}
      onMouseEnter={() => onHover(pos)}
      onMouseLeave={() => onHover(null)}
    >
      {/* Hover tooltip */}
      {hovered && (
        <div
          className="absolute z-20 -top-24 left-1/2 -translate-x-1/2 rounded-lg px-3 py-2 shadow-lg text-xs whitespace-nowrap"
          style={{ background: '#1B1B2A', color: '#F7F2EA', pointerEvents: 'none' }}
        >
          <div className="font-mono font-bold">{dominant}</div>
          <div>raw: {(raw * 100).toFixed(0)}%</div>
          <div>bg: {((bg[dominant] || 0) * 100).toFixed(0)}%</div>
          <div>corrected: {corrected > 0 ? '+' : ''}{(corrected * 100).toFixed(0)}%</div>
        </div>
      )}

      {/* Bar */}
      <div className="relative flex items-end justify-center" style={{ height: maxH, width: 28 }}>
        {/* Background frequency line */}
        <div
          className="absolute w-full opacity-30"
          style={{
            height: bgH,
            background: '#A89F92',
            borderRadius: '2px 2px 0 0',
            bottom: 0,
          }}
        />
        {/* Observed frequency bar */}
        <div
          style={{
            height: rawH,
            width: 20,
            background: c.bg,
            borderRadius: '3px 3px 0 0',
            transition: 'height 0.3s ease, filter 0.15s',
            filter: hovered ? 'brightness(1.1)' : 'brightness(1)',
            boxShadow: isConserved ? `0 0 8px ${c.bg}80` : 'none',
          }}
        />
      </div>

      {/* Token label */}
      <div
        className="font-mono text-center mt-1"
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: isConserved ? c.bg : '#A89F92',
        }}
      >
        {dominant}
      </div>
      <div
        className="font-mono text-center"
        style={{ fontSize: 9, color: '#C9BFB0' }}
      >
        W{pos + 1}
      </div>
    </div>
  )
}

export default function ConservationView({ data }) {
  const { conservation } = data
  const { raw, dominant, corrected, background, backbone, positionCounts } = conservation
  const [hovered, setHovered] = useState(null)
  const { selected, selectedIdx } = useApp()
  const aligned = data.msa.aligned

  const maxCorr = Math.max(...corrected)
  const mostConservedIdx = corrected.indexOf(maxCorr)

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 1 · Conservation Analysis"
        title="Structural Conservation"
        subtitle="Each alignment position is scored by how often the dominant token appears above its corpus-wide background frequency. Positions above the threshold form the conserved narrative backbone."
      />

      <ScopeBar />

      <div className="grid grid-cols-4 gap-3 mb-8">
        <Stat label="Alignment positions" value={raw.length} />
        <Stat label="Conserved backbone" value={backbone.length} sub="corrected > 0.20" />
        <Stat
          label="Peak conservation"
          value={`${(maxCorr * 100).toFixed(0)}%`}
          sub={`above background at W${mostConservedIdx + 1}`}
        />
        <Stat
          label="Dominant token"
          value={dominant[mostConservedIdx]}
          sub={TOKEN_COLOR[dominant[mostConservedIdx]]?.label}
        />
      </div>

      {/* Your dramas vs the backbone */}
      <Card className="p-6 mb-6">
        <h3 className="font-body font-semibold mb-1" style={{ fontSize: 14, color: '#1B1B2A' }}>
          Your dramas vs the backbone
        </h3>
        <p style={{ fontSize: 12, color: '#A89F92', marginBottom: 16 }}>
          At each conserved position, does the drama hit the corpus-dominant token?
        </p>
        <div className="overflow-x-auto">
          <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
            <thead>
              <tr>
                <th />
                {backbone.map(b => {
                  const c = TOKEN_COLOR[b.token] || TOKEN_COLOR['E']
                  return (
                    <th key={b.position} style={{ padding: '0 6px 8px', textAlign: 'center' }}>
                      <div className="font-mono" style={{ fontSize: 9, color: '#A89F92' }}>W{b.position}</div>
                      <div className="font-mono" style={{ fontSize: 11, fontWeight: 700, color: c.bg }}>expects {b.token}</div>
                    </th>
                  )
                })}
                <th style={{ padding: '0 0 8px 12px', textAlign: 'right', fontSize: 10, color: '#A89F92' }} className="font-mono">MATCH</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((name, ri) => {
                const seq = aligned[selectedIdx[ri]]
                const hits = backbone.filter(b => seq[b.position - 1] === b.token).length
                return (
                  <tr key={name} style={{ borderTop: '1px solid #F7F2EA' }}>
                    <td style={{ padding: '6px 12px 6px 0', fontSize: 12, color: '#1B1B2A', whiteSpace: 'nowrap' }}>{titleOf(name)}</td>
                    {backbone.map(b => {
                      const tok = seq[b.position - 1]
                      const c = TOKEN_COLOR[tok] || TOKEN_COLOR['-']
                      const hit = tok === b.token
                      return (
                        <td key={b.position} style={{ padding: '4px 6px', textAlign: 'center' }}>
                          <div
                            title={`${titleOf(name)} at W${b.position}: ${tok} (${hit ? 'matches' : 'differs from'} backbone ${b.token})`}
                            style={{
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              width: 28, height: 28, borderRadius: 4,
                              background: c.bg, color: c.text,
                              fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 700,
                              outline: hit ? '2px solid #1B1B2A' : 'none', outlineOffset: 1,
                              opacity: hit ? 1 : 0.45,
                            }}
                          >
                            {tok}
                          </div>
                        </td>
                      )
                    })}
                    <td className="font-mono" style={{ padding: '4px 0 4px 12px', textAlign: 'right', fontSize: 12, fontWeight: 600, color: hits >= backbone.length / 2 ? '#2D8B85' : '#A89F92' }}>
                      {hits}/{backbone.length}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Bar chart */}
      <Card className="p-6 mb-6">
        <div className="flex items-center gap-4 mb-4">
          <h3 className="font-body font-semibold" style={{ fontSize: 14, color: '#1B1B2A' }}>
            Conservation per alignment position <span style={{ color: '#A89F92', fontWeight: 400 }}>· full corpus</span>
          </h3>
          <div className="flex items-center gap-3 ml-auto">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-sm" style={{ background: '#DCD3C4' }} />
              <span style={{ fontSize: 11, color: '#A89F92' }}>background freq</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-sm" style={{ background: '#E0524A' }} />
              <span style={{ fontSize: 11, color: '#A89F92' }}>observed freq</span>
            </div>
          </div>
        </div>

        {/* Threshold line annotation */}
        <div className="relative">
          <div className="overflow-x-auto">
            <div className="flex gap-2 pt-8 pb-2 px-2 relative" style={{ minWidth: raw.length * 40 }}>
              {raw.map((r, i) => (
                <ConservationBar
                  key={i}
                  pos={i}
                  raw={r}
                  corrected={corrected[i]}
                  dominant={dominant[i]}
                  bg={background}
                  isConserved={corrected[i] > 0.20}
                  hovered={hovered === i}
                  onHover={setHovered}
                />
              ))}
            </div>
          </div>

          {/* Threshold annotation */}
          <div
            className="absolute pointer-events-none"
            style={{
              top: 8 + (1 - 0.50) * 120,
              left: 0,
              right: 0,
              borderTop: '1px dashed #DCD3C4',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 4,
            }}
          >
            <span style={{ fontSize: 9, color: '#C9BFB0', background: '#fff', padding: '0 4px', fontFamily: "'IBM Plex Mono', monospace" }}>
              50%
            </span>
          </div>
        </div>
      </Card>

      {/* Backbone sequence */}
      <Card className="p-6 mb-6">
        <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
          Conserved narrative backbone <span style={{ color: '#A89F92', fontWeight: 400 }}>· full corpus</span>
        </h3>
        <div className="flex flex-wrap gap-2 items-center">
          {backbone.map((b, i) => {
            const c = TOKEN_COLOR[b.token] || TOKEN_COLOR['E']
            return (
              <React.Fragment key={i}>
                {i > 0 && (
                  <svg width="16" height="10" viewBox="0 0 16 10">
                    <path d="M2 5h12M10 2l4 3-4 3" stroke="#DCD3C4" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                )}
                <div
                  className="flex flex-col items-center gap-1"
                  title={`${b.token} — ${c.label} — corrected ${(b.score * 100).toFixed(0)}%`}
                >
                  <div
                    style={{
                      background: c.bg,
                      color: c.text,
                      width: 36,
                      height: 36,
                      borderRadius: 6,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: 15,
                      fontWeight: 700,
                      boxShadow: `0 2px 8px ${c.bg}50`,
                    }}
                  >
                    {b.token}
                  </div>
                  <div style={{ fontSize: 9, color: '#A89F92', fontFamily: "'IBM Plex Mono', monospace" }}>
                    W{b.position}
                  </div>
                </div>
              </React.Fragment>
            )
          })}
        </div>
        <p className="mt-4" style={{ fontSize: 13, color: '#54546A', lineHeight: 1.6 }}>
          {backbone.length > 0
            ? `The conserved backbone shows that K-dramas consistently follow a structural pattern: early Misunderstanding windows, followed by a Confession at window ${backbone.find(b => b.token === 'C')?.position || '—'}. This is the empirically derived "formula."` 
            : 'No positions exceed the 0.20 threshold — try expanding the corpus.'}
        </p>
      </Card>

      {/* Per-token frequency table */}
      <Card className="p-6">
        <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
          Background token frequencies <span style={{ color: '#A89F92', fontWeight: 400 }}>· full corpus</span>
        </h3>
        <div className="flex flex-wrap gap-3">
          {Object.entries(background)
            .sort((a, b) => b[1] - a[1])
            .map(([tok, freq]) => {
              const c = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
              return (
                <div
                  key={tok}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: '#F7F2EA', border: '1px solid #EFE8DC' }}
                >
                  <div
                    style={{
                      background: c.bg,
                      color: c.text,
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10,
                      fontWeight: 700,
                      fontFamily: "'IBM Plex Mono', monospace",
                    }}
                  >
                    {tok}
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#1B1B2A' }}>
                      {(freq * 100).toFixed(1)}%
                    </div>
                    <div style={{ fontSize: 10, color: '#A89F92' }}>{c.label}</div>
                  </div>
                </div>
              )
            })}
        </div>
      </Card>
    </div>
  )
}