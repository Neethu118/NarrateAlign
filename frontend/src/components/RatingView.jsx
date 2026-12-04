import React, { useState } from 'react'
import { SectionHeader, Card, Stat } from './UI'
import { useApp, titleOf } from '../AppState'
import { ScopeBar } from './SelectionUI'
import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'

function CustomDot(props) {
  const { cx, cy, payload } = props
  const mine = payload.mine
  return (
    <g>
      <circle
        cx={cx} cy={cy} r={mine ? 6 : 4}
        fill={mine ? '#E0524A' : '#C9BFB0'} stroke="#fff" strokeWidth={1.5}
        opacity={mine ? 0.95 : 0.55}
      />
    </g>
  )
}

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.[0]) return null
  const d = payload[0].payload
  return (
    <div className="rounded-xl px-3 py-2 shadow-xl text-sm" style={{ background: '#1B1B2A', color: '#F7F2EA', pointerEvents: 'none' }}>
      <div className="font-semibold" style={{ fontSize: 13 }}>{titleOf(d.drama)}</div>
      <div style={{ fontSize: 11, color: '#A89F92' }}>Actual: {d.actual} | Predicted: {d.predicted}</div>
      <div style={{ fontSize: 11, color: d.error < 0.2 ? '#2D8B85' : '#D9A24B' }}>Error: ±{d.error}</div>
    </div>
  )
}

export default function RatingView({ data }) {
  const { ratingModel } = data
  const { loo, predictions, topFeatures, spearmanTop } = ratingModel
  const [highlight, setHighlight] = useState(null)
  const { isSelected, selected } = useApp()

  // Build scatter data: x=actual, y=predicted. Your picks are drawn on top; the rest stay as faint context.
  const scatterData = predictions
    .map(p => ({ ...p, x: p.actual, y: p.predicted, mine: isSelected(p.drama) }))
    .sort((a, b) => Number(a.mine) - Number(b.mine))
  const myPredictions = predictions.filter(p => isSelected(p.drama))

  const rhoAbs = Math.abs(loo.spearman_r)
  const sig = loo.spearman_p < 0.05

  return (
    <div className="animate-fadeUp">
      <SectionHeader
        tag="Phase 3 · Regression Model"
        title="Rating Prediction"
        subtitle="Narrative sequences are featurized (token frequency + deviation from MSA consensus backbone) and a Ridge regression model is trained with Leave-One-Out cross-validation — the correct choice for N=20."
      />

      <ScopeBar />

      <div className="grid grid-cols-4 gap-3 mb-8">
        <Stat
          label="LOO Spearman r"
          value={loo.spearman_r > 0 ? `+${loo.spearman_r}` : loo.spearman_r}
          sub={sig ? 'p=' + loo.spearman_p + ' ✓ significant' : 'p=' + loo.spearman_p}
        />
        <Stat label="LOO Pearson r" value={loo.pearson_r} sub="linear correlation" />
        <Stat label="Mean Abs Error" value={`±${loo.mae}`} sub="rating points" />
        <Stat
          label="Signal"
          value={sig ? (loo.spearman_r < 0 ? 'Negative ✓' : 'Positive ✓') : 'Not sig.'}
          sub={sig && loo.spearman_r < 0
            ? 'deviation from backbone → lower rating'
            : sig ? 'originality → higher rating'
            : 'expand corpus for stronger signal'}
        />
      </div>

      <div className="grid grid-cols-2 gap-6 mb-6">
        {/* Scatter: actual vs predicted */}
        <Card className="p-6">
          <h3 className="font-body font-semibold mb-1" style={{ fontSize: 14, color: '#1B1B2A' }}>
            Actual vs predicted rating (LOO)
          </h3>
          <p style={{ fontSize: 12, color: '#A89F92', marginBottom: 16 }}>
            Coral = your dramas · grey = rest of corpus · on the diagonal = perfect prediction
          </p>
          <ResponsiveContainer width="100%" height={280}>
            <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
              <CartesianGrid stroke="#EFE8DC" strokeDasharray="3 3" />
              <XAxis
                dataKey="x"
                type="number"
                domain={[8.0, 9.4]}
                name="Actual"
                tick={{ fontSize: 11, fill: '#A89F92', fontFamily: "'IBM Plex Mono', monospace" }}
                label={{ value: 'Actual rating', position: 'insideBottom', offset: -8, fontSize: 11, fill: '#A89F92' }}
              />
              <YAxis
                dataKey="y"
                type="number"
                domain={[8.0, 9.4]}
                name="Predicted"
                tick={{ fontSize: 11, fill: '#A89F92', fontFamily: "'IBM Plex Mono', monospace" }}
                label={{ value: 'Predicted', angle: -90, position: 'insideLeft', fontSize: 11, fill: '#A89F92' }}
              />
              <ReferenceLine
                segment={[{ x: 8.0, y: 8.0 }, { x: 9.4, y: 9.4 }]}
                stroke="#DCD3C4"
                strokeDasharray="4 4"
                label={{ value: 'perfect', fontSize: 10, fill: '#C9BFB0' }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Scatter data={scatterData} shape={<CustomDot />} />
            </ScatterChart>
          </ResponsiveContainer>
        </Card>

        {/* Feature importance */}
        <Card className="p-6">
          <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
            Top predictive features (|Ridge coeff|) <span style={{ color: '#A89F92', fontWeight: 400 }}>· model-wide</span>
          </h3>
          <div className="flex flex-col gap-2">
            {topFeatures.slice(0, 8).map(([fname, coef], i) => {
              const maxCoef = topFeatures[0][1]
              const pct = (coef / maxCoef) * 100
              const isPos = fname.includes('C') || fname.includes('R')
              return (
                <div key={fname} className="flex items-center gap-3">
                  <div
                    className="font-mono text-right flex-shrink-0"
                    style={{ fontSize: 11, color: '#A89F92', width: 130 }}
                  >
                    {fname}
                  </div>
                  <div className="flex-1 rounded-full overflow-hidden" style={{ height: 8, background: '#EFE8DC' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${pct}%`,
                        background: '#E0524A',
                        borderRadius: 99,
                        transition: 'width 0.6s ease',
                      }}
                    />
                  </div>
                  <div className="font-mono flex-shrink-0" style={{ fontSize: 11, color: '#54546A', width: 50, textAlign: 'right' }}>
                    {coef.toFixed(3)}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      {/* Prediction table */}
      <Card className="p-6">
        <h3 className="font-body font-semibold mb-4" style={{ fontSize: 14, color: '#1B1B2A' }}>
          Predictions for your dramas
        </h3>
        <div className="overflow-x-auto">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #EFE8DC' }}>
                {['Drama', 'Actual', 'Predicted', 'Error'].map(h => (
                  <th
                    key={h}
                    style={{
                      padding: '6px 12px',
                      textAlign: h === 'Drama' ? 'left' : 'right',
                      fontSize: 11,
                      color: '#A89F92',
                      fontWeight: 600,
                      fontFamily: "'IBM Plex Mono', monospace",
                      letterSpacing: '0.06em',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...myPredictions].sort((a, b) => a.error - b.error).map((p, i) => (
                <tr
                  key={p.drama}
                  style={{
                    borderBottom: '1px solid #F7F2EA',
                    background: i % 2 === 0 ? 'transparent' : '#FDFCF9',
                  }}
                  onMouseEnter={() => setHighlight(p.drama)}
                  onMouseLeave={() => setHighlight(null)}
                >
                  <td style={{ padding: '8px 12px', fontSize: 13, color: '#1B1B2A', fontWeight: highlight === p.drama ? 600 : 400 }}>
                    {titleOf(p.drama)}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontFamily: "'IBM Plex Mono', monospace", color: '#1B1B2A' }}>
                    {p.actual}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontFamily: "'IBM Plex Mono', monospace", color: '#1B1B2A' }}>
                    {p.predicted}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontFamily: "'IBM Plex Mono', monospace" }}>
                    <span
                      style={{
                        color: p.error < 0.15 ? '#2D8B85' : p.error < 0.30 ? '#D9A24B' : '#E0524A',
                        fontWeight: 600,
                      }}
                    >
                      ±{p.error}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}