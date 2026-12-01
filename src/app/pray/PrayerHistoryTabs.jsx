'use client';

import { Inbox, Layers, Lock, Send, Users } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { usePrayerField } from './PrayerSessionProvider';
import { prayerCircleText } from './prayerCircleText';

export default function PrayerHistoryTabs({ unreadPrayCount = 0 }) {
    const { t, language } = useLanguage();
    const circleText = prayerCircleText(language);
    const [activePrayTab, setActivePrayTab] = usePrayerField('activePrayTab');
    const [circleFilter, setCircleFilter] = usePrayerField('circleFilter');
    return (
        <div className="flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setActivePrayTab('personal')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${activePrayTab === 'personal'
                            ? 'bg-white/20 text-white border border-white/10 shadow-sm'
                            : 'bg-white/5 text-slate-400 hover:text-white border border-white/5 hover:bg-white/10'
                            }`}
                    >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t('prayMyJournal')}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActivePrayTab('shared')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${activePrayTab === 'shared'
                            ? 'bg-white/20 text-white border border-white/10 shadow-sm'
                            : 'bg-white/5 text-slate-400 hover:text-white border border-white/5 hover:bg-white/10'
                            }`}
                    >
                        <Users className="w-3.5 h-3.5" />
                        <span>{circleText.circle}</span>
                        {unreadPrayCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-[#00C2FF] text-[#020817] flex items-center gap-1 shadow-sm shadow-[#00C2FF]/30">
                                <span className="sr-only">{circleText.unread}</span>
                                <span>{unreadPrayCount}</span>
                            </span>
                        )}
                    </button>
                </div>

                {activePrayTab === 'shared' && (
                    <div role="group" aria-label={circleText.circle} className="flex flex-wrap items-center gap-1 min-w-0 max-w-full w-full sm:w-auto bg-white/[0.04] p-1 rounded-2xl border border-white/10">
                        {[
                            ['all', Layers, circleText.all],
                            ['unread', Inbox, circleText.unread],
                            ['received', Inbox, circleText.received],
                            ['sent', Send, circleText.sent],
                        ].map(([filter, Icon, label]) => (
                            <button key={filter} type="button" onClick={() => setCircleFilter(filter)}
                                aria-pressed={circleFilter === filter}
                                className={`flex-auto min-w-0 max-w-full min-h-11 px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${circleFilter === filter ? 'bg-white/20 text-white' : 'text-slate-400 hover:text-white hover:bg-white/10'}`}>
                                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{label}</span>
                                {filter === 'unread' && unreadPrayCount > 0 && <span className="min-w-4 px-1 py-0.5 rounded-md text-[10px] bg-sky-500/20 text-sky-300">{unreadPrayCount}</span>}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
