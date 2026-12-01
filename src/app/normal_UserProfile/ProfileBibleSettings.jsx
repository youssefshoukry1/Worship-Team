'use client';

import { useState } from 'react';
import { AlignJustify, ArrowLeft, Check, List, Sliders } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import AiStudyModeSettings from '../components/profile/AiStudyModeSettings';
import AiUsageSettings from '../components/profile/AiUsageSettings';
import { returnFromSettings } from '../utils/profileNavigation';

const BIBLE_TRANSLATIONS = [
    { id: 'AVD', name: 'فانديك (AVD)', desc: 'Arabic Van Dyck' },
];

export default function ProfileBibleSettings({ userId: user_id, token: isLogin, pageActive }) {
    const { t } = useLanguage();
    // Bible settings synced with Bible reader
    const [bibleTranslation, setBibleTranslation] = useState(() => {
        if (typeof window === 'undefined') return 'AVD';
        return localStorage.getItem('taspe7_bible_translation') || 'AVD';
    });
    const handleSetBibleTranslation = (tr) => {
        setBibleTranslation(tr);
        if (typeof window !== 'undefined') {
            localStorage.setItem('taspe7_bible_translation', tr);
        }
    };

    const [bibleVerseFontSize, setBibleVerseFontSize] = useState(() => {
        if (typeof window === 'undefined') return 20;
        const saved = localStorage.getItem('taspe7_bible_verse_font_size');
        return saved ? parseInt(saved, 10) : 20;
    });
    const handleSetBibleVerseFontSize = (val) => {
        setBibleVerseFontSize(val);
        if (typeof window !== 'undefined') {
            localStorage.setItem('taspe7_bible_verse_font_size', val.toString());
        }
    };

    const [bibleVerseSpacing, setBibleVerseSpacing] = useState(() => {
        if (typeof window === 'undefined') return 16;
        const saved = localStorage.getItem('taspe7_bible_verse_spacing');
        return saved ? parseInt(saved, 10) : 16;
    });
    const handleSetBibleVerseSpacing = (val) => {
        setBibleVerseSpacing(val);
        if (typeof window !== 'undefined') {
            localStorage.setItem('taspe7_bible_verse_spacing', val.toString());
        }
    };

    const [bibleViewMode, setBibleViewMode] = useState(() => {
        if (typeof window === 'undefined') return 'paragraph';
        return localStorage.getItem('taspe7_bible_view_mode') || 'paragraph';
    });
    const handleSetBibleViewMode = (mode) => {
        setBibleViewMode(mode);
        if (typeof window !== 'undefined') {
            localStorage.setItem('taspe7_bible_view_mode', mode);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-3 mb-6">
                <button
                    type="button"
                    onClick={returnFromSettings}
                    className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-white transition-colors shrink-0"
                    title={t('back')}
                >
                    <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
                        <Sliders className="w-5 h-5 text-slate-300" />
                        {t('bibleSettings')}
                    </h1>
                    <p className="text-xs text-slate-400">{t('bibleSettingsDesc')}</p>
                </div>
            </div>

            <AiStudyModeSettings userId={user_id} />
            <AiUsageSettings userId={user_id} token={isLogin} active={pageActive} />

            {/* Translation Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('translation')}
                </h3>
                <div className="app-card rounded-2xl border divide-y divide-white/5 overflow-hidden shadow-xl shadow-black/20">
                    {BIBLE_TRANSLATIONS.map((tr) => {
                        const isSelected = bibleTranslation === tr.id;
                        return (
                            <button
                                key={tr.id}
                                type="button"
                                onClick={() => handleSetBibleTranslation(tr.id)}
                                className="w-full flex items-center justify-between p-4 hover:bg-white/5 transition-colors text-left"
                            >
                                <div className="flex items-center gap-3">
                                    <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${isSelected ? 'border-sky-400 bg-sky-400' : 'border-white/30'}`}>
                                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-app-panel" />}
                                    </div>
                                    <div>
                                        <p className="text-sm sm:text-base font-semibold text-white">{tr.name}</p>
                                        <p className="text-xs text-slate-400">{tr.desc}</p>
                                    </div>
                                </div>
                                {isSelected && <Check className="w-4 h-4 text-sky-400" />}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Verse Controls Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('verseControls')}
                </h3>
                <div className="app-card rounded-2xl border divide-y divide-white/5 overflow-hidden shadow-xl shadow-black/20">
                    {/* View Mode */}
                    <div className="flex items-center justify-between p-4">
                        <div className="flex items-center gap-3.5">
                            <div>
                                <p className="text-sm sm:text-base font-semibold text-white">{t('verseDisplayMode')}</p>
                                <p className="text-xs text-slate-400">{bibleViewMode === 'list' ? t('verseDisplayVertical') : t('verseDisplayContinuous')}</p>
                            </div>
                        </div>
                        <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-1">
                            <button
                                type="button"
                                onClick={() => handleSetBibleViewMode('list')}
                                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all ${bibleViewMode === 'list' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
                            >
                                <List className="w-3.5 h-3.5" />
                                <span>{t('vertical')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSetBibleViewMode('paragraph')}
                                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all ${bibleViewMode === 'paragraph' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
                            >
                                <AlignJustify className="w-3.5 h-3.5" />
                                <span>{t('continuous')}</span>
                            </button>
                        </div>
                    </div>

                    {/* Font Size */}
                    <div className="flex items-center justify-between p-4">
                        <div className="flex items-center gap-3.5">
                            <div>
                                <p className="text-sm sm:text-base font-semibold text-white">{t('fontSize')}</p>
                                <p className="text-xs text-slate-400">{t('fontSizeDesc')}</p>
                            </div>
                        </div>
                        <div className="flex items-center border border-white/10 rounded-xl overflow-hidden bg-white/5">
                            <button
                                type="button"
                                onClick={() => handleSetBibleVerseFontSize(Math.max(16, bibleVerseFontSize - 2))}
                                className="h-8 px-3 flex items-center justify-center bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition-colors active:bg-white/20"
                                title={t('decreaseFontSize')}
                            >
                                -A
                            </button>
                            <span className="font-bold min-w-[36px] px-2 text-center text-xs text-sky-400">
                                {bibleVerseFontSize}px
                            </span>
                            <button
                                type="button"
                                onClick={() => handleSetBibleVerseFontSize(Math.min(44, bibleVerseFontSize + 2))}
                                className="h-8 px-3 flex items-center justify-center bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition-colors active:bg-white/20"
                                title={t('increaseFontSize')}
                            >
                                +A
                            </button>
                        </div>
                    </div>

                    {/* Verse Spacing */}
                    <div className="flex items-center justify-between p-4">
                        <div className="flex items-center gap-3.5">
                            <div>
                                <p className="text-sm sm:text-base font-semibold text-white">{t('verseSpacing')}</p>
                                <p className="text-xs text-slate-400">{t('verseSpacingDesc')}</p>
                            </div>
                        </div>
                        <div className="flex items-center border border-white/10 rounded-xl overflow-hidden bg-white/5">
                            <button
                                type="button"
                                onClick={() => handleSetBibleVerseSpacing(Math.max(2, bibleVerseSpacing - 2))}
                                className="h-8 px-3 flex items-center justify-center bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition-colors active:bg-white/20"
                                title={t('decreaseSpacing')}
                            >
                                -
                            </button>
                            <span className="font-bold min-w-[36px] px-2 text-center text-xs text-sky-400">
                                {bibleVerseSpacing}px
                            </span>
                            <button
                                type="button"
                                onClick={() => handleSetBibleVerseSpacing(Math.min(36, bibleVerseSpacing + 2))}
                                className="h-8 px-3 flex items-center justify-center bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition-colors active:bg-white/20"
                                title={t('increaseSpacing')}
                            >
                                +
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Live Preview Box */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('livePreview')}
                </h3>
                <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-5 shadow-xl shadow-black/20" dir="rtl">
                    <div className="flex items-center gap-2 mb-3">
                        <span className="bg-sky-500/20 text-sky-300 text-xs font-bold px-2.5 py-0.5 rounded-lg border border-sky-500/20">
                            يوحنا 1:1-2 ({bibleTranslation})
                        </span>
                    </div>
                    {bibleViewMode === 'list' ? (
                        <div className="flex flex-col">
                            <p
                                className="text-slate-200 leading-relaxed font-arabic"
                                style={{ fontSize: `${bibleVerseFontSize}px`, marginBottom: `${bibleVerseSpacing}px` }}
                            >
                                <span className="text-sky-400 font-bold ml-2 text-xs">[1]</span>
                                فِي الْبَدْءِ كَانَ الْكَلِمَةُ، وَالْكَلِمَةُ كَانَ عِنْدَ اللهِ، وَكَانَ الْكَلِمَةُ اللهَ.
                            </p>
                            <p
                                className="text-slate-200 leading-relaxed font-arabic"
                                style={{ fontSize: `${bibleVerseFontSize}px` }}
                            >
                                <span className="text-sky-400 font-bold ml-2 text-xs">[2]</span>
                                هذَا كَانَ فِي الْبَدْءِ عِنْدَ اللهِ.
                            </p>
                        </div>
                    ) : (
                        <p
                            className="text-slate-200 leading-relaxed font-arabic"
                            style={{ fontSize: `${bibleVerseFontSize}px`, lineHeight: 1.8 }}
                        >
                            <span className="text-sky-400 font-bold ml-1.5 text-xs">[1]</span>
                            فِي الْبَدْءِ كَانَ الْكَلِمَةُ، وَالْكَلِمَةُ كَانَ عِنْدَ اللهِ، وَكَانَ الْكَلِمَةُ اللهَ.
                            <span className="inline-block w-3" />
                            <span className="text-sky-400 font-bold ml-1.5 text-xs">[2]</span>
                            هذَا كَانَ فِي الْبَدْءِ عِنْدَ اللهِ.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
