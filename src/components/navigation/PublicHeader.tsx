import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAppTranslation } from '../../i18n/LanguageContext';

export const PublicHeader: React.FC = () => {
  const { effectiveReducedMotion } = useAppTranslation();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const [bounds, setBounds] = useState({ trackW: 0, textW: 0 });

  useEffect(() => {
    const updateBounds = () => {
      const trackW = trackRef.current?.clientWidth ?? 0;
      const textW = textRef.current?.scrollWidth ?? 0;
      if (trackW === 0 || textW === 0) return;
      setBounds({ trackW, textW });
    };

    updateBounds();
    const ro = new ResizeObserver(updateBounds);
    if (trackRef.current) ro.observe(trackRef.current);
    if (textRef.current) ro.observe(textRef.current);
    return () => ro.disconnect();
  }, []);

  const shouldAnimate =
    !effectiveReducedMotion && bounds.trackW > 0 && bounds.textW > 0;
  const totalDistance = bounds.trackW + bounds.textW;
  const durationSec = Math.min(20, Math.max(9, totalDistance / 130));

  return (
    <header className="sticky top-0 z-30 border-b border-[#DCE3E8] bg-[#FFFFFF]">
      <div className="mx-auto flex w-full max-w-[1440px] items-center gap-4 px-4 py-2.5 sm:gap-6 sm:px-6 lg:px-8">
        {/* Static college crest pinned in top-left corner */}
        <Link
          to="/"
          aria-label="SVCE Sri Venkateshwara College of Engineering"
          className="shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B]"
        >
          <img
            src="/assets/aistudio/image_a8b2485f.png"
            alt="SVCE Bengaluru crest"
            className="h-14 w-14 sm:h-20 sm:w-20 object-contain mix-blend-multiply select-none"
          />
        </Link>

        <span
          className="h-12 sm:h-16 w-[2px] shrink-0 bg-[#111820]/15"
          aria-hidden="true"
        />

        {/* Continuous left-to-right moving college name ticker */}
        <div
          ref={trackRef}
          className="relative flex flex-1 items-center overflow-hidden py-1"
        >
          <motion.div
            key={`${bounds.trackW}-${bounds.textW}-${shouldAnimate}`}
            ref={textRef}
            data-testid="svce-marquee-track"
            initial={shouldAnimate ? { x: -bounds.textW } : { x: 0 }}
            animate={
              shouldAnimate ? { x: bounds.trackW } : { x: 0 }
            }
            transition={
              shouldAnimate
                ? {
                    duration: durationSec,
                    repeat: Infinity,
                    repeatType: 'loop',
                    ease: 'linear',
                  }
                : { duration: 0 }
            }
            className="inline-flex shrink-0 flex-col whitespace-nowrap"
          >
            <div className="flex items-center gap-3 sm:gap-4">
              <span className="font-display text-2xl sm:text-4xl font-extrabold tracking-[0.06em] text-[#111820] leading-none">
                SVCE
              </span>
              <span
                className="h-6 sm:h-9 w-[2px] bg-[#111820]/85"
                aria-hidden="true"
              />
              <span className="font-display text-base sm:text-2xl lg:text-3xl font-extrabold tracking-[0.05em] text-[#111820] leading-none">
                SRI VENKATESHWARA COLLEGE OF ENGINEERING
              </span>
            </div>
            <span className="mt-1 font-display text-[10px] sm:text-xs font-semibold tracking-[0.26em] text-[#455563] uppercase">
              ESTD. 2001 · AUTONOMOUS INSTITUTE · BENGALURU
            </span>
          </motion.div>
        </div>
      </div>
    </header>
  );
};
