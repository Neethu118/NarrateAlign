import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import data from './data.json'

// ── Display titles ───────────────────────────────────────────────────────────
// data.json keys are internal ids; these are the human-readable titles.
const TITLES = {
  CrashLandingOnYou: 'Crash Landing on You',
  Goblin: 'Goblin',
  MyLoveFromTheStar: 'My Love from the Star',
  DescendantsOfTheSun: 'Descendants of the Sun',
  BusinessProposal: 'Business Proposal',
  HometownChaChaCha: 'Hometown Cha-Cha-Cha',
  WhatWrongSecretaryKim: "What's Wrong with Secretary Kim",
  StrongGirlBongSoon: 'Strong Girl Bong-soon',
  ItsOkayNotOkay: "It's Okay to Not Be Okay",
  Reply1988: 'Reply 1988',
  SecretGarden: 'Secret Garden',
  IHearYourVoice: 'I Hear Your Voice',
  Pinocchio: 'Pinocchio',
  WTwoWorldsApart: 'W: Two Worlds Apart',
  MyIDGangnamBeauty: 'My ID is Gangnam Beauty',
  StartUp: 'Start-Up',
  Vincenzo: 'Vincenzo',
  TheKingEternalMonarch: 'The King: Eternal Monarch',
  OurBlues: 'Our Blues',
  TwentyFiveTwentyOne: 'Twenty-Five Twenty-One',
}

export function titleOf(name) {
  return TITLES[name] || name.replace(/([a-z])([A-Z])/g, '$1 $2')
}

// ── Navigation ───────────────────────────────────────────────────────────────
export const SECTIONS = [
  { id: 'msa',       icon: '⬛', label: 'Sequence Alignment', short: 'Alignment',
    ask: 'Do dramas share a common skeleton?',
    blurb: 'See your dramas side by side, beat by beat, lined up so shared structure shows as columns of matching colour.' },
  { id: 'conserve',  icon: '◈',  label: 'Conservation',       short: 'Conservation',
    ask: 'Is there a “formula” — and do yours follow it?',
    blurb: 'Which story positions are the same across K-dramas far more often than chance, and how closely your picks hit them.' },
  { id: 'cluster',   icon: '◉',  label: 'Phylogenetics',      short: 'Phylogenetics',
    ask: 'Which dramas are narrative relatives?',
    blurb: 'Pairwise distances and structural families: how far apart your dramas sit, and who they group with.' },
  { id: 'recommend', icon: '⇄',  label: 'Recommender',        short: 'Recommender',
    ask: 'What should I watch next?',
    blurb: 'Pick one of your dramas and find the ones with the most similar story arc, whatever the cast or genre.' },
  { id: 'ratings',   icon: '◎',  label: 'Rating Model',       short: 'Rating model',
    ask: 'Can structure predict how well-loved a drama is?',
    blurb: 'A leave-one-out ridge regression on narrative features, and what it predicted for each of your dramas.' },
  { id: 'motifs',    icon: '⬡',  label: 'Motif Finder',       short: 'Motifs',
    ask: 'Which beat patterns keep coming back?',
    blurb: 'Recurring short patterns across the corpus, and which of them show up in the dramas you chose.' },
]

export const sectionLabel = id =>
  id === 'home' ? 'Home' : (SECTIONS.find(s => s.id === id)?.label || id)

const VALID = new Set(['home', ...SECTIONS.map(s => s.id)])
const readHash = () => {
  const h = (typeof window !== 'undefined' ? window.location.hash : '').replace(/^#\/?/, '')
  return VALID.has(h) ? h : 'home'
}

// ── Context ──────────────────────────────────────────────────────────────────
const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

const STORE_KEY = 'narratealign.selection.v1'
const ALL = data.msa.names

function loadSelection() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]')
    return raw.filter(n => ALL.includes(n))
  } catch { return [] }
}

export function AppProvider({ children }) {
  const [section, setSection] = useState(readHash)
  const [picked, setPicked] = useState(loadSelection)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    const onHash = () => { setSection(readHash()); window.scrollTo?.(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(picked)) } catch { /* storage unavailable */ }
  }, [picked])

  const go = useCallback(id => { window.location.hash = '#/' + id }, [])

  const value = useMemo(() => {
    // Always keep selection in corpus order so rows/columns are stable.
    const selected = ALL.filter(n => picked.includes(n))
    const selectedIdx = selected.map(n => ALL.indexOf(n))
    return {
      data,
      all: ALL,
      selected,
      selectedIdx,
      isSelected: n => picked.includes(n),
      toggle: n => setPicked(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n])),
      setSelection: names => setPicked(names.filter(n => ALL.includes(n))),
      add: n => setPicked(p => (p.includes(n) ? p : [...p, n])),
      clear: () => setPicked([]),
      section, go,
      pickerOpen,
      openPicker: () => setPickerOpen(true),
      closePicker: () => setPickerOpen(false),
    }
  }, [picked, section, go, pickerOpen])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
