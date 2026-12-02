'use client';

import { useContext, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { UserContext } from '../context/User_Context';
import { useLanguage } from '../context/LanguageContext';
import { showToast } from '../components/ToastContainer';
import { getApiBaseUrl } from '../utils/apiBase';
import styles from '../components/testimonies/testimonies.module.css';

const labels = {
    en: ['Love this reply', 'Remove love', 'Your reply was loved', 'Could not update the reaction.'],
    ar: ['أحب هذا الرد', 'إزالة الإعجاب', 'أعجب صديقك بردك', 'تعذّر تحديث التفاعل.'],
    de: ['Diese Antwort lieben', 'Reaktion entfernen', 'Deine Antwort wurde geliebt', 'Die Reaktion konnte nicht aktualisiert werden.'],
};

async function readReaction(url, token, options) {
    const response = await fetch(url, { ...options, cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    if (response.status === 404 && options.method !== 'PUT') return null;
    if (!response.ok) throw new Error('Prayer reply reaction unavailable.');
    return response.json();
}

export default function PrayerReplyLove({ shareId, respondedAt, active, received = false }) {
    const { isLogin: token, user_id: userId } = useContext(UserContext);
    const { language } = useLanguage();
    const client = useQueryClient();
    const key = ['prayer-reply-love', userId, shareId, respondedAt];
    const url = `${getApiBaseUrl()}/users/pray-time/shares/${encodeURIComponent(shareId)}/reply-love`;
    const [love, remove, lovedByFriend, failed] = labels[language] || labels.en;
    const enabled = Boolean(active && token && userId && shareId && respondedAt);
    const { data } = useQuery({
        queryKey: key,
        queryFn: ({ signal }) => readReaction(url, token, { signal }),
        enabled,
        staleTime: 30000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: false,
    });
    useEffect(() => {
        if (!enabled) return;
        const refresh = event => {
            if (event.detail?.shareId === shareId) {
                void client.invalidateQueries({ queryKey: ['prayer-reply-love', userId, shareId] });
            }
        };
        window.addEventListener('taspe7:prayer-reply-love', refresh);
        return () => window.removeEventListener('taspe7:prayer-reply-love', refresh);
    }, [client, enabled, shareId, userId]);

    const mutation = useMutation({
        mutationFn: loved => readReaction(url, token, {
            method: 'PUT', body: JSON.stringify({ loved, respondedAt: data.respondedAt }),
        }),
        networkMode: 'always',
        onSuccess: reaction => client.setQueryData(key, reaction),
        onError: () => {
            showToast({ message: failed, type: 'error' });
            void client.invalidateQueries({ queryKey: key });
        },
    });
    if (!data?.respondedAt || Date.parse(data.respondedAt) !== Date.parse(respondedAt)) return null;

    if (received) {
        return data.loved ? <span className="ms-auto inline-flex size-8 shrink-0" role="img" aria-label={lovedByFriend} title={lovedByFriend}>
            <span className={`${styles.loveButton} ${styles.loved}`}>
                <Heart size={18} strokeWidth={1.7} fill="currentColor" aria-hidden="true" />
            </span>
        </span> : null;
    }
    if (!data.canReact) return null;
    const loved = mutation.isPending ? mutation.variables : data.loved;
    return <span className="ms-auto inline-flex size-8 shrink-0">
        <button type="button" className={`${styles.loveButton} ${loved ? styles.loved : ''}`}
            aria-pressed={loved} aria-label={loved ? remove : love} title={loved ? remove : love}
            disabled={mutation.isPending} onClick={event => {
                event.stopPropagation();
                if (!mutation.isPending) mutation.mutate(!loved);
            }}>
            <Heart size={18} strokeWidth={1.7} fill={loved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
    </span>;
}
