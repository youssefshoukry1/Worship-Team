'use client';

import { useEffect, useState } from 'react';
import { Ellipsis, Highlighter, LineSquiggle, Pencil, Undo2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { showToast } from '../components/ToastContainer';
import { eraseHighlightWords } from './annotationGeometry';

const EMPTY = [];
const button = 'grid size-9 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-sky-400';

export function usePresenterAnnotations({ hymn, slide, room, state, send }) {
    const { t } = useLanguage();
    const [mode, setMode] = useState(null);
    const [open, setOpen] = useState(false);
    const [local, setLocal] = useState(() => new Map());
    const enabled = !!hymn?.isBible;
    const target = state && state.hymnId === hymn?._id && state.slide === slide ? state : null;
    const marks = (room ? target?.marks : local.get(slide)) || EMPTY;

    useEffect(() => { setLocal(new Map()); setMode(null); setOpen(false); }, [hymn]);

    function onError(code) {
        showToast({ message: t(code === 'limit' ? 'annotationLimit' : 'annotationUnavailable'), type: 'info', duration: 3500 });
    }

    function change(update) {
        if (room) {
            send?.(target, update, onError);
            return;
        }
        if (update.action === 'add' && marks.filter(mark => mark.kind === update.kind).length >= 32) {
            onError('limit');
            return;
        }
        const next = new Map(local);
        if (update.action === 'clear') next.delete(slide);
        else if (update.action === 'erase-highlight') {
            const remaining = eraseHighlightWords(marks, update.start, update.end);
            if (remaining.filter(mark => mark.kind === 'highlight').length > 32) return onError('limit');
            next.set(slide, remaining);
        }
        else if (update.action === 'undo' && marks.length <= 1) next.delete(slide);
        else next.set(slide, update.action === 'undo' ? marks.slice(0, -1) : [...marks, update]);
        if (JSON.stringify([...next]).length > 128 * 1024) { onError('limit'); return; }
        setLocal(next);
    }

    const toggle = () => { if (open) setMode(null); setOpen(!open); };
    return {
        enabled, open, toggle, marks, target, change,
        mode: enabled ? mode : null,
        toggleMode: value => setMode(current => current === value ? null : value),
        onCommit: mark => change({ action: 'add', ...mark }),
        onPreview: room && target ? packet => send?.(target, packet) : undefined,
    };
}

export default function PresenterAnnotationTools({ annotations }) {
    const { t } = useLanguage();
    const [more, setMore] = useState(false);
    const { open, toggle, mode, toggleMode, marks, change } = annotations;
    const tools = [['highlight', 'annotationHighlight', Highlighter], ['pen', 'annotationPen', LineSquiggle]];
    return (
        <div className="relative flex items-center" data-presentation-annotation-tools>
            <button type="button" className={`${button} bg-white/5`} onClick={() => { setMore(false); toggle(); }}
                aria-label={t('annotationTools')} title={t('annotationTools')} aria-expanded={open}>
                <Pencil size={17} aria-hidden="true" />
            </button>
            {open && (
                <div role="group" aria-label={t('annotationTools')} className="absolute left-full top-0 z-30 ml-1 flex rounded-lg bg-app-panel px-1 shadow-lg" dir="ltr">
                    {tools.map(([value, label, Icon]) => (
                        <button key={value} type="button" className={`${button} ${mode === value ? 'bg-sky-500/20 text-sky-300' : ''}`}
                            title={t(label)} aria-label={t(label)} aria-pressed={mode === value} onClick={() => { setMore(false); toggleMode(value); }}>
                            <Icon size={17} aria-hidden="true" />
                        </button>
                    ))}
                    <button type="button" className={button} title={t('annotationUndo')} aria-label={t('annotationUndo')} disabled={!marks.length} onClick={() => change({ action: 'undo' })}>
                        <Undo2 size={17} aria-hidden="true" />
                    </button>
                    {marks.length > 0 && (
                        <button type="button" className={button} title={t('annotationMore')} aria-label={t('annotationMore')} aria-expanded={more} onClick={() => setMore(!more)}>
                            <Ellipsis size={17} aria-hidden="true" />
                        </button>
                    )}
                    {more && marks.length > 0 && <button type="button" className="absolute end-0 top-full mt-1 whitespace-nowrap rounded-lg bg-app-panel px-3 py-2 text-sm shadow-lg"
                        onClick={() => { setMore(false); change({ action: 'clear' }); }}>{t('annotationClear')}</button>}
                </div>
            )}
        </div>
    );
}
