'use client';

import { useContext, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Edit3, Loader2, X } from 'lucide-react';
import { UserContext } from '../context/User_Context';
import { useLanguage } from '../context/LanguageContext';
import { getApiBaseUrl } from '../utils/apiBase';
import { showToast } from '../components/ToastContainer';
import Portal from '../Portal/Portal';

const API_URL = getApiBaseUrl();

export default function ProfileIdentityEditor({ editType, initialValue, profile, updateHeader, onClose }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(true);
    const dismiss = () => setOpen(false);
    const { isLogin, setLogin, setUsername } = useContext(UserContext);
    const [editValue, setEditValue] = useState(initialValue);
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const [usernameCheck, setUsernameCheck] = useState({ checking: false, available: null, reason: '' });

    // Debounced username availability check
    useEffect(() => {
        if (editType !== 'username') return;

        const currentVal = (editValue || '').trim().toLowerCase();
        const originalVal = (profile?.user?.username || '').trim().toLowerCase();

        if (!currentVal) {
            setUsernameCheck({ checking: false, available: null, reason: '' });
            return;
        }

        if (currentVal === originalVal) {
            setUsernameCheck({ checking: false, available: true, reason: 'Current username', isCurrent: true });
            return;
        }

        if (!/^[a-z0-9_]+$/.test(currentVal)) {
            setUsernameCheck({
                checking: false,
                available: false,
                reason: 'Only letters, numbers, and underscores (_).'
            });
            return;
        }

        setUsernameCheck({ checking: true, available: null, reason: '' });
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`${API_URL}/users/check-username?username=${encodeURIComponent(currentVal)}`, { signal: controller.signal });
                const data = await res.json();
                if (controller.signal.aborted) return;
                if (data.available) {
                    setUsernameCheck({ checking: false, available: true, reason: 'Username is available' });
                } else {
                    setUsernameCheck({ checking: false, available: false, reason: data.reason || 'Username is already taken' });
                }
            } catch {
                if (!controller.signal.aborted) setUsernameCheck({ checking: false, available: false, reason: 'Error checking username' });
            }
        }, 350);

        return () => { clearTimeout(timer); controller.abort(); };
    }, [editValue, editType, profile?.user?.username]);

    const handleSaveEdit = async () => {
        if (isSavingEdit) return;
        const trimmed = editValue.trim();

        if (editType === 'name') {
            if (!trimmed) {
                showToast({ message: 'Name cannot be empty', type: 'error' });
                return;
            }
            if (trimmed === profile?.user?.Name) {
                dismiss();
                return;
            }

            setIsSavingEdit(true);
            try {
                const res = await fetch(`${API_URL}/users/update-name`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${isLogin}`
                    },
                    body: JSON.stringify({ name: trimmed })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.msg || 'Failed to update name');

                updateHeader(prev => prev ? {
                    ...prev,
                    user: { ...prev.user, Name: trimmed }
                } : prev);

                showToast({ message: 'Name updated successfully', type: 'success' });
                dismiss();
            } catch (err) {
                showToast({ message: err.message || 'Error updating name', type: 'error' });
            } finally {
                setIsSavingEdit(false);
            }
        } else if (editType === 'username') {
            const lower = trimmed.toLowerCase();
            if (!lower) {
                showToast({ message: 'Username cannot be empty', type: 'error' });
                return;
            }
            if (lower === profile?.user?.username) {
                dismiss();
                return;
            }
            if (!usernameCheck.available || usernameCheck.isCurrent) {
                showToast({ message: usernameCheck.reason || 'Invalid username', type: 'error' });
                return;
            }

            setIsSavingEdit(true);
            try {
                const res = await fetch(`${API_URL}/users/set-username`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${isLogin}`
                    },
                    body: JSON.stringify({ username: lower })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.msg || 'Failed to set username');

                if (data.token) {
                    localStorage.setItem('user_Taspe7_Token', data.token);
                    setLogin(data.token);
                }
                if (data.username) {
                    localStorage.setItem('user_Taspe7_Username', data.username);
                    setUsername(data.username);
                }

                updateHeader(prev => prev ? {
                    ...prev,
                    user: { ...prev.user, username: data.username || lower }
                } : prev);

                showToast({ message: 'Username updated successfully', type: 'success' });
                dismiss();
            } catch (err) {
                showToast({ message: err.message || 'Error updating username', type: 'error' });
            } finally {
                setIsSavingEdit(false);
            }
        }
    };

    return <Portal>
        <AnimatePresence onExitComplete={onClose}>
            {open && <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                role="dialog" aria-label={editType === 'name' ? t('editName') : t('editUsername')} className="fixed inset-0 z-[500] flex items-center justify-center p-4"
                style={{ isolation: 'isolate' }}
            >
                <div 
                    className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                    onClick={() => { if (!isSavingEdit) dismiss(); }}
                />
                <motion.div
                    initial={{ y: 20, opacity: 0, scale: 0.95 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    exit={{ y: 20, opacity: 0, scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                    className="relative w-full max-w-sm bg-app-panel rounded-2xl overflow-hidden flex flex-col p-5"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                                <Edit3 className="w-4 h-4" />
                            </div>
                            <h3 className="text-sm font-bold text-white">
                                {editType === 'name' ? t('editName') : t('editUsername')}
                            </h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => { if (!isSavingEdit) dismiss(); }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="mb-4">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                            {editType === 'name' ? t('displayName') : t('username')}
                        </label>
                        <div className="relative flex items-center">
                            {editType === 'username' && (
                                <span className="absolute left-3 text-sm font-bold text-sky-400 select-none">
                                    @
                                </span>
                            )}
                            <input
                                type="text"
                                autoFocus
                                value={editValue}
                                onChange={(e) => setEditValue(editType === 'username' ? e.target.value.toLowerCase().replace(/\s+/g, '') : e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveEdit();
                                }}
                                maxLength={editType === 'name' ? 50 : 30}
                                placeholder={editType === 'name' ? t('enterYourName') : 'username'}
                                className={`w-full bg-white/5 border rounded-xl py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 transition-colors ${
                                    editType === 'username' ? 'pl-8 pr-9' : 'px-3.5'
                                } ${
                                    editType === 'username' && editValue.trim()
                                        ? usernameCheck.checking
                                            ? 'border-sky-500/40 focus:ring-sky-500/40'
                                            : usernameCheck.available
                                            ? 'border-emerald-500/50 focus:ring-emerald-500/50'
                                            : 'border-rose-500/50 focus:ring-rose-500/50'
                                        : 'border-white/10 focus:border-sky-400/50 focus:ring-sky-400/30'
                                }`}
                            />
                            {editType === 'username' && editValue.trim() && (
                                <div className="absolute right-3 flex items-center">
                                    {usernameCheck.checking ? (
                                        <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
                                    ) : usernameCheck.available ? (
                                        <Check className="w-4 h-4 text-emerald-400" />
                                    ) : (
                                        <X className="w-4 h-4 text-rose-400" />
                                    )}
                                </div>
                            )}
                        </div>

                        {editType === 'username' && editValue.trim() && (
                            <p className={`text-[11px] mt-1.5 font-medium flex items-center gap-1 ${
                                usernameCheck.checking
                                    ? 'text-slate-400'
                                    : usernameCheck.available
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                            }`}>
                                {usernameCheck.checking ? t('checkingAvailability') : usernameCheck.reason}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                        <button
                            type="button"
                            onClick={() => dismiss()}
                            disabled={isSavingEdit}
                            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-50"
                        >
                            {t('cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveEdit}
                            disabled={
                                isSavingEdit ||
                                !editValue.trim() ||
                                (editType === 'name' && editValue.trim() === profile?.user?.Name) ||
                                (editType === 'username' && (!usernameCheck.available || usernameCheck.isCurrent || usernameCheck.checking))
                            }
                            className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 disabled:opacity-40 disabled:hover:bg-sky-500"
                        >
                            {isSavingEdit && <Loader2 className="w-3 h-3 animate-spin" />}
                            {t('save')}
                        </button>
                    </div>
                </motion.div>
            </motion.div>}
        </AnimatePresence>
    </Portal>;
}
