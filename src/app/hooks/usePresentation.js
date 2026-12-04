'use client';
import { useEffect, useRef, useCallback, useState } from 'react';
import { getApiBaseUrl } from '../utils/apiBase';

const API_URL = getApiBaseUrl();
const SOCKET_URL = (process.env.NEXT_PUBLIC_SOCKET_URL || API_URL.replace(/\/api\/?$/, '')).replace(/\/+$/, '');

/**
 * usePresentation
 * Manages live presentation slides and Cloudflare Realtime audio.
 */
export function usePresentation(dataShowId, role = 'controller', setHostRoom, setHostDeadline) {
    const socketRef = useRef(null);
    const [isConnected, setIsConnected] = useState(false);
    const [displayState, setDisplayState] = useState(null);

    const [isAudioActive, setIsAudioActive] = useState(false);
    const [remoteAudioStream, setRemoteAudioStream] = useState(null);
    const [audioPending, setAudioPending] = useState(false);
    const [audioError, setAudioError] = useState(null);
    const [audioTransport, setAudioTransport] = useState(null);
    const [remoteAudioLive, setRemoteAudioLive] = useState(false);
    const audioStatusRef = useRef(null);
    const audioConnectionRef = useRef(null);
    const hostAudioRef = useRef(null);
    const joinedRef = useRef(false);

    const localStreamRef = useRef(null);

    // Session timer & Limit exceeded state
    const [remainingSeconds, setRemainingSeconds] = useState(null);
    const [limitModalInfo, setLimitModalInfo] = useState({ show: false, message: '', resetAt: null });
    const [sessionEnded, setSessionEnded] = useState(false);
    const [sessionPaused, setSessionPaused] = useState(false);
    const [annotationState, setAnnotationState] = useState(null);
    const annotationPreview = useRef(null);

    const subscribeAnnotationPreview = useCallback(listener => {
        annotationPreview.current = listener;
        return () => {
            if (annotationPreview.current === listener) annotationPreview.current = null;
        };
    }, []);

    const sendAnnotation = useCallback((target, change, onError) => {
        const socket = socketRef.current;
        if (!socket?.connected || !joinedRef.current || !target || role !== 'controller') {
            onError?.('unavailable');
            return;
        }
        const payload = { room: dataShowId, deck: target.deck, slide: target.slide, revision: target.revision, ...change };
        if (!onError) {
            (change.cancel ? socket : socket.volatile).emit('annotations:preview', payload);
        }
        else socket.timeout(4000).emit('annotations:commit', payload, (error, reply) => {
            if (error || !reply?.ok) onError(reply?.code || 'unavailable');
        });
    }, [dataShowId, role]);

    const sendAnnotationLayout = useCallback((target, change) => {
        const socket = socketRef.current;
        if (!socket?.connected || !joinedRef.current || !target || role !== 'controller') return false;
        socket.emit('annotations:layout', { room: dataShowId, deck: target.deck, slide: target.slide, ...change });
        return true;
    }, [dataShowId, role]);

    const closeLimitModal = useCallback(() => {
        setLimitModalInfo({ show: false, message: '', resetAt: null });
    }, []);

    const stopSfu = useCallback(() => {
        const connection = audioConnectionRef.current;
        audioConnectionRef.current = null;
        connection?.abort();
    }, []);

    const stopHostAudio = useCallback(() => {
        hostAudioRef.current = null;
        stopSfu();
        localStreamRef.current?.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
        setIsAudioActive(false);
        setAudioPending(false);
        setAudioTransport(null);
    }, [stopSfu]);

    const retryRemoteAudio = useCallback(async () => {
        const socket = socketRef.current;
        if (role === 'controller' || !socket?.connected || !audioStatusRef.current?.active ||
            audioConnectionRef.current) return;
        const operation = new AbortController();
        audioConnectionRef.current = operation;
        setAudioPending(true);
        setAudioError(null);
        try {
            const { connectPresentationAudio } = await import('../presentation/presentationSfuAudio');
            await connectPresentationAudio({
                socket, signal: operation.signal,
                onTrack: stream => setRemoteAudioStream(stream),
                onConnectionLost: () => {
                    if (audioConnectionRef.current !== operation) return;
                    stopSfu();
                    setRemoteAudioStream(null);
                    setAudioTransport(null);
                    setAudioPending(false);
                    setAudioError('AUDIO_CONNECTION_LOST');
                },
            });
            if (audioConnectionRef.current === operation) setAudioTransport('cloudflare');
        } catch (error) {
            if (audioConnectionRef.current !== operation) return;
            stopSfu();
            setRemoteAudioStream(null);
            setAudioError(error.code || 'AUDIO_SERVICE_UNAVAILABLE');
        } finally {
            if (!operation.signal.aborted || !audioConnectionRef.current) setAudioPending(false);
        }
    }, [role, stopSfu]);

    const cleanupAudio = useCallback(() => {
        audioStatusRef.current = null;
        joinedRef.current = false;
        stopHostAudio();
        setAudioError(null);
        setRemoteAudioLive(false);
        setRemoteAudioStream(null);
    }, [stopHostAudio]);

    // Countdown interval for presenter timer
    useEffect(() => {
        if (remainingSeconds === null || remainingSeconds === Infinity || remainingSeconds <= 0) return;

        const timer = setInterval(() => {
            setRemainingSeconds(prev => Math.max(0, prev - 1));
        }, 1000);

        return () => clearInterval(timer);
    }, [remainingSeconds, cleanupAudio]);

    // Keep-alive: ping the server every 10 minutes while a session is active.
    useEffect(() => {
        if (!dataShowId) return;
        const PING_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
        const keepAlive = setInterval(() => {
            fetch(`${SOCKET_URL}/api/ping`).catch(() => {}); // silent — best-effort
        }, PING_INTERVAL_MS);
        return () => clearInterval(keepAlive);
    }, [dataShowId]);

    useEffect(() => {
        if (!dataShowId) return;

        let cancelled = false;
        let loading = false;
        let socket;
        const connect = () => {
            if (cancelled || loading || socket) return;
            loading = true;
            import('socket.io-client').then(({ io }) => {
                if (cancelled) return;
                socket = io(SOCKET_URL, {
                    auth: callback => {
                        let liveSessionToken = null;
                        try { liveSessionToken = localStorage.getItem('user_Taspe7_Token'); }
                        catch { /* Storage may be blocked on a public display. */ }
                        callback({ liveSessionToken });
                    },
                    transports: ['polling', 'websocket'],
                    tryAllTransports: true,
                    reconnectionAttempts: Infinity,
                    reconnectionDelay: 1000,
                    reconnectionDelayMax: 15000,
                    timeout: 20000,
                });
                socketRef.current = socket;

                socket.on('connect', () => {
                    setSessionPaused(false);
                    setSessionEnded(false);
                    setIsConnected(true);
                    socket.emit('join-session', { dataShowId, role });
                    console.log(`[Socket] Connected as ${role} to show:${dataShowId}`);
                });

                socket.on('disconnect', () => {
                    setIsConnected(false);
                    setAnnotationState(null);
                    cleanupAudio();
                });
                socket.on('annotations:snapshot', setAnnotationState);
                socket.on('annotations:layout', ({ deck, slide, layout, inkMargin }) => {
                    setAnnotationState(current => current?.deck === deck && current.slide === slide
                        ? { ...current, ...(layout && { layout }), ...(inkMargin && { inkMargin }) } : current);
                });
                socket.on('annotations:preview', preview => annotationPreview.current?.(preview));
                socket.on('annotations:delta', delta => {
                    setAnnotationState(current => {
                        if (!current || current.deck !== delta.deck || current.slide !== delta.slide ||
                            current.revision + 1 !== delta.revision) return current;
                        const marks = delta.action === 'add' ? [...current.marks, delta.mark] :
                            delta.action === 'undo' ? current.marks.slice(0, -1) : [];
                        return { ...current, revision: delta.revision, marks };
                    });
                });
                socket.on('room-deadline', deadline => setHostDeadline?.(deadline));
                socket.on('session-ended', () => {
                    setSessionEnded(true);
                    setDisplayState(null);
                    setRemainingSeconds(null);
                    if (role === 'controller') {
                        if (localStorage.getItem('myLivePresentationId') === dataShowId) localStorage.removeItem('myLivePresentationId');
                        setHostRoom?.(current => current === dataShowId ? '' : current);
                        setHostDeadline?.(null);
                    }
                });
                socket.on('session-paused', () => setSessionPaused(true));

                socket.on('session-timer-init', ({ remainingMinutes, resetAt }) => {
                    if (remainingMinutes === Infinity) {
                        setRemainingSeconds(Infinity);
                    } else if (typeof remainingMinutes === 'number') {
                        setRemainingSeconds(Math.floor(remainingMinutes * 60));
                    }
                    if (resetAt) {
                        setLimitModalInfo(prev => ({ ...prev, resetAt }));
                    }
                });

                socket.on('session-limit-exceeded', ({ message, resetAt }) => {
                    localStorage.removeItem('myLivePresentationId');
                    cleanupAudio();
                    setIsConnected(false);
                    setLimitModalInfo({
                        show: true,
                        message: message || 'لقد انتهت مهلة الجلسة المباشرة.',
                        resetAt: resetAt || null
                    });
                });

                socket.on('live-audio:status', status => {
                    audioStatusRef.current = status;
                    if (role === 'controller') return;
                    setRemoteAudioLive(Boolean(status.active));
                    if (status.active) {
                        void retryRemoteAudio();
                    } else {
                        stopSfu();
                        setRemoteAudioStream(null);
                        setAudioPending(false);
                        setAudioError(null);
                        setAudioTransport(null);
                    }
                });

                // Display / remote roles listen for updates.
                socket.on('display-update', (state) => {
                    if (state.type === 'sync') joinedRef.current = true;
                    setDisplayState(prev => {
                        if (
                            prev && state.slides === undefined &&
                            prev.currentHymnId === state.currentHymnId &&
                            prev.currentSlide  === state.currentSlide  &&
                            prev.type          === state.type
                        ) return prev;

                        return {
                            ...prev,
                            ...state,
                            slides: state.slides !== undefined ? state.slides : (prev ? prev.slides : [])
                        };
                    });
                });
            }).catch(error => {
                if (!cancelled) console.error('Presentation connection could not load:', error);
            }).finally(() => { loading = false; });
        };
        connect();
        window.addEventListener('online', connect);

        return () => {
            cancelled = true;
            window.removeEventListener('online', connect);
            cleanupAudio();
            socket?.disconnect();
            socketRef.current = null;
            setIsConnected(false);
            setSessionPaused(false);
            setAnnotationState(null);
        };
    }, [dataShowId, role, cleanupAudio, retryRemoteAudio, stopSfu, setHostRoom, setHostDeadline]);

    const toggleAudio = useCallback(async () => {
        const socket = socketRef.current;
        if (!socket?.connected || !dataShowId || role !== 'controller') return;
        if (hostAudioRef.current) {
            stopHostAudio();
            setAudioError(null);
            return;
        }
        if (!joinedRef.current) {
            setAudioError('AUDIO_ROOM_REQUIRED');
            return;
        }

        if (!audioStatusRef.current?.available) {
            setAudioError('AUDIO_SERVICE_UNAVAILABLE');
            return;
        }

        const host = Symbol();
        hostAudioRef.current = host;
        setAudioPending(true);
        setAudioError(null);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (hostAudioRef.current !== host || socketRef.current !== socket || !socket.connected) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            localStreamRef.current = stream;
            const operation = new AbortController();
            audioConnectionRef.current = operation;
            const { connectPresentationAudio } = await import('../presentation/presentationSfuAudio');
            if (hostAudioRef.current !== host) return;
            await connectPresentationAudio({
                socket, stream, signal: operation.signal,
                onConnectionLost: () => {
                    if (hostAudioRef.current !== host) return;
                    stopHostAudio();
                    setAudioError('AUDIO_CONNECTION_LOST');
                },
            });
            if (hostAudioRef.current !== host) return;
            setAudioTransport('cloudflare');
            setIsAudioActive(true);
        } catch (error) {
            if (hostAudioRef.current !== host) return;
            const code = localStreamRef.current ? error.code || 'AUDIO_SERVICE_UNAVAILABLE' : 'AUDIO_MIC_UNAVAILABLE';
            stopHostAudio();
            setAudioError(code);
        } finally {
            if (hostAudioRef.current === host) setAudioPending(false);
        }
    }, [dataShowId, role, stopHostAudio]);

    const broadcastHymn = useCallback((hymn, slides, slideIndex) => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('hymn-change', {
            dataShowId,
            hymnId: hymn._id,
            hymnTitle: hymn.title,
            slides,
            slideIndex,
        });
    }, [dataShowId]);

    const broadcastSlide = useCallback((slideIndex) => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('slide-change', { dataShowId, slideIndex });
    }, [dataShowId]);

    const clearDisplay = useCallback(() => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('clear-display', { dataShowId });
    }, [dataShowId]);

    const formattedRemainingTime = remainingSeconds === null ? null : (
        remainingSeconds === Infinity ? 'غير محدود' : `${Math.floor(remainingSeconds / 60).toString().padStart(2, '0')}:${(remainingSeconds % 60).toString().padStart(2, '0')}`
    );

    return {
        isConnected,
        sessionPaused,
        sessionEnded,
        broadcastHymn,
        broadcastSlide,
        clearDisplay,
        displayState,
        annotationState,
        sendAnnotation,
        sendAnnotationLayout,
        subscribeAnnotationPreview,
        toggleAudio,
        isAudioActive,
        remoteAudioStream,
        remoteAudioLive,
        retryRemoteAudio,
        audioPending,
        audioError,
        audioTransport,
        remainingSeconds,
        formattedRemainingTime,
        limitModalInfo,
        closeLimitModal,
        setRemainingSeconds
    };
}
