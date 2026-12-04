import React, { useState } from 'react'
import { TOKEN_COLOR } from '../tokens'
import { SectionHeader, Card, Stat } from './UI'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'

function MotifCard({ motif, i }) {
  const [expanded, setExpanded] = useState(false)
  const { selected, isSelected } = useApp()
  const mineIn = (motif.containing_dramas || []).filter(isSelected)
  const zColor = motif.z_score > 3 ? '#2D8B85' : motif.z_score > 2 ? '#D9A24B' : '#A89F92'

  return (
    <Card
      className="p-5 cursor-pointer transition-all"
      style={{ border: expanded ? '1.5px solid #DCD3C4' : '1px solid #EFE8DC' }}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-center gap-4">
        {/* Rank */}
        <div
          className="font-display font-semibold flex-shrink-0"
          style={{ fontSize: 24, color: '#EFE8DC', width: 28, lineHeight: 1 }}
        >
          {i + 1}
        </div>

        {/* Pattern tokens */}
        <div className="flex gap-1 flex-shrink-0">
          {(motif.motif || motif.pattern || '').split('').map((tok, ti) => {
            const c = TOKEN_COLOR[tok] || { bg: '#DCD3C4', text: '#54546A' }
            return (
              <div
                key={ti}
                style={{
                  background: tok === '.' ? '#EFE8DC' : c.bg,
                  color: tok === '.' ? '#A89F92' : c.text,
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 700,
                  fontFamily: "'IBM Plex Mono', monospace",
                  border: tok === '.' ? '1.5px dashed #DCD3C4' : 'none',
                }}
                title={c.label || 'any token'}
              >
                {tok === '.' ? '?' : tok}
              </div>
            )
          })}
        </div>

        {/* Interpretation */}
        <div className="flex-1 min-w-0">
          <div className="font-semibold truncate" style={{ fontSize: 13, color: '#1B1B2A' }}>
            {motif.interpretation || '—'}
          </div>
          <div className="flex gap-3 mt-1">
            <span style={{ fontSize: 11, color: '#A89F92' }}>
              {(motif.support_fraction * 100).toFixed(0)}% of dramas
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: mineIn.length ? '#2D8B85' : '#C9BFB0' }}>
              in {mineIn.length} of your {selected.length}
            </span>
            {motif.total_occ && (
              <span style={{ fontSize: 11, color: '#A89F92' }}>
                {motif.total_occ}× total
              </span>
            )}
          </div>
        </div>

        {/* Z-score */}
        {motif.z_score !== undefined && (
          <div className="text-right flex-shrink-0">
            <div className="font-display font-semibold" style={{ fontSize: 20, color: zColor }}>
              z={motif.z_score}
            </div>
            {motif.p_corrected !== undefined && (
              <div style={{ fontSize: 10, color: '#A89F92' }}>p={motif.p_corrected}</div>
            )}
          </div>
        )}

        {/* Support bar */}
        <div className="flex-shrink-0">
          <div className="text-right mb-1" style={{ fontSize: 11, color: '#A89F92' }}>
            {motif.support} dramas
          </div>
          <div className="rounded-full overflow-hidden" style={{ height: 6, width: 80, background: '#EFE8DC' }}>
            <div
              style={{
                height: '100%',
                width: `${motif.support_fraction * 100}%`,
                background: '#E0524A',
                borderRadius: 99,
              }}
            />
          </div>
        </div>
      </div>

      {/* Expanded: drama list */}
      {expanded && motif.containing_dramas?.length > 0 && (
        <div className="mt-4 pt-4" style={{ borderTop: '1px solid #EFE8DC' }}>
          <div style={{ fontSize: 11, color: '#A89F92', marginBottom: 8 }}>Dramas containing this motif:</div>
          <div className="flex flex-wrap gap-2">
            {motif.containing_dramas.map(d => (
              <span
                key={d}
                className="px-2 py-1 rounded-lg"
                style={{
                  background: isSelected(d) ? '#E6F2F1' : '#F7F2EA',
                  border: `1px solid ${isSelected(d) ? '#2D8B85' : '#EFE8DC'}`,
                  fontSize: 11,
                  color: isSelected(d) ? '#1B1B2A' : '#A89F92',
                  fontWeight: isSelected(d) ? 600 : 400,
                }}
              >
                {titleOf(d)}
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

export default function MotifView({ data }) {
  const { motifs } = data
  const [tab, setTab] = useState(() =>
    (motifs['2'] || []).length ? '2' : (motifs['3'] || []).length ? '3' : 'gapped')
  const [onlyMine, setOnlyMine] = useState(true)
  const { isSelected, selected } = useApp()

  const exactMotifs2 = motifs['2'] || []
  const exactMotifs3 = motifs['3'] || []
  const gapped = motifs['gapped'] || []

  const tabs = [
    { id: '2', label: '2-mer exact', count: exactMotifs2.length },
    { id: '3', label: '3-mer exact', count: exactMotifs3.length },
    { id: 'gapped', label: 'Gapped (k=3)', count: gapped.length },
  ]

  const rawActive = tab === '2' ? exactMotifs2 : tab === '3' ? exactMotifs3 : gapped
  const touchesMine = m => (m.containing_dramas || []).some(isSelected)
  const activeMotifs = onlyMine ? rawActive.filter(touchesMine) : rawActive

  const allMotifs = [...exactMotifs2, ...exactMotifs3]
  const allGapped = gapped

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 3 · Motif Detection (PROSITE-style)"
        title="Narrative Motif Finder"
        subtitle="K-mers and gapped patterns that appear significantly more often than expected under a multinomial null model (token frequencies preserved, positions shuffled). Significance is Bonferroni-corrected."
      />

      <ScopeBar />

      <div className="grid grid-cols-4 gap-3 mb-8">
        <Stat label="Significant 2-mers" value={exactMotifs2.length} sub="Bonferroni corrected" />
        <Stat label="Significant 3-mers" value={exactMotifs3.length} sub="Bonferroni corrected" />
        <Stat label="Gapped patterns" value={gapped.length} sub="k=3, one wildcard" />
        <Stat
          label="Note"
          value="N=20"
          sub="Bonferroni strict: expand corpus for exact motifs"
        />
      </div>

      {/* Note about corpus size */}
      {exactMotifs2.length === 0 && exactMotifs3.length === 0 && (
        <div
          className="rounded-xl p-4 mb-6 flex items-start gap-3"
          style={{ background: '#FFF8EC', border: '1px solid #F3DFB5' }}
        >
          <div style={{ fontSize: 18 }}>📊</div>
          <div>
            <div className="font-semibold" style={{ fontSize: 13, color: '#1B1B2A' }}>
              No exact motifs significant at Bonferroni-corrected threshold
            </div>
            <div style={{ fontSize: 12, color: '#54546A', marginTop: 2 }}>
              This is expected with N=20 dramas — Bonferroni correction is very conservative.
              Gapped motifs below use a simpler support threshold and reveal meaningful patterns.
              Expand to 50+ dramas to find significant exact motifs.
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="px-4 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-2"
            style={{
              background: tab === t.id ? '#1B1B2A' : '#EFE8DC',
              color: tab === t.id ? '#F7F2EA' : '#54546A',
              border: `1.5px solid ${tab === t.id ? '#1B1B2A' : '#DCD3C4'}`,
            }}
          >
            {t.label}
            <span
              className="rounded-full px-1.5 py-0.5 text-xs font-mono"
              style={{
                background: tab === t.id ? '#E0524A' : '#DCD3C4',
                color: tab === t.id ? '#fff' : '#A89F92',
              }}
            >
              {t.count}
            </span>
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 cursor-pointer" style={{ fontSize: 12, color: '#54546A' }}>
          <input type="checkbox" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
          Only motifs found in my dramas
        </label>
      </div>

      {activeMotifs.length === 0 ? (
        <Card className="p-8 text-center">
          <div style={{ fontSize: 32, marginBottom: 8 }}>⬡</div>
          <div style={{ fontSize: 14, color: '#A89F92' }}>
            {rawActive.length > 0 && onlyMine
              ? 'None of these motifs appear in your selected dramas — untick the filter to see them all.'
              : 'No motifs in this category — try "Gapped" tab or expand the corpus.'}
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {activeMotifs.map((m, i) => (
            <MotifCard key={m.motif || m.pattern || i} motif={m} i={i} />
          ))}
        </div>
      )}
    </div>
  )
}