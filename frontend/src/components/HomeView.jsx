import React from 'react'
import { TOKEN_COLOR, TOKENS } from '../tokens'
import { useApp, SECTIONS, titleOf } from '../AppState'
import DramaPicker from './DramaPicker'
import { Card } from './UI'

const EXAMPLE = 'CrashLandingOnYou'

function Beat({ tok, size = 30 }) {
  const c = TOKEN_COLOR[tok] || TOKEN_COLOR['-']
  return (
    <div
      title={c.label}
      style={{
        width: size, height: size, borderRadius: 5, background: c.bg, color: c.text,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'IBM Plex Mono', monospace", fontWeight: 700, fontSize: size * 0.42, flexShrink: 0,
      }}
    >
      {tok}
    </div>
  )
}

function Eyebrow({ children }) {
  return (
    <div className="font-mono mb-2" style={{ fontSize: 10, letterSpacing: '0.14em', color: '#E0524A' }}>
      {children}
    </div>
  )
}

export default function HomeView() {
  const { data, all, selected, go } = useApp()
  const raw = data.msa.raw[EXAMPLE]
  const n = selected.length

  return (
    <div className="animate-fadeUp">
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="pt-4 pb-12" style={{ maxWidth: 760 }}>
        <Eyebrow>K-DRAMA BIOINFORMATICS</Eyebrow>
        <h1
          className="font-display font-semibold"
          style={{ fontSize: 52, lineHeight: 1.04, letterSpacing: '-0.02em', color: '#1B1B2A' }}
        >
          What if a K-drama were<br />a <span style={{ color: '#E0524A' }}>genome</span>?
        </h1>
        <p className="mt-5" style={{ fontSize: 16, lineHeight: 1.65, color: '#54546A', maxWidth: 620 }}>
          NarrAlign turns each drama into a short sequence of story beats, then analyses it with the tools
          biologists use on DNA — alignment, phylogenetics and motif finding — to see what K-dramas
          really have in common.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <a
            href="#pick"
            onClick={e => { e.preventDefault(); document.getElementById('pick')?.scrollIntoView({ behavior: 'smooth' }) }}
            className="px-6 py-3 rounded-full font-semibold text-sm"
            style={{ background: '#E0524A', color: '#fff', boxShadow: '0 6px 18px rgba(224,82,74,0.3)' }}
          >
            Choose your dramas ↓
          </a>
          <span className="font-mono" style={{ fontSize: 11, color: '#A89F92' }}>
            {all.length} dramas · 8 story beats · 6 analyses
          </span>
        </div>
      </section>

      {/* ── The idea ───────────────────────────────────────── */}
      <section className="mb-14">
        <Eyebrow>THE IDEA</Eyebrow>
        <h2 className="font-display font-semibold mb-5" style={{ fontSize: 26, color: '#1B1B2A' }}>
          One letter per episode
        </h2>
        <Card className="p-6">
          <div className="grid gap-8" style={{ gridTemplateColumns: '1fr 1.2fr' }}>
            <div>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: '#54546A' }}>
                Each episode is tagged with its dominant plot beat — a misunderstanding, a confession, a
                breakup — drawn from an eight-letter alphabet. A 16-episode drama becomes a 16-letter
                “genome”. Line the genomes up and the shared skeleton of the genre appears.
              </p>
              <div className="mt-5 font-mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>
                EXAMPLE · {titleOf(EXAMPLE).toUpperCase()}
              </div>
              <div className="flex flex-wrap gap-1 mt-2">
                {raw.split('').map((t, i) => <Beat key={i} tok={t} size={26} />)}
              </div>
            </div>
            <div>
              <div className="font-mono mb-3" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>
                THE ALPHABET
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                {TOKENS.map(t => (
                  <div key={t} className="flex items-center gap-2.5">
                    <Beat tok={t} size={26} />
                    <span style={{ fontSize: 13, color: '#1B1B2A' }}>{TOKEN_COLOR[t].label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* ── Pick ───────────────────────────────────────────── */}
      <section id="pick" className="mb-14" style={{ scrollMarginTop: 80 }}>
        <Eyebrow>STEP 1</Eyebrow>
        <h2 className="font-display font-semibold mb-1.5" style={{ fontSize: 26, color: '#1B1B2A' }}>
          Choose your dramas
        </h2>
        <p className="mb-5" style={{ fontSize: 14, color: '#54546A', maxWidth: 560, lineHeight: 1.6 }}>
          Pick the ones you know or want to compare. Every analysis that follows is about <em>your</em> picks —
          you can change them at any time.
        </p>
        <Card className="p-5">
          <DramaPicker maxHeight={400} />
        </Card>
        <div className="sticky bottom-4 mt-5 flex justify-center" style={{ zIndex: 5 }}>
          <button
            disabled={n === 0}
            onClick={() => go('msa')}
            className="px-7 py-3.5 rounded-full font-semibold text-sm transition-all"
            style={{
              background: n === 0 ? '#DCD3C4' : '#1B1B2A',
              color: n === 0 ? '#A89F92' : '#F7F2EA',
              boxShadow: n === 0 ? 'none' : '0 10px 28px rgba(27,27,42,0.3)',
              cursor: n === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            {n === 0 ? 'Select at least one drama' : `Explore ${n} drama${n > 1 ? 's' : ''} →`}
          </button>
        </div>
      </section>

      {/* ── What you can explore ───────────────────────────── */}
      <section className="mb-10">
        <Eyebrow>STEP 2</Eyebrow>
        <h2 className="font-display font-semibold mb-5" style={{ fontSize: 26, color: '#1B1B2A' }}>
          Then ask it questions
        </h2>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {SECTIONS.map((s, i) => (
            <button
              key={s.id}
              onClick={() => go(s.id)}
              className="text-left rounded-2xl p-5 transition-all hover:-translate-y-0.5 flex flex-col items-start justify-start"
              style={{ background: '#fff', border: '1px solid #DCD3C4', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="font-mono" style={{ fontSize: 16, color: '#E0524A' }}>{s.icon}</span>
                <span className="font-mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: '#A89F92' }}>
                  {String(i + 1).padStart(2, '0')} · {s.short.toUpperCase()}
                </span>
              </div>
              <div className="font-display font-semibold" style={{ fontSize: 17, color: '#1B1B2A', lineHeight: 1.25 }}>
                {s.ask}
              </div>
              <p className="mt-2" style={{ fontSize: 12.5, lineHeight: 1.6, color: '#54546A' }}>{s.blurb}</p>
            </button>
          ))}
        </div>
      </section>

      <p className="pb-6" style={{ fontSize: 11, color: '#A89F92', lineHeight: 1.6, maxWidth: 640 }}>
        Methods run once on the full {all.length}-drama corpus (Needleman–Wunsch, progressive alignment, Ward clustering,
        motif statistics, ridge regression). Your selection chooses which dramas each page shows; the corpus-wide
        statistics stay the same.
      </p>
    </div>
  )
}
