import React from 'react'

const SECTIONS = [
  { id: 'msa',        icon: '⬛', label: 'Sequence Alignment' },
  { id: 'conserve',   icon: '◈',  label: 'Conservation' },
  { id: 'cluster',    icon: '◉',  label: 'Phylogenetics' },
  { id: 'recommend',  icon: '⇄',  label: 'Recommender' },
  { id: 'ratings',    icon: '◎',  label: 'Rating Model' },
  { id: 'motifs',     icon: '⬡',  label: 'Motif Finder' },
]

export default function Sidebar({ active, onNavigate }) {
  return (
    <aside
      className="fixed top-0 left-0 h-full flex flex-col"
      style={{
        width: 220,
        background: '#1B1B2A',
        borderRight: '1px solid #2E2E42',
        zIndex: 20,
      }}
    >
      {/* Logo */}
      <div className="px-6 pt-8 pb-6 border-b border-white/10">
        <div
          className="font-display font-semibold tracking-tight"
          style={{ fontSize: 20, color: '#F7F2EA', lineHeight: 1.2 }}
        >
          Narr<span style={{ color: '#E0524A' }}>Align</span>
        </div>
        <div
          className="font-mono mt-1"
          style={{ fontSize: 10, color: '#54546A', letterSpacing: '0.08em' }}
        >
          NARRATIVE MSA
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 py-4 overflow-y-auto">
        {SECTIONS.map(s => {
          const isActive = active === s.id
          return (
            <button
              key={s.id}
              onClick={() => onNavigate(s.id)}
              className="w-full flex items-center gap-3 px-5 py-3 text-left transition-all duration-150"
              style={{
                background: isActive ? 'rgba(224,82,74,0.12)' : 'transparent',
                borderLeft: isActive ? '2px solid #E0524A' : '2px solid transparent',
                color: isActive ? '#F7F2EA' : '#54546A',
              }}
            >
              <span
                className="font-mono"
                style={{ fontSize: 14, color: isActive ? '#E0524A' : '#54546A' }}
              >
                {s.icon}
              </span>
              <span
                className="font-body"
                style={{
                  fontSize: 13,
                  fontWeight: isActive ? 600 : 400,
                  letterSpacing: isActive ? '0.01em' : 0,
                }}
              >
                {s.label}
              </span>
            </button>
          )
        })}
      </nav>

      {/* Footer */}
      <div
        className="px-6 py-5 border-t border-white/10"
        style={{ fontSize: 10, color: '#3A3A52', fontFamily: "'IBM Plex Mono', monospace" }}
      >
        <div>NW · MSA · NJ · SW</div>
        <div className="mt-1">K-Drama Bioinformatics</div>
      </div>
    </aside>
  )
}