'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { useReducedMotion } from '@/utils/performance';

interface PageTransitionProps {
  children: React.ReactNode;
}

const revealPaths = new Set(['/', '/communities', '/showcase', '/leaderboard', '/about']);

export const PageTransition: React.FC<PageTransitionProps> = React.memo(function PageTransition({ children }) {
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();
  const previousPath = useRef<string | null>(null);
  const [reveal, setReveal] = useState(false);

  useEffect(() => {
    const from = previousPath.current;
    previousPath.current = pathname;
    if (!from || from === pathname || reducedMotion || !revealPaths.has(pathname)) return;

    setReveal(true);
    const timer = window.setTimeout(() => setReveal(false), 650);
    return () => window.clearTimeout(timer);
  }, [pathname, reducedMotion]);

  return (
    <div className="relative">
      {children}
      <AnimatePresence>
        {reveal && (
          <motion.div
            key="page-reveal"
            aria-hidden
            className="pointer-events-none fixed inset-x-0 bottom-0 top-14 z-40 bg-[#050816]"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.21, 0.47, 0.32, 0.98] }}
          >
            <motion.div
              className="h-0.5 origin-left bg-emerald-400"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.45, ease: [0.21, 0.47, 0.32, 0.98] }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
