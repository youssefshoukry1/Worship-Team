'use client';

import { useEffect, useRef, useState } from 'react';
import ReactCrop, { centerCrop, makeAspectCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, RotateCcw } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import Portal from '../Portal/Portal';
import { cropProfilePhoto, resizeSquareCrop } from '../utils/profilePhoto';
import { showToast } from '../components/ToastContainer';
import cropStyles from './profileCropper.module.css';

export default function ProfilePhotoCropper({ photoToCrop, onClose, onUploaded, uploadProfilePhoto, uploading }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(true);
    const dismiss = () => setOpen(false);
    const [crop, setCrop] = useState();
    const [processing, setProcessing] = useState(false);
    const isUploadingPhoto = processing || uploading;
    const imgRef = useRef(null);
    const edgeDragCleanup = useRef(null);
    useEffect(() => () => edgeDragCleanup.current?.(), []);

    // The viewer covers the nav without triggering its slide animation.
    // Keep the existing nav lock for the cropper.
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('lockBottomNav', { detail: { hidden: true } }));
        return () => {
            window.dispatchEvent(new CustomEvent('lockBottomNav', { detail: { hidden: false } }));
        };
    }, []);

    const onImageLoad = (e) => {
        const { width, height } = e.currentTarget;
        const initialCrop = centerCrop(
            makeAspectCrop({ unit: '%', width: 100 }, 1, width, height),
            width, height
        );
        setCrop(initialCrop);
    };

    const onCropEdgePointerDown = (event) => {
        const edge = event.target.closest('.ReactCrop__drag-handle')?.dataset.ord;
        if (!['n', 's', 'e', 'w'].includes(edge) || !crop || !imgRef.current || event.isPrimary === false) return;
        event.preventDefault();
        event.stopPropagation();
        edgeDragCleanup.current?.();
        const initialCrop = crop;
        const bounds = imgRef.current.getBoundingClientRect();
        const start = edge === 'n' || edge === 's' ? event.clientY : event.clientX;
        const pointerId = event.pointerId;
        const move = (moveEvent) => {
            if (moveEvent.pointerId !== pointerId) return;
            if (moveEvent.cancelable) moveEvent.preventDefault();
            const position = edge === 'n' || edge === 's' ? moveEvent.clientY : moveEvent.clientX;
            const nextCrop = resizeSquareCrop(initialCrop, edge, position - start, bounds.width, bounds.height);
            setCrop(nextCrop);
        };
        const finish = (upEvent) => {
            if (upEvent.pointerId === pointerId) edgeDragCleanup.current?.();
        };
        edgeDragCleanup.current = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', finish);
            window.removeEventListener('pointercancel', finish);
            edgeDragCleanup.current = null;
        };
        window.addEventListener('pointermove', move, { passive: false });
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
    };

    const onCropEdgeKeyDown = (event) => {
        const edge = event.target.closest('.ReactCrop__drag-handle')?.dataset.ord;
        const horizontal = edge === 'e' || edge === 'w';
        const delta = (horizontal ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 })[event.key];
        if (!['n', 's', 'e', 'w'].includes(edge) || !delta || !crop || !imgRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        const { width, height } = imgRef.current.getBoundingClientRect();
        const nextCrop = resizeSquareCrop(crop, edge, delta * (event.shiftKey ? 10 : 1), width, height);
        setCrop(nextCrop);
    };

    const confirmCropAndUpload = async () => {
        if (!photoToCrop || !crop || !imgRef.current || isUploadingPhoto) return;
        setProcessing(true);
        try {
            const blob = await cropProfilePhoto(imgRef.current, crop);
            // Publish the local preview before starting the network work. The
            // provider keeps both alive if the user navigates to another page.
            void uploadProfilePhoto(blob);
            onUploaded();
            dismiss();
        } catch (error) {
            showToast({ message: error.message || 'Unable to process photo', type: 'error' });
        } finally {
            setProcessing(false);
        }
    };

    return <Portal>
        <AnimatePresence onExitComplete={onClose}>
            {open && <motion.div
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 50 }}
                role="dialog" aria-label="Crop profile photo" className="fixed inset-0 z-[10002] flex flex-col bg-black"
            >
                <div className={cropStyles.stage}
                    onPointerDownCapture={onCropEdgePointerDown}
                    onKeyDownCapture={onCropEdgeKeyDown}>
                    <ReactCrop 
                        crop={crop} 
                        onChange={(_, percentCrop) => setCrop(percentCrop)}
                        aspect={1}
                        ruleOfThirds
                        className={cropStyles.cropper}
                        keepSelection
                        minWidth={48}
                        minHeight={48}
                    >
                        {/* The image is a device-local object URL. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            ref={imgRef} 
                            src={photoToCrop} 
                            onLoad={onImageLoad}
                            onError={() => {
                                dismiss();
                                showToast({ message: 'Unable to open this photo. Please choose another image.', type: 'error' });
                            }}
                            alt="Crop me"
                            className={cropStyles.image}
                        />
                    </ReactCrop>
                </div>
                <div className={`${cropStyles.actions} px-6 py-5 bg-[#020817] flex justify-between items-center z-10 border-t border-sky-500/10`}>
                    <button
                        onClick={() => dismiss()}
                        className="text-sky-500 hover:text-sky-400 font-semibold text-lg transition-colors"
                    >
                        {t('cancel')}
                    </button>
                    <button
                        onClick={() => { if (imgRef.current) onImageLoad({ currentTarget: imgRef.current }); }}
                        className="p-3 rounded-full text-white hover:bg-white/10 transition-colors"
                        title={t('resetCrop')}
                    >
                        <RotateCcw className="w-6 h-6" />
                    </button>
                    <button
                        onClick={confirmCropAndUpload}
                        disabled={isUploadingPhoto || !crop}
                        className="text-sky-500 hover:text-sky-400 font-bold text-lg transition-colors flex items-center gap-2"
                    >
                        {isUploadingPhoto ? <Loader2 className="w-5 h-5 animate-spin" /> : t('done')}
                    </button>
                </div>
            </motion.div>}
        </AnimatePresence>
    </Portal>;
}
