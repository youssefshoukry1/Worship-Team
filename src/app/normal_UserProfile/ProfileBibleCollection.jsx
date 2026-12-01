'use client';

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { AlignJustify, ArrowLeft, Book, Check, Edit3, List, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import Portal from '../Portal/Portal';
import { useLanguage } from '../context/LanguageContext';
import { isProfilePath, profileScrollPosition, profileView, returnFromSettings } from '../utils/profileNavigation';
import { getApiBaseUrl } from '../utils/apiBase';
import { watchBibleChanges, writeBibleChange } from '../utils/bibleChanges';
import { showToast } from '../components/ToastContainer';
import { createProfileBiblePages } from '../components/profile/profileBiblePages';
import { ProfileBibleFooter, ProfileBibleList } from '../components/profile/ProfileBibleList';

import { BibleRecordCardsSkeleton } from './ProfileSettingsSkeleton';

const API_URL = getApiBaseUrl();

let recordDateFormatter;
const formatDate = (value, fallback = 'N/A') => {
    if (!value) return fallback;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return fallback;
    recordDateFormatter ??= new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
    return recordDateFormatter.format(date);
};

const formatVerseNumbers = (nums) => {
    if (!nums || nums.length === 0) return '';
    const sorted = [...nums].sort((a, b) => a - b);
    const isConsecutive = sorted.every((num, i) => i === 0 || num === sorted[i - 1] + 1);
    if (isConsecutive && sorted.length > 1) {
        return `${sorted[0]}-${sorted[sorted.length - 1]}`;
    }
    return sorted.join(', ');
};

const getHighlightHex = (colorId) => {
    if (!colorId) return '#38bdf8';
    if (colorId.startsWith('#')) return colorId;

    const standard = {
        teal: '#2fc4c9', lavender: '#DAB6FC', lightgray: '#EDEDED',
        sage: '#8BB388', pinkred: '#FF2158', coral: '#F85E3B',
        cyan: '#2fc4c9', pink: '#DAB6FC', red: '#FF2158',
        yellow: '#EDEDED', green: '#8BB388', blue: '#2fc4c9', orange: '#F85E3B'
    };
    if (standard[colorId]) return standard[colorId];

    if (typeof window !== 'undefined') {
        try {
            const savedCustom = localStorage.getItem('taspe7_custom_highlights_list_v2') || localStorage.getItem('taspe7_custom_highlights_list');
            if (savedCustom) {
                const parsed = JSON.parse(savedCustom);
                const found = parsed.find(c => c.id === colorId);
                if (found && found.hex) return found.hex.startsWith('#') ? found.hex : `#${found.hex}`;
            }
        } catch { }
    }

    if (colorId.startsWith('custom-')) {
        const potentialHex = colorId.replace('custom-', '');
        if (/^[0-9a-fA-F]{3,8}$/.test(potentialHex)) {
            return '#' + potentialHex;
        }
    }

    return '#38bdf8';
};

export default function ProfileBibleCollection({ kind, userId: user_id, token: isLogin, pageActive, collectionCache }) {
    const { t, language } = useLanguage();
    const [collection] = useState(() => collectionCache.get(kind) || createProfileBiblePages(API_URL, user_id, isLogin, kind));
    const records = useSyncExternalStore(collection.subscribe, collection.snapshot, collection.snapshot);
    useLayoutEffect(() => { collectionCache.set(kind, collection); }, [collectionCache, kind, collection]);
    useLayoutEffect(() => {
        if (!pageActive || !isProfilePath(location.pathname) || profileView() !== kind || collection.anchor) return;
        window.scrollTo({ top: profileScrollPosition() ?? 0, behavior: 'instant' });
    }, [pageActive, kind, collection]);
    useEffect(() => {
        if (!pageActive || !isLogin) return;
        const open = () => { void collection.load(); };
        open();
        const unsubscribe = watchBibleChanges(event => {
            if (event.owner !== user_id || event.api !== API_URL || event.kind !== kind) return;
            collection.invalidate();
            void collection.load(false, !event.reconcile && !event.rejected && event.version == null);
        });
        window.addEventListener('online', open);
        return () => { unsubscribe(); collection.cancel(); window.removeEventListener('online', open); };
    }, [collection, kind, pageActive, isLogin, user_id]);
    const highlights = kind === 'highlights';
    const viewModeKey = highlights ? 'taspe7_highlights_view_mode' : 'taspe7_notes_view_mode';
    const [viewMode, setViewMode] = useState(() => typeof window === 'undefined' ? 'list' : localStorage.getItem(viewModeKey) || 'list');
    const changeViewMode = mode => {
        setViewMode(mode);
        localStorage.setItem(viewModeKey, mode);
    };

    const [noteModalConfig, setNoteModalConfig] = useState(null);
    const [noteText, setNoteText] = useState('');
    const [isSubmittingNote, setIsSubmittingNote] = useState(false);

    async function changeAnnotation(kind, remove, record, value) {
        const entries = record.verses.map(v => ({
            verseId: String(v.verseId), noteId: kind === 'notes' && v._id ? String(v._id) : undefined,
            bookName: record.bookName, chapter: record.chapter, verseNumber: v.verseNumber, text: v.text, value,
        }));
        const synced = await writeBibleChange(API_URL, user_id, isLogin, kind, remove, entries);
        if (!synced) showToast({ message: 'Saved on this device. Will sync when online.', type: 'offline' });
    }

    async function deleteAnnotation(kind, record) {
        if (!window.confirm(kind === 'notes' ? 'Delete this Bible note?' : 'Delete this highlight?')) return;
        try { await changeAnnotation(kind, true, record); }
        catch (error) { showToast({ message: error.message, type: 'error' }); }
    }

    const handleSaveNote = async () => {
        if (!noteText.trim() || !noteModalConfig || isSubmittingNote) return;
        setIsSubmittingNote(true);
        try {
            await changeAnnotation('notes', false, noteModalConfig.data, noteText);
            setNoteModalConfig(null);
            setNoteText('');
        } catch (error) { showToast({ message: error.message, type: 'error' }); }
        finally { setIsSubmittingNote(false); }
    };

    const handleEditBibleNote = (noteItem) => {
        setNoteText(noteItem.note);
        setNoteModalConfig({ data: noteItem, existingNote: noteItem.note });
    };

    // Lock scroll when modal is open
    useEffect(() => {
        if (!noteModalConfig) return;
        const bodyOverflow = document.body.style.overflow;
        const rootOverflow = document.documentElement.style.overflow;
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = bodyOverflow;
            document.documentElement.style.overflow = rootOverflow;
        };
    }, [noteModalConfig]);


    const renderHighlight = (highlight) => {
        const hex = getHighlightHex(highlight.color);
        return (
            <div key={highlight._id} className="app-card rounded-2xl border p-4 sm:p-5 hover:bg-white/5 transition-all duration-300 relative overflow-hidden group shadow-xl shadow-black/20">
                <div className="absolute top-0 bottom-0 right-0 w-1.5 opacity-80" style={{ backgroundColor: hex }}></div>
                <div className="flex flex-col sm:flex-row justify-between items-start gap-2 sm:gap-4 relative z-10 pr-2">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                            <h4 className="text-base font-bold text-white tracking-tight">{highlight.bookName}</h4>
                            <span className="text-[10px] text-slate-400 font-bold">
                                {highlight.chapter}:{formatVerseNumbers(highlight.verseNumbers)}
                            </span>
                            <span className="text-[10px] text-slate-500 font-bold ml-auto sm:ml-0">
                                {formatDate(highlight.date)}
                            </span>
                        </div>

                        {viewMode === 'list' ? (
                            <div className="space-y-2 mt-2">
                                {highlight.verses.map((v) => (
                                    <p key={v.verseId} className="text-xs sm:text-sm text-slate-200 leading-relaxed py-1" dir="rtl">
                                        <span className="text-sky-400/80 font-bold ml-1.5">[{v.verseNumber}]</span>
                                        {v.text}
                                    </p>
                                ))}
                            </div>
                        ) : (
                            <div className="mt-2">
                                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed py-1" style={{ lineHeight: 1.8 }} dir="rtl">
                                    {highlight.verses.map((v, i) => (
                                        <span key={v.verseId}>
                                            <span className="text-sky-400/80 font-bold ml-1.5">[{v.verseNumber}]</span>
                                            {v.text}
                                            {i < highlight.verses.length - 1 && <span className="inline-block w-2.5" />}
                                        </span>
                                    ))}
                                </p>
                            </div>
                        )}
                    </div>
                    <button
                        onClick={() => deleteAnnotation('highlights', highlight)}
                        className="p-2 rounded-lg bg-white/5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-white/5 shrink-0 self-start"
                        title={t('deleteHighlight')}
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>
        );
    };
    const renderNote = (note) => (
        <div key={note._id} className="app-card rounded-2xl border p-4 sm:p-5 hover:bg-white/5 transition-all duration-300 relative overflow-hidden group shadow-xl shadow-black/20">
            <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2.5 flex-wrap">
                        <h4 className="text-base font-bold text-white tracking-tight">{note.bookName}</h4>
                        <span className="text-[10px] text-slate-400 font-bold">
                            {note.chapter}:{formatVerseNumbers(note.verseNumbers)}
                        </span>
                        <span className="text-[10px] text-slate-500 font-bold ml-auto sm:ml-0">
                            {formatDate(note.date)}
                        </span>
                    </div>

                    {viewMode === 'list' ? (
                        <div className="space-y-2 mb-3">
                            {note.verses.map((v) => (
                              <p key={v.verseId} className="text-xs sm:text-sm text-slate-300 leading-relaxed py-1" dir="rtl">
                                    <span className="text-sky-400 font-bold ml-1.5">[{v.verseNumber}]</span>
                                    {v.text}
                                </p>
                            ))}
                        </div>
                    ) : (
                        <div className="mb-3">
                            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed py-1" dir="rtl" style={{ lineHeight: 1.8 }}>
                                {note.verses.map((v, i) => (
                                    <span key={v.verseId}>
                                        <span className="text-sky-400 font-bold ml-1.5">[{v.verseNumber}]</span>
                                        {v.text}
                                        {i < note.verses.length - 1 && <span className="inline-block w-2.5" />}
                                    </span>
                                ))}
                            </p>
                        </div>
                    )}

                    <div className="flex flex-col gap-1.5 pt-1">
                        <p className="text-[9px] uppercase tracking-widest text-sky-400/70 font-black">{t('myPersonalNote')}</p>
                        <p className="text-sm text-slate-200 font-medium leading-relaxed" dir="rtl">
                            {note.note}
                        </p>
                    </div>
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0 self-start">
                    <button
                        onClick={() => handleEditBibleNote(note)}
                        className="p-2 rounded-lg bg-white/5 text-slate-400 hover:text-sky-400 hover:bg-sky-500/10 transition-all border border-white/5"
                        title={t('editNote')}
                    >
                        <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                        onClick={() => deleteAnnotation('notes', note)}
                        className="p-2 rounded-lg bg-white/5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-white/5"
                        title={t('deleteNote')}
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );

    return <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
                <button type="button" onClick={returnFromSettings} title={t('back')}
                    className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-white transition-colors shrink-0">
                    <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">{t(highlights ? 'bibleHighlights' : 'bibleNotes')}</h1>
                    <p className="text-xs text-slate-400">{records.ready ? records.total : '?'} {records.total === 1 ? t('record') : t('records')}</p>
                </div>
            </div>
            <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-1 self-start sm:self-auto">
                {[['list', 'vertical', List], ['paragraph', 'continuous', AlignJustify]].map(([mode, label, Icon]) => (
                    <button key={mode} type="button" onClick={() => changeViewMode(mode)} title={t(label + 'View')}
                        className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all ${viewMode === mode ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>
                        <Icon className="w-3.5 h-3.5" /><span>{t(label)}</span>
                    </button>
                ))}
            </div>
        </div>
        {!records.ready && !records.error ? <BibleRecordCardsSkeleton highlights={highlights}
            label={t(highlights ? 'bibleHighlights' : 'bibleNotes')} /> : records.total === 0 && !records.error ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-slate-500 rounded-3xl border border-white/5 bg-white/[0.02]">
                {highlights ? <Sparkles className="w-10 h-10 mb-3 opacity-20" /> : <Book className="w-10 h-10 mb-3 opacity-20" />}
                <p className="text-xs font-semibold">{t(highlights ? 'noBibleHighlightsYet' : 'noBibleNotesYet')}</p>
            </div>
        ) : <ProfileBibleList active={pageActive} state={records} store={collection} render={highlights ? renderHighlight : renderNote} />}
        {(records.ready || records.error) && <ProfileBibleFooter store={collection} state={records} active={pageActive} language={language}
            loadingFallback={records.nextCursor && <BibleRecordCardsSkeleton highlights={highlights} count={1}
                label={t(highlights ? 'bibleHighlights' : 'bibleNotes')} />} />}
            {/* Note Write Modal */}
            <AnimatePresence>
                {noteModalConfig && (
                    <Portal>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 z-[10001] flex items-end sm:items-center justify-center p-0 sm:p-6"
                            style={{ isolation: 'isolate' }}
                        >
                            <div
                                className="absolute inset-0 bg-black/70 backdrop-blur-md"
                                onClick={() => { setNoteModalConfig(null); setNoteText(''); }}
                            />
                            <motion.div
                                initial={{ y: 60, opacity: 0, scale: 0.97 }}
                                animate={{ y: 0, opacity: 1, scale: 1 }}
                                exit={{ y: 40, opacity: 0, scale: 0.97 }}
                                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                                className="relative w-full sm:max-w-lg bg-gradient-to-b from-[#0d1a2d] to-[#080f1c] border border-sky-500/20 rounded-t-3xl sm:rounded-3xl shadow-[0_0_60px_-10px_rgba(56,189,248,0.3)] overflow-hidden flex flex-col"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div className="sm:hidden w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 mb-1" />
                                <div className="h-px bg-gradient-to-r from-transparent via-sky-500/60 to-transparent" />

                                <div className="px-6 py-5 flex items-start justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center shrink-0">
                                            <Edit3 className="w-4 h-4 text-sky-400" />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-bold text-white">
                                                {t('updateBibleNote')}
                                            </h3>
                                            <p className="text-[10px] text-sky-400/60 font-mono uppercase tracking-widest mt-0.5">
                                                {noteModalConfig.data.bookName} {noteModalConfig.data.chapter}:{formatVerseNumbers(noteModalConfig.data.verseNumbers || [noteModalConfig.data.verseNumber])}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => { setNoteModalConfig(null); setNoteText(''); }}
                                        className="p-1.5 text-white/30 hover:text-white/80 rounded-lg hover:bg-white/10 transition-all shrink-0 mt-0.5"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="mx-6 mb-4 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] max-h-36 overflow-y-auto">
                                    {noteModalConfig.data.verses ? (
                                        <div className="space-y-1.5" dir="rtl">
                                            {noteModalConfig.data.verses.map((v) => (
                                                <p key={v.verseId || v.verseNumber} className="text-sm text-white/50 leading-relaxed">
                                                    <span className="text-sky-400 font-bold ml-1">[{v.verseNumber}]</span> {v.text}
                                                </p>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-sm text-white/50 leading-relaxed line-clamp-3" dir="rtl">
                                            {noteModalConfig.data.text}
                                        </p>
                                    )}
                                </div>

                                <div className="px-6 pb-2">
                                    <textarea
                                        autoFocus
                                        value={noteText}
                                        onChange={(e) => setNoteText(e.target.value)}
                                        placeholder={t('editNotePlaceholder')}
                                        rows={4}
                                        className="w-full bg-white/[0.04] border border-white/10 focus:border-sky-500/50 rounded-xl px-4 py-3 text-white placeholder-white/20 focus:outline-none focus:ring-1 focus:ring-sky-500/30 resize-none text-sm leading-relaxed transition-all"
                                        dir="rtl"
                                    />
                                </div>

                                <div className="flex items-center gap-3 px-6 py-5">
                                    <button
                                        onClick={() => { setNoteModalConfig(null); setNoteText(''); }}
                                        className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/5 transition-all border border-white/10"
                                    >
                                        {t('cancel')}
                                    </button>
                                    <button
                                        onClick={handleSaveNote}
                                        disabled={isSubmittingNote || !noteText.trim()}
                                        className="flex-[2] py-2.5 rounded-xl text-sm font-bold bg-sky-600 hover:bg-sky-500 text-white transition-all disabled:opacity-40 flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20"
                                    >
                                        {isSubmittingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                        {t('updateNoteBtn')}
                                    </button>
                                </div>
                            </motion.div>
                        </motion.div>
                    </Portal>
                )}
            </AnimatePresence>

    </div>;
}
