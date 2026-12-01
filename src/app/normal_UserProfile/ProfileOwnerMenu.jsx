'use client';

import { useContext } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, CreditCard, GalleryHorizontalEnd, Globe, Highlighter, LifeBuoy, NotebookText, Settings, SlidersHorizontal, Sun } from 'lucide-react';
import { UserContext } from '../context/User_Context';
import { useLanguage } from '../context/LanguageContext';
import { useSwipePreference } from '../utils/swipePreferences';
import { useTheme } from '../context/ThemeContext';
import { rememberSettingsRoute } from '../utils/profileNavigation';
import AiUsageSettings from '../components/profile/AiUsageSettings';

export default function ProfileOwnerMenu({ profile, loading, pageActive, menuCount, navigateToView }) {
    const { user_id, isLogin, logout } = useContext(UserContext);
    const { t, language, setLanguage } = useLanguage();
    const { toggleTheme, isDark } = useTheme();
    const [swipeEnabled, setSwipeEnabled] = useSwipePreference();
    const router = useRouter();
    const openSettingsRoute = href => { rememberSettingsRoute(href); router.push(href); };
    const handleLogout = () => { logout(); router.replace('/login'); };
    const saved = key => typeof window === 'undefined' ? null : localStorage.getItem(key);
    const bibleTranslation = saved('taspe7_bible_translation') || 'AVD';
    const bibleVerseFontSize = Number(saved('taspe7_bible_verse_font_size')) || 20;
    const bibleViewMode = saved('taspe7_bible_view_mode') || 'paragraph';
    return (
        <div className="space-y-5" data-preview-content={loading || !profile?.user?._id ? 'profile-menu' : undefined}>
            <AiUsageSettings userId={user_id} token={isLogin} active={pageActive} />
            {/* Bible Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('bible')}
                </h3>
                <div className="app-card rounded-xl border divide-y divide-white/5 overflow-hidden">
                    <button
                        type="button"
                        onClick={() => navigateToView('highlights')}
                        className="w-full flex items-center justify-between min-h-[52px] px-4 py-2 hover:bg-white/5 transition-colors text-left gap-3"
                    >
                        <div className="flex items-center gap-3">
                            <Highlighter className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <span className="text-sm font-medium text-white">{t('highlights')}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-slate-400 font-medium">
                                {menuCount('highlights')} {menuCount('highlights') === 1 ? t('record') : t('records')}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-600" />
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigateToView('notes')}
                        className="w-full flex items-center justify-between min-h-[52px] px-4 py-2 hover:bg-white/5 transition-colors text-left gap-3"
                    >
                        <div className="flex items-center gap-3">
                            <NotebookText className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <span className="text-sm font-medium text-white">{t('notes')}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-slate-400 font-medium">
                                {menuCount('notes')} {menuCount('notes') === 1 ? t('record') : t('records')}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-600" />
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigateToView('bible_settings')}
                        className="w-full flex items-center justify-between min-h-[52px] px-4 py-2 hover:bg-white/5 transition-colors text-left gap-3"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <SlidersHorizontal className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <div className="min-w-0">
                                <span className="text-sm font-medium text-white block">{t('settings')}</span>
                                <span className="text-xs text-slate-400">
                                    {bibleTranslation} • {bibleVerseFontSize}px • {bibleViewMode === 'paragraph' ? t('continuous') : t('vertical')}
                                </span>
                            </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" />
                    </button>
                </div>
            </div>

            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('plansAndSubscription')}
                </h3>
                <div className="app-card rounded-xl border divide-y divide-white/5 overflow-hidden">
                    <button
                        type="button"
                        onClick={() => openSettingsRoute('/plans')}
                        className="w-full flex items-center justify-between min-h-[52px] px-4 py-2 hover:bg-white/5 transition-colors text-left gap-3"
                    >
                        <div className="flex items-center gap-3">
                            <CreditCard className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <span className="text-sm font-medium text-white">{t('plansAndSubscription')}</span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" />
                    </button>
                    <button type="button" disabled className="w-full flex items-center justify-between gap-3 min-h-[52px] px-4 py-2 text-left cursor-not-allowed">
                        <div className="flex items-center gap-3">
                            <LifeBuoy className="w-[18px] h-[18px] text-slate-600 shrink-0" />
                            <span className="text-sm font-medium text-slate-400">{t('support')}</span>
                        </div>
                        <span className="rounded-md bg-white/5 px-2 py-1 text-[10px] font-medium text-slate-400">{t('comingSoon')}</span>
                    </button>
                </div>
            </div>

            {/* Appearance Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('appearance')}
                </h3>
                <div className="app-card rounded-xl border divide-y divide-white/5 overflow-hidden">
                    <div className="flex items-center justify-between min-h-[52px] px-4 py-2">
                        <div className="flex items-center gap-3">
                            <Sun className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <div>
                                <p className="text-sm font-medium text-white">{t('theme')}</p>
                                <p className="text-xs text-slate-400">{isDark ? t('darkMode') : t('lightMode')}</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${isDark ? 'bg-sky-500' : 'bg-slate-700'}`}
                            aria-label="Toggle Theme"
                            role="switch"
                            aria-checked={isDark}
                        >
                            <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isDark ? 'translate-x-6' : 'translate-x-1'}`}
                            />
                        </button>
                    </div>
                </div>
            </div>

            {(profile?.user?.global_role || profile?.user?.role) === 'PROGRAMER' && (
                <div>
                    <h3 className="mb-2 px-1 text-xs font-medium text-slate-400">{t('roleProgrammer')}</h3>
                    <button type="button" onClick={() => openSettingsRoute('/ProgramerDashboard')} className="flex w-full items-center justify-between rounded-xl border border-sky-400/20 bg-sky-400/5 min-h-11 px-3 py-2 text-left hover:bg-sky-400/10">
                        <div className="flex items-center gap-2.5"><div><span className="block text-sm font-medium text-white">{t('appControlCenter')}</span><span className="mt-0.5 block text-xs text-slate-400">{t('appControlCenterDesc')}</span></div></div>
                    </button>
                </div>
            )}

            {/* General Settings Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('generalSettings')}
                </h3>
                <div className="app-card rounded-xl border divide-y divide-white/5 overflow-hidden">
                    <div className="flex items-center justify-between gap-4 min-h-[52px] px-4 py-2">
                        <div className="flex items-center gap-3">
                            <GalleryHorizontalEnd className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <div>
                                <p id="swipe-setting-label" className="text-sm font-medium text-white">{t('swipeBetweenPages')}</p>
                                <p id="swipe-setting-description" className="mt-0.5 text-xs text-slate-400">{t('swipeBetweenPagesDesc')}</p>
                            </div>
                        </div>
                        <button type="button" role="switch" aria-checked={swipeEnabled} aria-labelledby="swipe-setting-label" aria-describedby="swipe-setting-description"
                            onClick={() => setSwipeEnabled(!swipeEnabled)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-400 ${swipeEnabled ? 'bg-sky-500' : 'bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${swipeEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                        </button>
                    </div>
                    <div className="flex items-center justify-between min-h-[52px] px-4 py-2">
                        <div className="flex items-center gap-3">
                            <Settings className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                            <div>
                                <p className="text-sm font-medium text-white">{t('generalPreferences')}</p>
                                <p className="text-xs text-slate-400">{t('generalPreferencesDesc')}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Translations Group */}
            <div>
                <h3 className="text-xs font-medium text-slate-400 mb-2 px-1">
                    {t('translationsAndLanguage')}
                </h3>
                <div className="app-card rounded-xl border min-h-[52px] px-4 py-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <Globe className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                        <div>
                            <p className="text-sm font-medium text-white">
                                {t('appLanguage')}
                            </p>
                            <p className="text-xs text-slate-400">
                                {language === 'ar' ? 'العربية' : 'English'}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl p-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => setLanguage('ar')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                language === 'ar'
                                    ? 'bg-sky-500 text-slate-950 shadow-md'
                                    : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            العربية
                        </button>
                        <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                language === 'en'
                                    ? 'bg-sky-500 text-slate-950 shadow-md'
                                    : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            English
                        </button>
                    </div>
                </div>
            </div>

            <section>
                <h2 className="mb-2 px-1 text-xs font-bold text-slate-400">{language === 'ar' ? 'حول التطبيق' : 'About'}</h2>
                <button type="button" onClick={() => openSettingsRoute('/bible-credits')}
                    className="w-full min-h-11 rounded-xl bg-white/5 px-3 text-start text-sm font-medium hover:bg-white/10">
                    {language === 'ar' ? 'حقوق ترجمات الكتاب المقدس' : 'Bible translation credits'}
                </button>
            </section>

            {/* Logout Button */}
            <div className="pt-2">
                <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2.5 min-h-11 py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 hover:border-rose-500/30 font-medium text-sm transition-all duration-200 active:scale-[0.99] cursor-pointer"
                >
                    <span>{t('logout')}</span>
                </button>
            </div>
        </div>
    );
}
