import React from 'react'
import { useApp, titleOf, sectionLabel } from '../AppState'
import DramaPicker from './DramaPicker'
import { Card } from './UI'

// Slim strip under each tab header: what the tab is currently showing.
export function ScopeBar() {
  const { selected, all, openPicker } = useApp()
  const shown = selected.slice(0, 4)
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl px-4 py-2.5 mb-6"
      style={{ background: '#FFFFFF', border: '1px solid #DCD3C4' }}
    >
      <span className="font-mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>
        SHOWING {selected.length} OF {all.length}
      </span>
      {shown.map(n => (
        <span
          key={n}
          className="px-2.5 py-0.5 rounded-full"
          style={{ background: '#EFE8DC', fontSize: 11, color: '#54546A' }}
        >
          {titleOf(n)}
        </span>
      ))}
      {selected.length > shown.length && (
        <span style={{ fontSize: 11, color: '#A89F92' }}>+{selected.length - shown.length} more</span>
      )}
      <button
        onClick={openPicker}
        className="ml-auto text-xs font-semibold"
        style={{ color: '#E0524A' }}
      >
        Change dramas
      </button>
    </div>
  )
}

// Shown instead of a tab when nothing is selected yet.
export function SelectionGate({ section, onContinue }) {
  const { selected } = useApp()
  return (
    <div className="animate-fadeUp">
      <div className="mb-6">
        <div className="font-mono mb-2" style={{ fontSize: 10, letterSpacing: '0.14em', color: '#E0524A' }}>
          {sectionLabel(section).toUpperCase()}
        </div>
        <h2 className="font-display font-semibold" style={{ fontSize: 28, color: '#1B1B2A', lineHeight: 1.15 }}>
          Choose your dramas first
        </h2>
        <p className="mt-2" style={{ fontSize: 14, color: '#54546A', lineHeight: 1.6, maxWidth: 560 }}>
          Every view here works on the dramas you pick. Select one or more below — or grab a quick pick — then continue.
        </p>
      </div>
      <Card className="p-5">
        <DramaPicker maxHeight={420} />
      </Card>
      <div className="sticky bottom-4 mt-5 flex justify-center">
        <button
          disabled={selected.length === 0}
          onClick={onContinue}
          className="px-7 py-3.5 rounded-full font-semibold text-sm transition-all"
          style={{
            background: selected.length === 0 ? '#DCD3C4' : '#1B1B2A',
            color: selected.length === 0 ? '#A89F92' : '#F7F2EA',
            boxShadow: selected.length === 0 ? 'none' : '0 10px 28px rgba(27,27,42,0.3)',
            cursor: selected.length === 0 ? 'not-allowed' : 'pointer',
          }}
        >
          {selected.length === 0 ? 'Select at least one drama' : `Show ${sectionLabel(section)} for ${selected.length} drama${selected.length > 1 ? 's' : ''} →`}
        </button>
      </div>
    </div>
  )
}

// Modal to change the selection from anywhere.
export function PickerModal() {
  const { pickerOpen, closePicker, selected, all } = useApp()
  if (!pickerOpen) return null
  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ zIndex: 60, background: 'rgba(27,27,42,0.55)', backdropFilter: 'blur(3px)' }}
      onClick={closePicker}
    >
      <div
        role="dialog"
        aria-label="Choose dramas"
        className="rounded-2xl p-6 animate-fadeUp"
        style={{ background: '#F7F2EA', width: 'min(860px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-display font-semibold" style={{ fontSize: 22, color: '#1B1B2A' }}>Choose your dramas</h3>
            <div style={{ fontSize: 12, color: '#54546A' }}>{selected.length} of {all.length} selected</div>
          </div>
          <button
            onClick={closePicker}
            className="px-4 py-2 rounded-full text-sm font-semibold"
            style={{ background: '#1B1B2A', color: '#F7F2EA' }}
          >
            Done
          </button>
        </div>
        <div className="overflow-y-auto pr-1">
          <DramaPicker />
        </div>
      </div>
    </div>
  )
}
