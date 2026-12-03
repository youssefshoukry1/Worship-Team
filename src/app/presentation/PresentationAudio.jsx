'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function PresentationAudio({ presentation, className, style }) {
    const { language } = useLanguage();
    const { remoteAudioStream, remoteAudioLive, audioPending, audioError, audioTransport, retryRemoteAudio } = presentation;
    const audio = useRef(null);
    const [blockedStream, setBlockedStream] = useState(null);
    const blocked = remoteAudioStream && blockedStream === remoteAudioStream;

    useEffect(() => {
        const element = audio.current;
        if (!element || !remoteAudioStream) return;
        let current = true;
        element.srcObject = remoteAudioStream;
        element.play().catch(() => { if (current) setBlockedStream(remoteAudioStream); });
        return () => {
            current = false;
            element.pause();
            element.srcObject = null;
        };
    }, [remoteAudioStream]);

    if (!remoteAudioStream && !remoteAudioLive) return null;
    const text = language === 'ar'
        ? { listen: '\u0627\u0633\u062a\u0645\u0627\u0639', live: '\u0635\u0648\u062a \u0645\u0628\u0627\u0634\u0631', connecting: '\u062c\u0627\u0631\u064d \u062a\u0648\u0635\u064a\u0644 \u0627\u0644\u0635\u0648\u062a', retry: '\u0625\u0639\u0627\u062f\u0629 \u0645\u062d\u0627\u0648\u0644\u0629 \u0627\u0644\u0635\u0648\u062a', full: '\u0627\u0643\u062a\u0645\u0644 \u0639\u062f\u062f \u0627\u0644\u0645\u0633\u062a\u0645\u0639\u064a\u0646' }
        : language === 'de'
            ? { listen: 'Zuh\u00f6ren', live: 'Live-Audio', connecting: 'Audio wird verbunden', retry: 'Audio erneut verbinden', full: 'Audio ist voll' }
            : { listen: 'Listen', live: 'Live audio', connecting: 'Connecting audio', retry: 'Retry audio', full: 'Audio room is full' };
    const play = async () => {
        try {
            await audio.current?.play();
            setBlockedStream(current => current === remoteAudioStream ? null : current);
        } catch { /* The viewer can try playback again. */ }
    };

    return (
        <div className={className} style={style} data-live-audio-playback={audioTransport || undefined}>
            {remoteAudioStream && <audio ref={audio} playsInline />}
            <Mic size={13} aria-hidden="true" />
            {blocked ? <button type="button" onClick={play}>{text.listen}</button>
                : remoteAudioStream ? <span>{text.live}</span>
                : audioPending || !audioError ? <span role="status">{text.connecting}</span>
                : <button type="button" onClick={retryRemoteAudio}>{audioError === 'AUDIO_ROOM_FULL' ? text.full : text.retry}</button>}
        </div>
    );
}
