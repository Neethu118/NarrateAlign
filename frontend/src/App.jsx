import React, { useState } from 'react'
import AnimatedBackground from './components/AnimatedBackground'
import Sidebar from './components/Sidebar'
import MsaView from './components/MsaView'
import ConservationView from './components/ConservationView'
import ClusterView from './components/ClusterView'
import RecommenderView from './components/RecommenderView'
import RatingView from './components/RatingView'
import MotifView from './components/MotifView'
import data from './data.json'

const VIEWS = {
  msa:       MsaView,
  conserve:  ConservationView,
  cluster:   ClusterView,
  recommend: RecommenderView,
  ratings:   RatingView,
  motifs:    MotifView,
}

export default function App() {
  const [section, setSection] = useState('msa')
  const View = VIEWS[section]

  return (
    <div className="min-h-screen relative" style={{ background: '#F7F2EA' }}>
      {/* Background animation */}
      <AnimatedBackground />

      {/* Sidebar */}
      <Sidebar active={section} onNavigate={setSection} />

      {/* Main content */}
      <main
        style={{
          marginLeft: 220,
          minHeight: '100vh',
          position: 'relative',
          zIndex: 10,
        }}
      >
        {/* Top bar */}
        <div
          className="sticky top-0 z-10 flex items-center justify-between px-8 py-4"
          style={{
            background: 'rgba(247,242,234,0.85)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1px solid rgba(220,211,196,0.6)',
          }}
        >
          <div className="flex items-center gap-3">
            <div
              className="font-mono"
              style={{ fontSize: 11, color: '#A89F92', letterSpacing: '0.1em' }}
            >
              NARRATALIGN
            </div>
            <div style={{ color: '#DCD3C4' }}>/</div>
            <div
              className="font-mono"
              style={{ fontSize: 11, color: '#E0524A', letterSpacing: '0.08em' }}
            >
              {section.toUpperCase()}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div
              className="flex items-center gap-2 px-3 py-1 rounded-full"
              style={{ background: '#EFE8DC', border: '1px solid #DCD3C4' }}
            >
              <div
                className="w-1.5 h-1.5 rounded-full animate-pulseGlow"
                style={{ background: '#2D8B85' }}
              />
              <span
                className="font-mono"
                style={{ fontSize: 10, color: '#54546A', letterSpacing: '0.06em' }}
              >
                {data.msa.names.length} dramas · {data.msa.alignmentLength}bp alignment
              </span>
            </div>
          </div>
        </div>

        {/* Page body */}
        <div className="px-8 py-8 max-w-6xl">
          <View key={section} data={data} />
        </div>
      </main>
    </div>
  )
}