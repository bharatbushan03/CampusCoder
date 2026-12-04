'use client';

import { useEffect, useRef } from 'react';
import { useServerInsertedHTML } from 'next/navigation';
import { blockInjectedAttrs } from '@/lib/blockInjectedAttrs';

export function ExtensionAttrGuard() {
  const inserted = useRef(false);

  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: blockInjectedAttrs }} />;
  });

  useEffect(() => {
    const release = (window as Window & { __ccReleaseInjectedAttrs?: () => void }).__ccReleaseInjectedAttrs;
    release?.();
  }, []);

  return null;
}
