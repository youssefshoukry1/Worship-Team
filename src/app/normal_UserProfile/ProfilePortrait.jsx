'use client';

import { X } from 'lucide-react';
import Portal from '../Portal/Portal';

// Avatar URLs may come from device storage or a local upload preview.
export function ProfileAvatar({ src, name, onError, onClick }) {
    return <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-full overflow-hidden border-2 border-sky-500/20 bg-black/40 flex items-center justify-center shadow-xl shadow-black/50 cursor-pointer" onClick={onClick}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt="Profile" onError={onError} className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
            : <span className="text-2xl sm:text-4xl font-bold text-sky-400/50">{name?.charAt(0) || 'U'}</span>}
    </div>;
}

export function ProfilePhotoViewer({ src, onError, onClose, children }) {
    return <Portal>
        <div onClick={onClose} className="fixed inset-0 z-[10001] flex flex-col bg-black">
            <div className="shrink-0 flex justify-between items-center p-4 bg-gradient-to-b from-black/80 to-transparent"
                style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
                <button type="button" aria-label="Close profile photo" onClick={onClose} className="p-2 text-white hover:bg-white/10 rounded-full transition-colors">
                    <X className="w-6 h-6" />
                </button>
                {children}
            </div>
            <div className="relative flex-1 min-h-0 m-4 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="Profile" className="absolute inset-0 w-full h-full object-contain" onError={onError} onClick={event => event.stopPropagation()} />
            </div>
        </div>
    </Portal>;
}
