'use client';

import { ArrowLeft, X } from 'lucide-react';
import Portal from '../Portal/Portal';
import { useLanguage } from '../context/LanguageContext';
import { returnFromSettings } from '../utils/profileNavigation';

export function BibleRecordCardsSkeleton({ highlights, count = 3, label }) {
    return <div data-profile-records-skeleton role="status" aria-label={label} aria-busy="true">
        <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
            {Array.from({ length: count }, (_, index) => <div key={index} className="app-card space-y-3 rounded-2xl border p-4">
                <div className="flex items-center justify-between gap-6">
                    <div className="h-4 w-24 rounded-md bg-slate-400/20" />
                    <div className="h-3 w-14 rounded-md bg-slate-400/20" />
                </div>
                <div className="h-3 w-full rounded-md bg-slate-400/20" />
                <div className="h-3 w-2/3 rounded-md bg-slate-400/20" />
                {!highlights && <div className="h-9 w-full rounded-lg bg-slate-400/10" />}
                <div className="h-8 w-9 rounded-lg bg-slate-400/20" />
            </div>)}
        </div>
    </div>;
}

export default function ProfileSettingsSkeleton({ view }) {
    const { t } = useLanguage();
    const records = view !== 'bible-settings';
    const highlights = view === 'highlights';
    const title = t(records ? (highlights ? 'bibleHighlights' : 'bibleNotes') : 'bibleSettings');

    return <div data-profile-settings-skeleton={view}>
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
                <button type="button" onClick={returnFromSettings} title={t('back')}
                    className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white hover:bg-white/10">
                    <ArrowLeft className="size-5" />
                </button>
                <div>
                    <h1 className="text-xl font-bold text-white sm:text-2xl">{title}</h1>
                    {records ? <div aria-hidden="true" className="mt-1 h-3 w-14 rounded-md bg-slate-400/20" />
                        : <p className="text-xs text-slate-400">{t('bibleSettingsDesc')}</p>}
                </div>
            </div>
            {records && <div aria-hidden="true" className="h-9 w-48 rounded-xl border border-white/10 bg-white/5" />}
        </div>
        {records ? <BibleRecordCardsSkeleton highlights={highlights} label={title} /> :
            <div role="status" aria-label={title} aria-busy="true">
                <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
                    {[2, 3, 2].map((rows, index) => <div key={index} className="space-y-2">
                        <div className="h-3 w-24 rounded-md bg-slate-400/20" />
                        <div className="app-card divide-y divide-white/5 rounded-2xl border">
                            {Array.from({ length: rows }, (_, row) => <div key={row} className="flex min-h-12 items-center justify-between px-4">
                                <div className="h-3 w-2/5 rounded-md bg-slate-400/20" />
                                <div className="h-5 w-12 rounded-lg bg-slate-400/15" />
                            </div>)}
                        </div>
                    </div>)}
                </div>
            </div>}
    </div>;
}

export function ProfileEditorSkeleton({ label, onClose, photo = false }) {
    const { t } = useLanguage();
    return <Portal>
        <div role="dialog" aria-label={label} className={photo
            ? 'fixed inset-0 z-[10002] flex items-center justify-center bg-black'
            : 'fixed inset-0 z-[500] flex items-center justify-center bg-black/70 p-4'}>
            <div className={photo ? 'relative flex size-full items-center justify-center' : 'relative w-full max-w-sm rounded-2xl bg-app-panel p-5'}>
                <button type="button" onClick={onClose} aria-label={t('close')} className="absolute end-4 top-4 rounded-lg p-2 text-slate-400 hover:bg-white/10">
                    <X className="size-4" />
                </button>
                <div role="status" aria-label={label} aria-busy="true" className={photo ? 'w-full max-w-md px-6' : 'w-full'}>
                    {photo ? <div aria-hidden="true" className="aspect-square w-full rounded-2xl bg-slate-400/15 motion-safe:animate-pulse" /> :
                        <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
                            <div className="h-7 w-2/5 rounded-lg bg-slate-400/20" />
                            <div className="h-10 w-full rounded-xl bg-slate-400/15" />
                            <div className="ms-auto h-9 w-24 rounded-xl bg-slate-400/20" />
                        </div>}
                </div>
            </div>
        </div>
    </Portal>;
}
