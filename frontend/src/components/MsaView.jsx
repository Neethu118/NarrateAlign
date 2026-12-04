import React, { useState } from 'react'
import { TOKEN_COLOR, TOKENS } from '../tokens'
import { SectionHeader, TokenLegend, Card, Stat, Tag } from './UI'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'

function GelCell({ tok, highlighted, dimmed }) {
  const c = TOKEN_COLOR[tok] || TOKEN_COLOR['-']
  return (
    <div
      title={`${tok} — ${c.label}`}
      style={{
        background: c.bg,
        color: c.text,
        width: 28,
        height: 28,
        borderRadius: 4,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 11,
        fontWeight: 700,
        flexShrink: 0,
        opacity: dimmed ? 0.22 : 1,
        outline: highlighted ? '2px solid #1B1B2A' : 'none',
        outlineOffset: 1,
        transition: 'transform 0.12s, box-shadow 0.12s, opacity 0.12s',
        cursor: 'default',
        userSelect: 'none',
      }}
      className="hover:scale-110 hover:z-10 hover:shadow-lg"
    >
      {tok}
    </div>
  )
}

export default function MsaView({ data }) {
  const { msa, conservation, ratings } = data
  const { aligned, alignmentLength } = msa
  const { selected: names, selectedIdx } = useApp()
  const [hoverToken, setHoverToken] = useState(null)
  const [hoverDrama, setHoverDrama] = useState(null)

  const positions = Array.from({ length: alignmentLength }, (_, i) => i)

  // Consensus from conservation.dominant
  const consensus = conservation.dominant

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 1 · Needleman-Wunsch + Progressive MSA"
        title="Multiple Sequence Alignment"
        subtitle="Each drama is compressed into a 10-window normalized sequence, then globally aligned using Needleman-Wunsch with affine gap penalties. The resulting MSA reveals the shared structural backbone of K-drama plots."
      />

      <ScopeBar />

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-3 mb-8">
        <Stat label="Dramas shown" value={names.length} sub="your selection" />
        <Stat label="Alignment length" value={alignmentLength} sub="positions (full corpus MSA)" />
        <Stat label="Backbone positions" value={conservation.backbone.length} sub="corrected score > 0.20" />
        <Stat
          label="Most conserved"
          value={`W${(conservation.corrected.indexOf(Math.max(...conservation.corrected)) + 1)}`}
          sub={`token ${conservation.dominant[conservation.corrected.indexOf(Math.max(...conservation.corrected))]}`}
        />
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2 mb-5 items-center">
        <span style={{ fontSize: 12, color: '#54546A' }}>Highlight:</span>
        {TOKENS.map(tok => {
          const c = TOKEN_COLOR[tok]
          const active = hoverToken === tok
          return (
            <button
              key={tok}
              onClick={() => setHoverToken(active ? null : tok)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold transition-all"
              style={{
                background: active ? c.bg : '#EFE8DC',
                color: active ? c.text : '#54546A',
                border: `1.5px solid ${active ? c.bg : '#DCD3C4'}`,
              }}
            >
              {tok}
              <span style={{ fontFamily: 'Inter', fontWeight: 400, fontSize: 10 }}>{c.label}</span>
            </button>
          )
        })}
        {hoverToken && (
          <button
            onClick={() => setHoverToken(null)}
            className="px-3 py-1 rounded-full text-xs"
            style={{ color: '#A89F92', fontSize: 11 }}
          >
            × clear
          </button>
        )}
      </div>

      {/* MSA Grid */}
      <Card className="overflow-x-auto" style={{ padding: '20px 16px' }}>
        {/* Position header */}
        <div className="flex items-center mb-2" style={{ gap: 3, paddingLeft: 180 }}>
          {positions.map(i => (
            <div
              key={i}
              style={{
                width: 28,
                flexShrink: 0,
                textAlign: 'center',
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 9,
                color: conservation.corrected[i] > 0.20 ? '#E0524A' : '#C9BFB0',
                fontWeight: conservation.corrected[i] > 0.20 ? 700 : 400,
              }}
            >
              W{i + 1}
            </div>
          ))}
        </div>

        {/* Drama rows */}
        {names.map((name, ri) => {
          const seq = aligned[selectedIdx[ri]]
          const dimRow = hoverDrama !== null && hoverDrama !== ri
          return (
            <div
              key={name}
              className="flex items-center mb-1 group"
              style={{ gap: 3, opacity: dimRow ? 0.35 : 1, transition: 'opacity 0.15s' }}
              onMouseEnter={() => setHoverDrama(ri)}
              onMouseLeave={() => setHoverDrama(null)}
            >
              {/* Drama name */}
              <div
                className="font-body text-right pr-3 truncate"
                style={{
                  width: 180,
                  flexShrink: 0,
                  fontSize: 12,
                  color: hoverDrama === ri ? '#1B1B2A' : '#54546A',
                  fontWeight: hoverDrama === ri ? 600 : 400,
                  transition: 'color 0.12s',
                }}
                title={titleOf(name)}
              >
                {titleOf(name)}
              </div>

              {/* Token cells */}
              {seq.split('').map((tok, ci) => {
                const dimCell = hoverToken && tok !== hoverToken
                return (
                  <GelCell
                    key={ci}
                    tok={tok}
                    highlighted={conservation.corrected[ci] > 0.20}
                    dimmed={dimCell}
                  />
                )
              })}

              {/* Rating tag */}
              {ratings[name] && (
                <div
                  className="ml-2 font-mono"
                  style={{ fontSize: 11, color: '#A89F92', flexShrink: 0 }}
                >
                  {ratings[name]}★
                </div>
              )}
            </div>
          )
        })}

        {/* Consensus row */}
        <div className="flex items-center mt-3 pt-3" style={{ gap: 3, borderTop: '1px solid #EFE8DC', paddingLeft: 183 }}>
          {consensus.map((tok, i) => (
            <div
              key={i}
              style={{
                width: 28,
                flexShrink: 0,
                textAlign: 'center',
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 11,
                fontWeight: 700,
                color: conservation.corrected[i] > 0.20
                  ? TOKEN_COLOR[tok]?.bg || '#A89F92'
                  : '#C9BFB0',
              }}
              title={`W${i + 1} consensus: ${tok}`}
            >
              {tok}
            </div>
          ))}
        </div>
        <div style={{ paddingLeft: 183, marginTop: 2, fontSize: 10, color: '#A89F92', fontFamily: "'IBM Plex Mono', monospace" }}>
          CORPUS CONSENSUS  (red label = conserved position)
        </div>
      </Card>

      {/* Legend */}
      <div className="mt-5">
        <TokenLegend />
      </div>
    </div>
  )
}