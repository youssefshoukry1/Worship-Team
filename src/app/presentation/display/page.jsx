'use client';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'framer-motion';
import Image from 'next/image';
import { usePresentation } from '../../hooks/usePresentation';
import PresentationAudio from '../PresentationAudio';
import BiblePresentationVerse from '../BiblePresentationVerse';
import { readBiblePresentationReference } from '../biblePresentationDetails';
import { useLanguage } from '../../context/LanguageContext';
import { useSearchParams } from 'next/navigation';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { Suspense } from 'react';
import ChordLyrics from '../../components/ChordLyrics';

/* ─── Simplified Style for Max Performance ─── */
const grainStyle = `
  /* Hide layout navbar/header on display page */
  body > nav,
  body > header,
  #__next > nav,
  #__next > header,
  nav:not(.display-ignore),
  header:not(.display-ignore) {
    display: none !important;
  }

  /* Hide verse/section numbers rendered inside ChordLyrics in presentation mode */
  .presentation-wrapper .verse-number,
  .presentation-wrapper [class*="verse-num"],
  .presentation-wrapper [class*="section-num"],
  .presentation-wrapper [class*="sectionNumber"],
  .presentation-wrapper [class*="verseNumber"] {
    display: none !important;
  }

  @keyframes chord-appear {
    from { opacity: 0; transform: translateY(6px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes badge-in {
    from { opacity: 0; transform: translateY(-8px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  .slide-text {
    font-family: var(--font-amiri), 'Amiri', Georgia, serif;
    line-height: 1.85;
    letter-spacing: 0.01em;
    text-shadow: 0 2px 8px rgba(0,0,0,0.8);
  }

  .chord-pill {
    animation: chord-appear 0.4s ease both;
  }

  .status-badge {
    animation: badge-in 0.5s ease both;
  }
`;

/* ─── Module-level style constants ──────────────────────────────────────────
   Defined outside components so the same object reference is reused every
   render, letting React's shallow-equality reconciliation bail out early
   instead of allocating fresh objects on every re-render.
   Only truly static styles live here; anything that depends on runtime
   props or state remains inline where it appears.
────────────────────────────────────────────────────────────────────────────*/
const S = {
    grainBg: {
        background: 'radial-gradient(ellipse 78% 60% at 50% 44%, #102834 0%, #0a151f 48%, #060b12 100%)'
    },
    closeBtn: {
        width: 38,
        height: 38,
        borderRadius: '50%',
        border: '1px solid rgba(255,255,255,0.1)',
        background: 'rgba(255,255,255,0.04)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        transition: 'all 0.2s ease',
    },
    hymnLabel: {
        color: '#94b7c9',
    },
    waitingLabel: {
        color: '#eaf3ff',
    },
    waitingRoom: {
        fontSize: 'clamp(14px, 1.8vw, 20px)',
        color: '#99b6c7',
        overflowWrap: 'anywhere',
    },
    connectingSpinner: { animation: 'spin 1.2s linear infinite', transformOrigin: 'center' },
    connectingLabel: {
        fontFamily: "var(--font-im-fell-english-sc), 'IM Fell English SC', serif",
        fontSize: '12px',
        letterSpacing: '0.35em',
        color: '#99b6c7',
        textTransform: 'uppercase',
    },
    chordPillText: {
        fontFamily: "var(--font-cinzel), 'Cinzel', serif",
        fontSize: 'clamp(14px, 1.6vw, 20px)',
        fontWeight: 600,
        color: 'rgba(140,220,255,0.9)',
        letterSpacing: '0.05em',
    },
    liveAudioBadge: {
        background: 'rgba(20,49,59,0.82)',
        border: '1px solid rgba(47,196,201,0.25)',
        backdropFilter: 'blur(10px)',
    },
    rootFont: { fontFamily: "var(--font-amiri), 'Amiri', serif" },
};

function GrainBackground() {
    return (
        <>
            <style>{grainStyle}</style>
            {/* Deep atmospheric base (Static for performance) */}
            <div
                className="fixed inset-0 z-0 pointer-events-none"
                style={S.grainBg}
            />
        </>
    );
}

function CloseButton() {
    const handleClose = () => {
        // Try to close the window (works if opened via window.open)
        if (window.opener) {
            window.close();
        } else {
            window.history.back();
        }
    };

    return (
        <button
            onClick={handleClose}
            className="absolute bottom-6 right-6 z-50 group"
            title="Close display"
            style={S.closeBtn}
            onMouseEnter={e => {
                e.currentTarget.style.borderColor = 'rgba(255,80,80,0.4)';
                e.currentTarget.style.background = 'rgba(255,50,50,0.08)';
            }}
            onMouseLeave={e => {
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
            }}
        >
            {/* X icon */}
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <line x1="1" y1="1" x2="13" y2="13" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="13" y1="1" x2="1" y2="13" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
        </button>
    );
}

function DisplayHeader({ title, reserveSpace }) {
    return (
        <header data-room-display-header dir="ltr" className={`display-ignore z-20 flex items-center justify-between gap-4 ${reserveSpace
            ? 'relative mx-5 mt-3 shrink-0' : 'absolute inset-x-5 top-3'}`}>
            <Image src="/wasla0.svg" width={80} height={80} alt="Wasla" className="h-auto w-20 shrink-0 sm:w-24 md:w-28" unoptimized />
            {title && (
                <p className="font-sans min-w-0 truncate text-right text-sm font-medium" dir="auto" title={title} style={S.hymnLabel}>{title}</p>
            )}
        </header>
    );
}

const presentationTextSpacing = { fontWeight: 400, lineHeight: '1.9', letterSpacing: '0.015em' };
const presentationTextSize = scale =>
    `clamp(${Math.round(22 * scale)}px, ${(5.8 * scale).toFixed(2)}vw, ${Math.round(80 * scale)}px)`;
const presentationLineGap = scale => `clamp(14px, ${2.2 * scale}vw, ${36 * scale}px)`;

function WaitingState({ dataShowId, fontScale }) {
    const isPresent = useIsPresent();

    return (
        <motion.div
            key="waiting"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="flex w-full max-w-5xl flex-col items-center text-center"
            style={{ gap: presentationLineGap(fontScale) }}
        >
            <Image src="/animations/wasla-splash-blink.svg" width={108} height={78} alt="" className={isPresent ? undefined : 'invisible'} unoptimized />

            <div>
                <p style={{ ...S.waitingLabel, ...presentationTextSpacing, fontSize: presentationTextSize(fontScale) }}>
                    Waiting for presenter
                </p>
                {dataShowId && (
                    <p style={{ ...S.waitingRoom, ...presentationTextSpacing }}>
                        Room · {dataShowId}
                    </p>
                )}
            </div>
        </motion.div>
    );
}

function ConnectingState() {
    return (
        <motion.div
            key="connecting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center gap-5"
        >
            {/* Elegant spinner */}
            <svg width="40" height="40" viewBox="0 0 40 40">
                <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="2" />
                <circle cx="20" cy="20" r="16" fill="none" stroke="#2fc4c9" strokeWidth="2"
                    strokeDasharray="25 76"
                    strokeLinecap="round"
                    style={S.connectingSpinner}
                />
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </svg>
            <p style={S.connectingLabel}>
                Connecting
            </p>
        </motion.div>
    );
}

function ChordRow({ slideData }) {
    if (!Array.isArray(slideData) || !slideData[0]?.lines?.[0]) return null;
    const chords = slideData[0].lines[0].segments.filter(s => s.chord);
    if (!chords.length) return null;

    return (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 flex gap-3 items-center justify-center flex-wrap max-w-2xl px-6">
            {chords.map((seg, idx) => (
                <div
                    key={idx}
                    className="chord-pill"
                    style={{
                        // animationDelay is dynamic — must stay inline
                        animationDelay: `${idx * 60}ms`,
                        padding: '5px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(100,200,255,0.25)',
                        background: 'rgba(100,200,255,0.06)',
                        backdropFilter: 'blur(6px)',
                    }}
                >
                    <span
                        dir="ltr"
                        style={S.chordPillText}
                    >
                        {seg.chord}
                    </span>
                </div>
            ))}
        </div>
    );
}

function VerseSlide({ slide, fontScale }) {
    if (!slide?.text) return null;
    return (
        <div
            className="w-full flex flex-col items-center"
            dir="rtl"
            style={{ gap: presentationLineGap(fontScale) }}
        >
            {slide.text.split('\n').map((line, i) => {
                if (!line.trim()) return null;
                return (
                    <p
                        key={i}
                        className="slide-text text-center text-white w-full"
                        style={{
                            fontFamily: "var(--font-amiri), 'Amiri', 'Georgia', serif",
                            fontSize: presentationTextSize(fontScale),
                            ...presentationTextSpacing,
                            textShadow: '0 2px 12px rgba(0,0,0,0.85)',
                        }}
                    >
                        {line}
                    </p>
                );
            })}
        </div>
    );
}

// ─── Main Display Content ───────────────────────────────────────────────────

function DisplayContent() {
    const searchParams = useSearchParams();
    const dataShowId = searchParams.get('dataShowId') || '';
    const presentation = usePresentation(dataShowId, 'display');
    const { isConnected, displayState, sessionPaused, sessionEnded } = presentation;
    const { t } = useLanguage();

    // ── Font Scale ─────────────────────────────────────────────────────
    const SCALE_KEY = 'presentation_font_scale';
    const SCALE_MIN = 0.5;
    const SCALE_MAX = 2.0;
    const SCALE_STEP = 0.1;
    const [fontScale, setFontScale] = useState(() => {
        if (typeof window === 'undefined') return 1;
        const saved = parseFloat(localStorage.getItem(SCALE_KEY));
        return isNaN(saved) ? 1 : Math.min(Math.max(saved, SCALE_MIN), SCALE_MAX);
    });
    const [controlsOpen, setControlsOpen] = useState(false);

    // Hide layout navbar on mount, restore on unmount
    useEffect(() => {
        const selectors = ['nav', 'header', '[class*="navbar"]', '[class*="Navbar"]', '[class*="header"]', '[class*="Header"]'];
        const hidden = [];
        selectors.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => {
                // Only hide elements outside our display container
                if (!el.closest('.display-root')) {
                    el.dataset.displayHidden = 'true';
                    el.style.setProperty('display', 'none', 'important');
                    hidden.push(el);
                }
            });
        });
        // Also make body overflow hidden
        document.body.style.overflow = 'hidden';
        return () => {
            hidden.forEach(el => {
                el.style.removeProperty('display');
                delete el.dataset.displayHidden;
            });
            document.body.style.overflow = '';
        };
    }, []);

    const slideData    = displayState?.slides?.[displayState?.currentSlide] ?? null;
    const isBibleVerse = slideData?.type === 'verse' && typeof displayState.currentHymnId === 'string'
        && displayState.currentHymnId.startsWith('bible-');
    const hymnTitle    = displayState?.currentHymnTitle ?? null;
    const headerTitle  = isBibleVerse ? readBiblePresentationReference(hymnTitle, slideData) : hymnTitle;
    const currentSlide = displayState?.currentSlide ?? 0;
    const annotationTarget = presentation.annotationState;
    const annotatedSlide = isBibleVerse && annotationTarget?.hymnId === displayState.currentHymnId &&
        annotationTarget.slide === currentSlide ? annotationTarget : null;
    const showReset = fontScale !== 1;
    const isCleared    = displayState?.type === 'clear' || (!displayState?.currentHymnId && displayState?.type !== 'sync');
    const isWaiting    = !sessionPaused && isConnected && (isCleared || !slideData);

    function changeScale(delta) {
        const next = Math.min(Math.max(Number((fontScale + delta).toFixed(1)), SCALE_MIN), SCALE_MAX);
        setFontScale(next);
        localStorage.setItem(SCALE_KEY, String(next));
    }

    function resetScale() {
        setFontScale(1);
        localStorage.removeItem(SCALE_KEY);
    }

    return (
        <div className={`display-root grain-layer fixed inset-0 select-none overflow-hidden ${isBibleVerse ? 'flex flex-col' : ''}`} style={S.rootFont}>
            <GrainBackground />

            {/* ── Chrome ── */}
            {!isWaiting && <DisplayHeader title={headerTitle} reserveSpace={isBibleVerse} />}
            <CloseButton />

            {/* ── Font Size Controls ── */}
            {/* Always-visible toggle icon + expandable panel, bottom-left */}
            <div className="absolute bottom-6 left-6 z-50">
                <AnimatePresence mode="wait">
                    {controlsOpen ? (
                        /* ── Expanded panel ── */
                        <motion.div
                            key="panel"
                            initial={{ opacity: 0, scale: 0.9, y: 6 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 6 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                            className="flex items-center gap-1"
                            style={{
                                background: 'rgba(10,15,30,0.82)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                backdropFilter: 'blur(14px)',
                                borderRadius: '999px',
                                padding: '5px 8px',
                                boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
                            }}
                        >
                            {/* Decrease */}
                            <button
                                onClick={() => changeScale(-SCALE_STEP)}
                                disabled={fontScale <= SCALE_MIN}
                                title={isBibleVerse ? 'Zoom out' : 'Decrease font size'}
                                style={{
                                    width: 32, height: 32, borderRadius: '50%',
                                    background: 'rgba(255,255,255,0.06)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    cursor: fontScale <= SCALE_MIN ? 'not-allowed' : 'pointer',
                                    opacity: fontScale <= SCALE_MIN ? 0.3 : 1,
                                    transition: 'opacity 0.2s, background 0.2s',
                                }}
                            >
                                <ZoomOut size={14} style={{ color: 'rgba(255,255,255,0.65)' }} />
                            </button>

                            {/* Percentage label */}
                            <span style={{
                                fontFamily: 'monospace',
                                fontSize: '11px',
                                color: showReset ? '#8ce0e4' : 'rgba(255,255,255,0.35)',
                                letterSpacing: '0.05em',
                                minWidth: '34px',
                                textAlign: 'center',
                                transition: 'color 0.3s',
                            }}>
                                {Math.round(fontScale * 100)}%
                            </span>

                            {/* Increase */}
                            <button
                                onClick={() => changeScale(SCALE_STEP)}
                                disabled={fontScale >= SCALE_MAX}
                                title={isBibleVerse ? 'Zoom in' : 'Increase font size'}
                                style={{
                                    width: 32, height: 32, borderRadius: '50%',
                                    background: 'rgba(255,255,255,0.06)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    cursor: fontScale >= SCALE_MAX ? 'not-allowed' : 'pointer',
                                    opacity: fontScale >= SCALE_MAX ? 0.3 : 1,
                                    transition: 'opacity 0.2s, background 0.2s',
                                }}
                            >
                                <ZoomIn size={14} style={{ color: 'rgba(255,255,255,0.65)' }} />
                            </button>

                            {/* Reset — only shows when not at 100% */}
                            {showReset && (
                                <button
                                    onClick={resetScale}
                                    title="Reset to 100%"
                                    style={{
                                        width: 32, height: 32, borderRadius: '50%',
                                        background: 'rgba(255,255,255,0.06)',
                                        border: '1px solid rgba(255,255,255,0.1)',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        cursor: 'pointer',
                                    }}
                                >
                                    <RotateCcw size={12} style={{ color: 'rgba(255,255,255,0.45)' }} />
                                </button>
                            )}

                            {/* Close / collapse */}
                            <button
                                onClick={() => setControlsOpen(false)}
                                title="Close"
                                style={{
                                    width: 32, height: 32, borderRadius: '50%',
                                    background: 'rgba(255,255,255,0.04)',
                                    border: '1px solid rgba(255,255,255,0.06)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    cursor: 'pointer', marginLeft: 2,
                                }}
                            >
                                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                                    <line x1="1" y1="1" x2="9" y2="9" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" strokeLinecap="round" />
                                    <line x1="9" y1="1" x2="1" y2="9" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" strokeLinecap="round" />
                                </svg>
                            </button>
                        </motion.div>
                    ) : (
                        /* ── Collapsed icon button ── */
                        <motion.button
                            key="icon"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ duration: 0.18 }}
                            onClick={() => setControlsOpen(true)}
                            title={isBibleVerse ? 'Zoom' : 'Font size'}
                            style={{
                                width: 36, height: 36, borderRadius: '50%',
                                background: 'rgba(10,15,30,0.65)',
                                border: `1px solid ${showReset ? 'rgba(47,196,201,0.4)' : 'rgba(255,255,255,0.08)'}`,
                                backdropFilter: 'blur(10px)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                cursor: 'pointer',
                                boxShadow: showReset ? '0 0 10px rgba(47,196,201,0.15)' : 'none',
                                transition: 'border-color 0.3s, box-shadow 0.3s',
                            }}
                        >
                            <ZoomIn size={15} style={{ color: showReset ? '#8ce0e4' : 'rgba(255,255,255,0.4)' }} />
                        </motion.button>
                    )}
                </AnimatePresence>
            </div>

            {/* ── Live audio indicator ── */}
            <PresentationAudio
                presentation={presentation}
                className="absolute top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3 py-1.5 rounded-full status-badge text-cyan-200 text-xs font-semibold"
                style={S.liveAudioBadge}
            />

            {/* ── Main content ── */}
            <div className={`relative z-10 flex w-full flex-col items-center justify-center ${isBibleVerse
                ? 'min-h-0 flex-1 overflow-hidden px-2 pt-2 pb-[4.5rem]' : 'h-full px-8 py-8'}`}>
                <AnimatePresence mode="wait">
                    {sessionEnded ? (
                        <p key="session-ended" role="status" className="max-w-md text-center text-white/80">{t('liveSessionEnded')}</p>
                    ) : sessionPaused ? (
                        <p key="session-paused" role="status" className="max-w-md text-center text-white/80">{t('liveSessionsPaused')}</p>
                    ) : !isConnected ? (
                        <ConnectingState />
                    ) : isWaiting ? (
                        <WaitingState dataShowId={dataShowId} fontScale={fontScale} />
                    ) : (
                        <motion.div
                            key={`${displayState?.currentHymnId}-${currentSlide}`}
                            initial={{ opacity: 0, y: 20, filter: 'blur(10px)' }}
                            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                            exit={{ opacity: 0, y: -20, filter: 'blur(10px)' }}
                            transition={{ duration: 0.3, ease: 'easeOut' }}
                            className={`relative w-full flex flex-col items-center justify-center text-center ${isBibleVerse ? 'h-full' : 'pb-[calc(4em_+_1px)]'}`}
                        >
                            {/* ── Lyrics / Bible Container ── */}
                            <div className={`presentation-wrapper w-full ${isBibleVerse ? 'flex min-h-0 flex-1 flex-col' : 'max-w-5xl'}`}>
                                {isBibleVerse ? (
                                    <BiblePresentationVerse text={slideData.text} zoom={fontScale} insetX={16} insetY={8} target={annotatedSlide} annotations={annotatedSlide && {
                                        marks: annotatedSlide.marks, target: annotatedSlide,
                                        subscribe: presentation.subscribeAnnotationPreview,
                                    }} />
                                ) : slideData?.type === 'verse' ? (
                                    <VerseSlide slide={slideData} fontScale={fontScale} />
                                ) : (
                                    <ChordLyrics
                                        chordedLyrics={Array.isArray(slideData) ? slideData : [slideData]}
                                        showChords={false}
                                        presentation={true}
                                        fontScale={fontScale}
                                    />
                                )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}

export default function DisplayPage() {
    return (
        <Suspense fallback={
            <div className="fixed inset-0 flex items-center justify-center" style={S.grainBg}>
                <svg width="36" height="36" viewBox="0 0 40 40">
                    <circle cx="20" cy="20" r="16" fill="none" stroke="#2fc4c9" strokeWidth="2"
                        strokeDasharray="25 76" strokeLinecap="round"
                        style={{ animation: 'spin 1.2s linear infinite', transformOrigin: 'center' }}
                    />
                    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                </svg>
            </div>
        }>
            <DisplayContent />
        </Suspense>
    );
}
