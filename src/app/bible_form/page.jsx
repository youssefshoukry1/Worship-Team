'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Radio } from 'lucide-react';
import BibleReader from './BibleReader';
import { useBibleForm } from './useBibleForm';
import { useLanguage } from '../context/LanguageContext';
import { createDeferredFeature } from '../components/DeferredFeature';
import { openLocalDisplay } from '../presentation/local/openLocalDisplay';

const PresentationTools = createDeferredFeature(() => import('./BiblePresentationTools'), 'presentation');

export default function BibleFormPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const displayRef = useRef(null);
  const [request, setRequest] = useState(null);
  const [liveHost, setLiveHost] = useState(null);
  const [toolsReady, setToolsReady] = useState(false);
  const present = useCallback(passage => {
    if (!passage?.bookName || passage.chapter == null || !passage.verses?.length) return;
    if (window.innerWidth >= 640) void openLocalDisplay(displayRef);
    setRequest({ passage });
  }, []);
  const controller = useBibleForm({
    isOpen: true,
    onClose: () => router.back(),
    onPresent: present,
  });

  return (
    <>
      <BibleReader controller={controller} isPage settingsActions={<>
        <div ref={setLiveHost} />
        {!toolsReady && <button type="button" aria-expanded={false}
          className="flex items-center justify-center gap-2 rounded-full bg-app-panel px-5 py-2.5 text-sm font-semibold text-gray-400"
          onClick={() => setRequest({ live: true })}>
          <Radio className="h-4 w-4" aria-hidden="true" />{t('livesession')}
        </button>}
      </>} />
      {request && (
        <PresentationTools controller={controller} request={request} displayRef={displayRef} liveHost={liveHost}
          onReady={setToolsReady} onLoadClose={() => { setRequest(null); setToolsReady(false); }} />
      )}
    </>
  );
}
