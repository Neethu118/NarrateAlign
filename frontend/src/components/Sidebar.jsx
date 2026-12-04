import React from 'react'
import { useApp, SECTIONS, titleOf } from '../AppState'

const NAV = [{ id: 'home', icon: '⌂', label: 'Home' }, ...SECTIONS]

export default function Sidebar({ active, onNavigate }) {
  const { selected, all, openPicker } = useApp()
  const preview = selected.slice(0, 3)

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
      <button
        onClick={() => onNavigate('home')}
        className="px-6 pt-8 pb-6 border-b border-white/10 text-left"
      >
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
      </button>

      {/* Nav links */}
      <nav className="flex-1 py-4 overflow-y-auto">
        {NAV.map((s, idx) => {
          const isActive = active === s.id
          return (
            <React.Fragment key={s.id}>
              {idx === 1 && (
                <div
                  className="font-mono px-5 pt-4 pb-1"
                  style={{ fontSize: 9, letterSpacing: '0.14em', color: '#3A3A52' }}
                >
                  ANALYSES
                </div>
              )}
              <button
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
            </React.Fragment>
          )
        })}
      </nav>

      {/* Selection summary */}
      <div className="px-5 py-4 border-t border-white/10">
        <div
          className="font-mono mb-2"
          style={{ fontSize: 9, letterSpacing: '0.14em', color: '#54546A' }}
        >
          YOUR DRAMAS · {selected.length}/{all.length}
        </div>
        {selected.length === 0 ? (
          <div style={{ fontSize: 11, color: '#54546A', lineHeight: 1.5 }}>None chosen yet</div>
        ) : (
          <div className="flex flex-col gap-1">
            {preview.map(n => (
              <div key={n} className="truncate" style={{ fontSize: 11.5, color: '#C9BFB0' }}>{titleOf(n)}</div>
            ))}
            {selected.length > preview.length && (
              <div style={{ fontSize: 11, color: '#54546A' }}>+{selected.length - preview.length} more</div>
            )}
          </div>
        )}
        <button
          onClick={openPicker}
          className="mt-3 w-full rounded-lg py-1.5 text-xs font-semibold transition-all"
          style={{ background: 'rgba(224,82,74,0.14)', color: '#F2938D', border: '1px solid rgba(224,82,74,0.3)' }}
        >
          {selected.length === 0 ? 'Choose dramas' : 'Change selection'}
        </button>
      </div>

      {/* Footer */}
      <div
        className="px-6 py-4 border-t border-white/10"
        style={{ fontSize: 10, color: '#3A3A52', fontFamily: "'IBM Plex Mono', monospace" }}
      >
        <div>NW · MSA · NJ · SW</div>
        <div className="mt-1">K-Drama Bioinformatics</div>
      </div>
    </aside>
  )
}
