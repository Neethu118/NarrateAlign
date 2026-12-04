import React, { useState } from 'react'
import { TOKEN_COLOR } from '../tokens'
import { SectionHeader, Card, Stat, TokenSequence } from './UI'
import { CLUSTER_COLOR } from '../tokens'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'

export default function RecommenderView({ data }) {
  const { recommendations, msa, ratings, clustering } = data
  const names = msa.names
  const { selected: mine, isSelected: inMine, add } = useApp()
  const [picked, setSelected] = useState(null)
  // Query is one of *your* dramas; fall back to the first if the pick was removed.
  const selected = mine.includes(picked) ? picked : mine[0]
  const [customSeq, setCustomSeq] = useState('')
  const [mode, setMode] = useState('drama') // 'drama' | 'custom'

  const recs = recommendations[selected] || []

  // Similarity matrix for mini sparklines
  const simMatrix = data.similarityMatrix

  const selectedIdx = names.indexOf(selected)
  const simRow = simMatrix ? simMatrix[selectedIdx] : null

  const VALID = new Set('MCBRFSTE')
  const cleanCustom = customSeq.toUpperCase().replace(/[^MCBRFSTE]/g, '')

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 3 · Nearest-Neighbour Recommender"
        title="Drama Recommender"
        subtitle="Alignment score similarity is used as a structural distance metric. The recommender finds dramas with the most similar narrative arc, regardless of genre, cast, or era."
      />

      <ScopeBar />

      {/* Mode toggle */}
      <div className="flex gap-2 mb-6">
        {['drama', 'custom'].map(m => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className="px-4 py-2 rounded-full text-sm font-medium transition-all"
            style={{
              background: mode === m ? '#1B1B2A' : '#EFE8DC',
              color: mode === m ? '#F7F2EA' : '#54546A',
              border: `1.5px solid ${mode === m ? '#1B1B2A' : '#DCD3C4'}`,
            }}
          >
            {m === 'drama' ? '🎬 Find similar to a drama' : '⬛ Find by custom arc'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Left: selector */}
        <div>
          {mode === 'drama' ? (
            <Card className="p-4">
              <div className="font-body text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: '#A89F92', letterSpacing: '0.1em' }}>
                Your dramas
              </div>
              <div className="flex flex-col gap-1 max-h-[480px] overflow-y-auto pr-1">
                {mine.map(name => {
                  const clusterIdx = (clustering.labels[names.indexOf(name)] || 1) - 1
                  const clr = CLUSTER_COLOR[clusterIdx % CLUSTER_COLOR.length]
                  const isSelected = name === selected
                  return (
                    <button
                      key={name}
                      onClick={() => setSelected(name)}
                      className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition-all"
                      style={{
                        background: isSelected ? '#1B1B2A' : 'transparent',
                        color: isSelected ? '#F7F2EA' : '#54546A',
                      }}
                    >
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: clr }} />
                      <span style={{ fontSize: 12, fontWeight: isSelected ? 600 : 400 }}>
                        {titleOf(name)}
                      </span>
                      {ratings[name] && (
                        <span className="ml-auto font-mono" style={{ fontSize: 10, color: isSelected ? '#A89F92' : '#C9BFB0' }}>
                          {ratings[name]}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </Card>
          ) : (
            <Card className="p-5">
              <div className="font-body text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: '#A89F92' }}>
                Enter a token sequence
              </div>
              <div className="font-mono text-xs mb-2" style={{ color: '#54546A' }}>
                Valid tokens: M C B R F S T E
              </div>
              <input
                value={customSeq}
                onChange={e => setCustomSeq(e.target.value)}
                placeholder="e.g. MMMCFSBR"
                maxLength={30}
                className="w-full rounded-lg px-3 py-2 font-mono text-sm outline-none"
                style={{
                  background: '#F7F2EA',
                  border: '1.5px solid #DCD3C4',
                  color: '#1B1B2A',
                  fontSize: 15,
                  letterSpacing: '0.12em',
                }}
              />
              {cleanCustom.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {cleanCustom.split('').map((tok, i) => {
                    const c = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
                    return (
                      <div
                        key={i}
                        style={{
                          background: c.bg,
                          color: c.text,
                          width: 26,
                          height: 26,
                          borderRadius: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 700,
                          fontFamily: "'IBM Plex Mono', monospace",
                        }}
                      >
                        {tok}
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Right: recommendations */}
        <div className="col-span-2 flex flex-col gap-4">
          {/* Query drama info */}
          {mode === 'drama' && (
            <Card className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div style={{ fontSize: 11, color: '#A89F92', fontFamily: "'IBM Plex Mono', monospace", letterSpacing: '0.08em' }}>
                    QUERY DRAMA
                  </div>
                  <div className="font-display font-semibold mt-1" style={{ fontSize: 20, color: '#1B1B2A' }}>
                    {titleOf(selected)}
                  </div>
                </div>
                {ratings[selected] && (
                  <div className="text-right">
                    <div style={{ fontSize: 11, color: '#A89F92' }}>MDL Rating</div>
                    <div className="font-display font-semibold" style={{ fontSize: 24, color: '#D9A24B' }}>
                      {ratings[selected]}
                    </div>
                  </div>
                )}
              </div>
              {msa.normalized[selected] && (
                <div className="mt-3 flex gap-1 flex-wrap">
                  {msa.normalized[selected].split('').map((tok, i) => {
                    const c = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
                    return (
                      <div
                        key={i}
                        title={c.label}
                        style={{
                          background: c.bg,
                          color: c.text,
                          width: 26,
                          height: 26,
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
                    )
                  })}
                </div>
              )}
            </Card>
          )}

          {/* Recs list */}
          <div className="font-body text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#A89F92', letterSpacing: '0.1em' }}>
            Most structurally similar · searched across all {names.length} dramas
          </div>
          {recs.map((r, i) => {
            const clusterIdx = clustering.labels[names.indexOf(r.drama)] - 1 || 0
            const clr = CLUSTER_COLOR[clusterIdx % CLUSTER_COLOR.length]
            const simPct = Math.round(r.similarity * 100)

            return (
              <Card key={r.drama} className="p-5">
                <div className="flex items-center gap-4">
                  {/* Rank */}
                  <div
                    className="font-display font-semibold flex-shrink-0"
                    style={{ fontSize: 28, color: '#EFE8DC', width: 32, lineHeight: 1 }}
                  >
                    {i + 1}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="font-semibold truncate" style={{ fontSize: 15, color: '#1B1B2A' }}>
                        {titleOf(r.drama)}
                      </div>
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: clr }} />
                      {ratings[r.drama] && (
                        <span className="font-mono" style={{ fontSize: 11, color: '#A89F92' }}>
                          {ratings[r.drama]}★
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#54546A' }}>{r.why}</div>
                    {r.shared_arc && (
                      <div className="flex items-center gap-2 mt-2">
                        <span style={{ fontSize: 10, color: '#A89F92' }}>Shared arc:</span>
                        <div className="flex gap-1">
                          {r.shared_arc.split('').map((tok, ti) => {
                            const c = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
                            return (
                              <div
                                key={ti}
                                title={c.label}
                                style={{
                                  background: c.bg,
                                  color: c.text,
                                  width: 18,
                                  height: 18,
                                  borderRadius: 3,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: 9,
                                  fontWeight: 700,
                                  fontFamily: "'IBM Plex Mono', monospace",
                                }}
                              >
                                {tok}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Add to picks */}
                  <div className="flex-shrink-0">
                    {inMine(r.drama) ? (
                      <span className="font-mono" style={{ fontSize: 10, color: '#2D8B85' }}>✓ in your picks</span>
                    ) : (
                      <button
                        onClick={() => add(r.drama)}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{ background: '#EFE8DC', color: '#54546A', border: '1px solid #DCD3C4' }}
                      >
                        + Add
                      </button>
                    )}
                  </div>

                  {/* Similarity meter */}
                  <div className="flex-shrink-0 text-right">
                    <div className="font-display font-semibold" style={{ fontSize: 22, color: '#1B1B2A' }}>
                      {simPct}%
                    </div>
                    <div style={{ fontSize: 10, color: '#A89F92' }}>similarity</div>
                    <div className="mt-1.5 rounded-full overflow-hidden" style={{ height: 4, width: 80, background: '#EFE8DC' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${simPct}%`,
                          background: simPct > 75 ? '#2D8B85' : simPct > 55 ? '#D9A24B' : '#E0524A',
                          borderRadius: 99,
                          transition: 'width 0.5s ease',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      </div>
    </div>
  )
}