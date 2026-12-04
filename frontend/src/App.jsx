import React, { useEffect, useState } from 'react'
import AnimatedBackground from './components/AnimatedBackground'
import Sidebar from './components/Sidebar'
import HomeView from './components/HomeView'
import MsaView from './components/MsaView'
import ConservationView from './components/ConservationView'
import ClusterView from './components/ClusterView'
import RecommenderView from './components/RecommenderView'
import RatingView from './components/RatingView'
import MotifView from './components/MotifView'
import { PickerModal, SelectionGate } from './components/SelectionUI'
import { AppProvider, useApp, sectionLabel } from './AppState'

const VIEWS = {
  home:      HomeView,
  msa:       MsaView,
  conserve:  ConservationView,
  cluster:   ClusterView,
  recommend: RecommenderView,
  ratings:   RatingView,
  motifs:    MotifView,
}

function Shell() {
  const { data, section, go, selected, openPicker } = useApp()
  const View = VIEWS[section]
  // If someone lands on an analysis with nothing selected, keep the picker up until they
  // press Continue, so they can choose several dramas rather than being bounced after one.
  const [gateFor, setGateFor] = useState(null)
  useEffect(() => {
    if (section !== 'home' && selected.length === 0) setGateFor(section)
    else if (gateFor && gateFor !== section) setGateFor(null)
  }, [section, selected.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const needsSelection = section !== 'home' && (selected.length === 0 || gateFor === section)

  return (
    <div className="min-h-screen relative" style={{ background: '#F7F2EA' }}>
      {/* Background animation */}
      <AnimatedBackground />

      {/* Sidebar */}
      <Sidebar active={section} onNavigate={go} />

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
              {sectionLabel(section).toUpperCase()}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={openPicker}
              className="flex items-center gap-2 px-3 py-1 rounded-full"
              style={{ background: '#EFE8DC', border: '1px solid #DCD3C4' }}
              title="Change selected dramas"
            >
              <div
                className="w-1.5 h-1.5 rounded-full animate-pulseGlow"
                style={{ background: selected.length ? '#2D8B85' : '#A89F92' }}
              />
              <span
                className="font-mono"
                style={{ fontSize: 10, color: '#54546A', letterSpacing: '0.06em' }}
              >
                {selected.length} of {data.msa.names.length} dramas selected
              </span>
            </button>
          </div>
        </div>

        {/* Page body */}
        <div className="px-8 py-8 max-w-6xl">
          {needsSelection
            ? <SelectionGate key={section} section={section} onContinue={() => setGateFor(null)} />
            : <View key={section} data={data} />}
        </div>
      </main>

      <PickerModal />
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
