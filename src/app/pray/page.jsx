'use client';

// Before changing this page or its dependencies, read ./README.md.
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Heart, Layers } from 'lucide-react';
import { UserContext } from '../context/User_Context';
import { useLanguage } from '../context/LanguageContext';
import { useTabPageActive } from '../components/TabPageActivity';
import { waitForNativeLaunch } from '../utils/nativeLaunch';
import { peekPrayerOpen, readPrayerNotificationTarget } from '../utils/prayerNotificationNavigation';
import PrayerComposer from './PrayerComposer';
import PrayerHistory from './PrayerHistory';
import PrayerHistoryTabs from './PrayerHistoryTabs';
import PrayerSettings from './PrayerSettings';
import { ListPanel } from './PrayerCards';
import { usePrayerField, usePrayerSession } from './PrayerSessionProvider';
import { prayerCircleText } from './prayerCircleText';
import privacyStyles from './PrayerBackup.module.css';

const EMPTY_PRAYERS = [];

function PendingHistory() {
    const [tab] = usePrayerField('activePrayTab');
    const { t, language } = useLanguage();
    const personal = tab === 'personal';
    return <>
        <PrayerHistoryTabs />
        <div className="scroll-mt-3">
            <ListPanel title={personal ? t('myPrayTimeNotes') : prayerCircleText(language).circle}
                icon={personal ? Heart : Layers} items={EMPTY_PRAYERS} active
                scope={personal ? 'personal' : 'shared:all'} loadingLabel={t('loadingSavedPrayers')} />
        </div>
    </>;
}

export default function PrayPage() {
    const { user_id: userId, isLogin: token } = useContext(UserContext);
    const { t } = useLanguage();
    const session = usePrayerSession();
    const pageActive = useTabPageActive();
    const [historyStarted, setHistoryStarted] = usePrayerField('historyStarted');
    const [requestedHistory, setRequestedHistory] = useState(false);
    const pageRef = useRef(null);
    const history = useRef(null);
    const pendingSave = useRef(null);

    useEffect(() => {
        if (!pageActive || historyStarted) return;
        let active = true;
        void waitForNativeLaunch().then(() => {
            if (active) setHistoryStarted(true);
        });
        return () => { active = false; };
    }, [pageActive, historyStarted, setHistoryStarted]);

    useLayoutEffect(() => {
        if (!pageActive || historyStarted) return;
        const checkTarget = () => {
            if (peekPrayerOpen(userId) || readPrayerNotificationTarget(window.location.search)) setRequestedHistory(true);
        };
        checkTarget();
        window.addEventListener('taspe7:prayer-target-ready', checkTarget);
        return () => window.removeEventListener('taspe7:prayer-target-ready', checkTarget);
    }, [pageActive, historyStarted, userId]);

    const save = useCallback(entry => {
        if (!session.active) return;
        if (history.current) history.current.save(entry);
        else pendingSave.current = entry;
        session.set('activePrayTab', entry.sharedWith ? 'shared' : 'personal');
        if (entry.sharedWith) session.set('circleFilter', 'sent');
    }, [session]);
    const backupPrayers = useCallback(() => history.current?.backupPrayers() || EMPTY_PRAYERS, []);
    const restore = useCallback(() => {
        if (history.current) return history.current.restore();
        window.dispatchEvent(new CustomEvent('taspe7:prayer-push', { detail: { type: 'PRAY_SHARED' } }));
    }, []);

    return (
        <section ref={pageRef} className={`${privacyStyles.prayerPage} app-page min-h-screen pb-[100px] pt-8 px-4 text-white transition-colors duration-150`}>
            <div className="max-w-5xl mx-auto">
                <div className="grid grid-cols-1 gap-5 sm:gap-6">
                    <div className="app-card rounded-3xl border shadow-xl shadow-black/20 p-4 sm:p-6">
                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                                <Heart className="w-5 h-5 text-sky-300" />
                                <h3 className="text-base sm:text-lg font-bold text-white">{t('prayTime')}</h3>
                            </div>
                            <PrayerSettings pageRef={pageRef} getPrayTime={backupPrayers} token={userId ? token : null}
                                userId={userId} onRestored={restore} />
                        </div>
                        <PrayerComposer onSaved={save} />
                    </div>
                    {historyStarted || requestedHistory
                        ? <PrayerHistory actionsRef={history} pendingSave={pendingSave} historyStarted={Boolean(historyStarted)} />
                        : <PendingHistory />}
                </div>
            </div>
        </section>
    );
}
