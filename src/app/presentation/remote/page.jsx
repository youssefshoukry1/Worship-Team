'use client';
import PageSkeleton from '../../components/PageSkeleton';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import PresentationAudio from '../PresentationAudio';
import { usePresentation } from '../../hooks/usePresentation';
import { useLanguage } from '../../context/LanguageContext';
import { ChevronLeft, ChevronRight, XCircle, Wifi, WifiOff } from 'lucide-react';

function RemoteContent() {
    const searchParams = useSearchParams();
    const dataShowId = searchParams.get('dataShowId') || '';
    const presentation = usePresentation(dataShowId, 'remote');
    const { isConnected, broadcastSlide, clearDisplay, displayState, sessionPaused, sessionEnded } = presentation;
    const { t } = useLanguage();
    if (sessionPaused || sessionEnded) return (
        <main className="grid min-h-screen place-items-center bg-[#0a0a14] p-6 text-center text-white">
            <p role="status" className="max-w-md">{t(sessionEnded ? 'liveSessionEnded' : 'liveSessionsPaused')}</p>
        </main>
    );

    const currentSlide = displayState?.currentSlide ?? 0;
    const totalSlides = displayState?.slides?.length ?? 0;
    const hymnTitle = displayState?.currentHymnTitle ?? null;

    return (
        <div className="min-h-screen bg-[#0a0a14] text-white flex flex-col items-center justify-center gap-8 p-6">
            <div className="text-center">
                <h1 className="text-xl font-bold text-sky-400 mb-1">Mobile Remote</h1>
                {hymnTitle ? (
                    <p className="text-sm text-gray-400">{hymnTitle}</p>
                ) : (
                    <p className="text-sm text-gray-600">No hymn active</p>
                )}
                {totalSlides > 0 && (
                    <p className="text-xs text-gray-600 mt-1 font-mono">
                        {currentSlide + 1} / {totalSlides}
                    </p>
                )}
            </div>

            {/* Connection dot */}
            <div className={`flex items-center gap-2 text-xs px-3 py-1 rounded-full border ${isConnected
                ? 'text-green-400 border-green-700/40 bg-green-900/20'
                : 'text-red-400 border-red-700/40 bg-red-900/20'}`}>
                {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isConnected ? `Live · ${dataShowId}` : 'Connecting…'}
            </div>

            <PresentationAudio presentation={presentation}
                className="flex items-center gap-2 rounded-full border border-emerald-700/40 bg-emerald-900/20 px-3 py-1 text-xs font-bold text-emerald-400" />

            {/* Navigation */}
            <div className="flex items-center gap-6">
                <button
                    onClick={() => broadcastSlide(currentSlide - 1)}
                    disabled={currentSlide === 0}
                    className="w-20 h-20 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-white disabled:opacity-20 active:scale-95 transition-all"
                >
                    <ChevronRight size={40} />
                </button>
                <button
                    onClick={() => broadcastSlide(currentSlide + 1)}
                    disabled={currentSlide >= totalSlides - 1}
                    className="w-20 h-20 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-white disabled:opacity-20 active:scale-95 transition-all"
                >
                    <ChevronLeft size={40} />
                </button>
            </div>

            {/* Next Slide Preview */}
            <div className="w-full max-w-sm px-6">
                <p className="text-xs text-gray-500 font-bold uppercase tracking-widest mb-2 text-center">Next Slide</p>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-4 min-h-24 flex items-center justify-center text-center">
                    {currentSlide < totalSlides - 1 && displayState?.slides ? (
                        <p className="text-gray-400 text-sm whitespace-pre-line line-clamp-3" dir="rtl">
                            {(() => {
                                const nextSlide = displayState.slides[currentSlide + 1];
                                const text = typeof nextSlide === 'string' ? nextSlide : nextSlide.text;
                                return text.replace(/\[|\]/g, '');
                            })()}
                        </p>
                    ) : (
                        <p className="text-gray-600 text-sm italic">End of presentation</p>
                    )}
                </div>
            </div>

            <button
                onClick={clearDisplay}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-900/20 border border-red-700/30 text-red-400 text-sm hover:bg-red-900/40 active:scale-95 transition-all mt-4"
            >
                <XCircle size={16} /> End/Clear Display
            </button>
        </div>
    );
}

export default function RemotePage() {
    return (
        <Suspense fallback={
            <PageSkeleton variant="presentation" fullPage />
        }>
            <RemoteContent />
        </Suspense>
    );
}
