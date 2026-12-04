import React, { useState } from 'react'
import { TOKEN_COLOR } from '../tokens'
import { SectionHeader, Card, Stat, Tag } from './UI'
import { CLUSTER_COLOR } from '../tokens'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'

function DistanceHeatmap({ names, matrix }) {
  const [hov, setHov] = useState(null)
  const n = names.length
  const cell = Math.max(18, Math.min(32, Math.floor(560 / n)))

  return (
    <div className="overflow-auto">
      <div style={{ display: 'inline-block' }}>
        {/* Y labels + grid */}
        <div className="flex">
          {/* Y-axis labels */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 80 }} /> {/* spacer for rotated x labels */}
            {names.map((n, i) => (
              <div
                key={i}
                style={{
                  height: cell,
                  display: 'flex',
                  alignItems: 'center',
                  paddingRight: 8,
                  fontSize: 10,
                  fontFamily: "'IBM Plex Mono', monospace",
                  color: hov && hov !== i ? '#DCD3C4' : '#54546A',
                  transition: 'color 0.1s',
                  maxWidth: 150,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  justifyContent: 'flex-end',
                }}
              >
                {titleOf(n).length > 18 ? titleOf(n).slice(0, 18) + '…' : titleOf(n)}
              </div>
            ))}
          </div>

          {/* Grid */}
          <div>
            {/* X-axis labels (rotated) */}
            <div style={{ display: 'flex', height: 80, alignItems: 'flex-end', paddingBottom: 4 }}>
              {names.map((n, i) => (
                <div
                  key={i}
                  style={{
                    width: cell,
                    fontSize: 9,
                    fontFamily: "'IBM Plex Mono', monospace",
                    color: hov && hov !== i ? '#EFE8DC' : '#54546A',
                    transform: 'rotate(-55deg)',
                    transformOrigin: 'bottom left',
                    whiteSpace: 'nowrap',
                    paddingLeft: 2,
                    transition: 'color 0.1s',
                  }}
                >
                  {titleOf(n).length > 14 ? titleOf(n).slice(0, 14) : titleOf(n)}
                </div>
              ))}
            </div>

            {/* Cells */}
            {matrix.map((row, ri) => (
              <div key={ri} style={{ display: 'flex' }}>
                {row.map((val, ci) => {
                  const t = Math.max(0, Math.min(1, val))
                  // coolwarm: 0=teal(similar), 1=coral(different)
                  const r = Math.round(45 + (224 - 45) * t)
                  const g = Math.round(139 + (82 - 139) * t)
                  const b = Math.round(133 + (74 - 133) * t)
                  const isHov = hov === ri || hov === ci
                  return (
                    <div
                      key={ci}
                      title={`${titleOf(names[ri])} ↔ ${titleOf(names[ci])}: ${val.toFixed(3)}`}
                      onMouseEnter={() => setHov(ri)}
                      onMouseLeave={() => setHov(null)}
                      style={{
                        width: cell,
                        height: cell,
                        background: `rgb(${r},${g},${b})`,
                        opacity: hov !== null && !isHov ? 0.5 : 1,
                        transition: 'opacity 0.1s',
                        cursor: 'default',
                      }}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Colorbar */}
        <div className="flex items-center gap-3 mt-3 ml-4">
          <span style={{ fontSize: 10, color: '#A89F92' }}>Similar</span>
          <div style={{
            width: 120, height: 8, borderRadius: 4,
            background: 'linear-gradient(to right, rgb(45,139,133), rgb(224,82,74))'
          }} />
          <span style={{ fontSize: 10, color: '#A89F92' }}>Different</span>
        </div>
      </div>
    </div>
  )
}

export default function ClusterView({ data }) {
  const { clustering, distanceMatrix } = data
  const { k, cophenetic, labels, profiles } = clustering
  const { selected: names, selectedIdx, isSelected } = useApp()
  const [activeCluster, setActiveCluster] = useState(null)
  const [showAll, setShowAll] = useState(false)

  // Pairwise distances restricted to the selection (values unchanged).
  const subMatrix = selectedIdx.map(i => selectedIdx.map(j => distanceMatrix[i][j]))
  const myClusters = new Set(selectedIdx.map(i => labels[i]))
  const visibleProfiles = Object.entries(profiles).filter(([c]) => showAll || myClusters.has(parseInt(c)))

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 3 · Hierarchical Clustering + Neighbor-Joining"
        title="Narrative Phylogenetics"
        subtitle="Pairwise Needleman-Wunsch scores are converted to distances and clustered using Ward linkage. Cophenetic correlation measures how faithfully the dendrogram represents the original distances."
      />

      <ScopeBar />

      <div className="grid grid-cols-4 gap-3 mb-8">
        <Stat label="Optimal clusters" value={`k = ${k}`} sub="silhouette criterion" />
        <Stat label="Cophenetic r" value={cophenetic} sub={cophenetic > 0.7 ? 'good fit ✓' : 'moderate fit'} />
        <Stat label="Your dramas" value={names.length} sub={`in ${myClusters.size} of ${k} clusters`} />
        <Stat label="Method" value="Ward" sub="linkage + silhouette" />
      </div>

      <div className="grid grid-cols-2 gap-6 mb-6">
        {/* Cluster profiles */}
        <Card className="p-6">
          <div className="flex items-center mb-4">
            <h3 className="font-body font-semibold" style={{ fontSize: 14, color: '#1B1B2A' }}>
              {showAll ? 'All cluster profiles' : 'Your clusters'}
            </h3>
            <button
              onClick={() => setShowAll(v => !v)}
              className="ml-auto text-xs font-semibold"
              style={{ color: '#E0524A' }}
            >
              {showAll ? 'Only my clusters' : `Show all ${k}`}
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {visibleProfiles.map(([c, prof]) => {
              const ci = parseInt(c) - 1
              const color = CLUSTER_COLOR[ci % CLUSTER_COLOR.length]
              const isActive = activeCluster === parseInt(c)
              return (
                <div
                  key={c}
                  className="rounded-xl p-4 cursor-pointer transition-all"
                  style={{
                    background: isActive ? color + '14' : '#F7F2EA',
                    border: `1.5px solid ${isActive ? color : '#EFE8DC'}`,
                  }}
                  onClick={() => setActiveCluster(isActive ? null : parseInt(c))}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <div
                      className="w-3 h-3 rounded-full flex-shrink-0"
                      style={{ background: color }}
                    />
                    <span className="font-semibold" style={{ fontSize: 13, color: '#1B1B2A' }}>
                      Cluster {c}
                    </span>
                    <span style={{ fontSize: 11, color: '#A89F92' }}>
                      n={prof.size}
                    </span>
                    {prof.members.some(isSelected) && (
                      <span className="font-mono px-1.5 rounded" style={{ fontSize: 10, background: color + '22', color }}>
                        {prof.members.filter(isSelected).length} yours
                      </span>
                    )}
                    {prof.avg_rating && (
                      <span className="ml-auto font-mono" style={{ fontSize: 11, color: '#54546A' }}>
                        {prof.avg_rating}★
                      </span>
                    )}
                  </div>

                  {/* Dominant arc */}
                  <div className="flex gap-1 flex-wrap mb-2">
                    {prof.dominant_arc.split('').map((tok, i) => {
                      const tc = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
                      return (
                        <div
                          key={i}
                          title={tc.label}
                          style={{
                            background: tc.bg,
                            color: tc.text,
                            width: 20,
                            height: 20,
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

                  {/* Characteristic tokens */}
                  {prof.characteristic_tokens.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {prof.characteristic_tokens.map(tok => {
                        const tc = TOKEN_COLOR[tok] || TOKEN_COLOR['E']
                        return (
                          <span
                            key={tok}
                            className="font-mono px-1.5 py-0.5 rounded"
                            style={{ background: tc.bg + '22', color: tc.bg, fontSize: 10, fontWeight: 600 }}
                          >
                            {tok} ↑
                          </span>
                        )
                      })}
                    </div>
                  )}

                  {/* Members (expanded) */}
                  {isActive && (
                    <div className="mt-3 pt-3 border-t" style={{ borderColor: color + '44' }}>
                      {prof.members.map(m => (
                        <div key={m} className="flex items-center gap-2 py-0.5">
                          <div className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
                          <span style={{ fontSize: 12, color: isSelected(m) ? '#1B1B2A' : '#A89F92', fontWeight: isSelected(m) ? 600 : 400 }}>
                            {titleOf(m)}{isSelected(m) ? ' ★' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Card>

        {/* Distance heatmap */}
        <Card className="p-6 overflow-hidden">
          <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
            Pairwise distance matrix
          </h3>
          {names.length < 2 && (
            <p style={{ fontSize: 12, color: '#A89F92', marginBottom: 12 }}>Select two or more dramas to compare them pairwise.</p>
          )}
          <DistanceHeatmap names={names} matrix={subMatrix} />
        </Card>
      </div>

      {/* All members list */}
      <Card className="p-6">
        <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
          Your dramas and their clusters
        </h3>
        <div className="flex flex-wrap gap-2">
          {names.map((name, si) => {
            const i = selectedIdx[si]
            const clusterIdx = labels[i] - 1
            const color = CLUSTER_COLOR[clusterIdx % CLUSTER_COLOR.length]
            return (
              <div
                key={name}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full"
                style={{ background: color + '16', border: `1px solid ${color}44` }}
              >
                <div className="w-2 h-2 rounded-full" style={{ background: color }} />
                <span style={{ fontSize: 12, color: '#1B1B2A' }}>{titleOf(name)}</span>
                <span className="font-mono" style={{ fontSize: 10, color }}>C{labels[i]}</span>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}