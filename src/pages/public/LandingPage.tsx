import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { PublicHeader } from '../../components/navigation/PublicHeader';
import { ProductQualityLogo } from '../../components/branding/ProductQualityLogo';
import { FlangeViewport3D } from '../../components/3d/FlangeViewport3D';
import { useAppTranslation } from '../../i18n/LanguageContext';

/** Subtle architectural CAD corner ticks inside 3D viewports */
const CadReticleOverlay: React.FC = () => (
  <div className="pointer-events-none absolute inset-3" aria-hidden="true">
    <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l border-t border-[#35D0BE]/55" />
    <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r border-t border-[#35D0BE]/55" />
    <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l border-[#35D0BE]/55" />
    <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b border-r border-[#35D0BE]/55" />
  </div>
);

export const LandingPage: React.FC = () => {
  const { t, effectiveReducedMotion, language, setLanguage } = useAppTranslation();

  const heroEnter = (delay: number) =>
    effectiveReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F8FA] text-[#455563]">
      <PublicHeader />

      <main className="relative flex flex-1 flex-col justify-center overflow-hidden bg-gradient-to-br from-[#FFFFFF] via-[#F6FAFB] to-[#EAF3F5]">
        {/* Subtle engineered dot grid & ambient teal glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-45 [background-image:radial-gradient(#B8C9D2_1px,transparent_1px)] [background-size:24px_24px]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#35D0BE]/14 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-12 h-72 w-72 rounded-full bg-[#087E8B]/10 blur-3xl"
          aria-hidden="true"
        />

        {/* HERO SECTION */}
        <section id="home" className="relative z-10">
          <div className="mx-auto max-w-7xl px-4 pt-5 pb-7 sm:px-6 lg:px-8 lg:pt-6 lg:pb-8">
            {/* Eye-catching Full-Width Brand Banner */}
            <motion.div
              {...heroEnter(0)}
              className="relative mb-6 lg:mb-7 overflow-hidden rounded-2xl border border-[#087E8B]/25 bg-gradient-to-r from-[#FFFFFF] via-[#F1FAFA] to-[#D9F1F0] shadow-[0_14px_34px_rgba(8,126,139,0.14)] ring-1 ring-white/80"
            >
              {/* Left bold precision accent bar */}
              <div
                className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-b from-[#0E2431] via-[#087E8B] to-[#35D0BE]"
                aria-hidden="true"
              />
              {/* Subtle engineered grid accent on the right side */}
              <div
                className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-35 [background-image:linear-gradient(to_right,rgba(8,126,139,0.16)_1px,transparent_1px),linear-gradient(to_bottom,rgba(8,126,139,0.16)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_left,black,transparent)]"
                aria-hidden="true"
              />
              {/* Subtle decorative glow orb */}
              <div
                className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[#35D0BE]/28 blur-2xl"
                aria-hidden="true"
              />
              {/* Subtle precision corner ticks */}
              <span
                className="pointer-events-none absolute right-3 top-3 h-3 w-3 border-r-2 border-t-2 border-[#087E8B]/40"
                aria-hidden="true"
              />
              <span
                className="pointer-events-none absolute right-3 bottom-3 h-3 w-3 border-r-2 border-b-2 border-[#087E8B]/40"
                aria-hidden="true"
              />

              <div className="relative flex flex-wrap items-center justify-between gap-4 px-4 py-3 pl-6 sm:px-8 sm:py-4 sm:pl-9">
                <div className="flex min-w-0 items-center gap-3 sm:gap-5">
                  <div className="flex h-12 w-12 sm:h-18 sm:w-18 shrink-0 items-center justify-center rounded-xl bg-[#FFFFFF] p-1 shadow-[0_6px_18px_rgba(14,36,49,0.14)] ring-2 ring-[#087E8B]/20">
                    <ProductQualityLogo className="h-full w-full" />
                  </div>
                  <div className="flex min-w-0 flex-col leading-tight">
                    <span className="font-display text-base sm:text-3xl lg:text-[2rem] font-extrabold tracking-[0.03em] sm:tracking-[0.04em] text-[#0D212D] sm:whitespace-nowrap">
                      {t.brandName}
                    </span>
                    <div className="mt-1 sm:mt-1.5 flex items-center gap-2">
                      <span
                        className="h-1 w-20 sm:w-36 rounded-full bg-gradient-to-r from-[#087E8B] via-[#26B5A7] to-transparent"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                {/* Minimal sleek right-side visual anchor (no clutter or long text) */}
                <div className="hidden md:flex items-center gap-3 pr-2">
                  <span className="h-8 w-[1.5px] bg-[#087E8B]/25" aria-hidden="true" />
                  <span className="font-mono text-xs font-bold tracking-[0.22em] text-[#066875] uppercase">
                    CAD · VISION · QA
                  </span>
                </div>
              </div>
            </motion.div>

            <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="flex flex-col justify-start pt-2 lg:pt-8 lg:col-span-5">
                <motion.h1
                  {...heroEnter(0.06)}
                  className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-[#0E222E] text-balance leading-[1.06]"
                >
                  {t.publicSite.heroHeading}
                </motion.h1>

                <motion.p
                  {...heroEnter(0.1)}
                  className="mt-3 text-lg sm:text-2xl font-bold tracking-tight text-[#087E8B]"
                >
                  {t.publicSite.heroSupport}
                </motion.p>

                {/* Crisp horizontal divider line separating text from Start button */}
                <motion.div
                  {...heroEnter(0.13)}
                  className="my-7 h-[2px] w-full max-w-xs rounded-full bg-gradient-to-r from-[#087E8B] via-[#26B5A7]/70 to-[#DCE3E8]/30"
                  aria-hidden="true"
                />

                <motion.div
                  {...heroEnter(0.16)}
                  className="flex items-center"
                >
                  <Link
                    to="/app/inspect"
                    className="group inline-flex min-w-[230px] sm:min-w-[270px] items-center justify-center gap-3.5 rounded-2xl bg-gradient-to-r from-[#0E2A38] to-[#087E8B] px-12 py-5 text-xl sm:text-2xl font-extrabold text-white shadow-[0_14px_32px_rgba(8,126,139,0.34)] transition-all hover:-translate-y-0.5 hover:from-[#087E8B] hover:to-[#066875] hover:shadow-[0_18px_38px_rgba(8,126,139,0.42)] active:translate-y-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B] focus-visible:ring-offset-2"
                  >
                    <span>{t.publicSite.startInspection}</span>
                    <ArrowRight
                      className="h-6 w-6 transition-transform duration-200 group-hover:translate-x-1.5"
                      aria-hidden="true"
                    />
                  </Link>
                </motion.div>
              </div>

            <motion.div
              {...heroEnter(0.1)}
              className="lg:col-span-7 flex flex-col"
            >
              <div className="relative flex-1 min-h-[380px] sm:min-h-[450px] lg:min-h-[490px] rounded-2xl border border-[#C6D5DE] bg-[#14202A] bg-cad-grid overflow-hidden shadow-[0_22px_50px_rgba(16,32,44,0.2)] ring-1 ring-white/60">
                <div
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(53,208,190,0.2),transparent_65%)]"
                  aria-hidden="true"
                />
                <div
                  className="cad-sweep-line pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-transparent via-[#35D0BE]/80 to-transparent"
                  aria-hidden="true"
                />
                <FlangeViewport3D
                  mode="hero"
                  reducedMotion={effectiveReducedMotion}
                  ariaLabel={t.publicSite.heroViewportCaption}
                />
                <CadReticleOverlay />

                {/* CAD Corner Labels */}
                <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-md border border-[#35D0BE]/25 bg-[#0F1821]/85 px-2.5 py-1.5 text-[10px] font-mono backdrop-blur-xs">
                  <p className="font-semibold tracking-wider text-[#35D0BE]">
                    FLANGE · 19 HOLES
                  </p>
                </div>

                <div className="pointer-events-none absolute right-4 top-4 z-10 hidden sm:block rounded-md border border-[#35D0BE]/25 bg-[#0F1821]/85 px-2.5 py-1.5 text-right text-[10px] font-mono backdrop-blur-xs">
                  <p className="font-semibold tracking-wider text-[#35D0BE]">
                    CENTRAL BORE
                  </p>
                </div>

                <div className="pointer-events-none absolute bottom-4 right-4 z-10 text-right">
                  <span className="inline-block rounded border border-white/15 bg-[#0F1821]/85 px-2.5 py-1 text-[10px] font-mono text-[#DCE3E8] backdrop-blur-xs">
                    Drag to orbit
                  </span>
                </div>
              </div>
              <p className="mt-2.5 text-right text-[11px] font-medium text-[#647586]">
                {t.publicSite.modelFootnote}
              </p>
            </motion.div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE3E8] bg-[#FFFFFF] py-5">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2.5">
            <ProductQualityLogo className="h-9 w-9" />
            <p className="font-display text-sm font-extrabold tracking-tight text-[#17232D]">
              {t.publicSite.footerNote}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#647586]">
            <span>{t.settings.languageLabel}:</span>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-0.5 rounded transition-colors ${
                language === 'en'
                  ? 'bg-[#F2F5F7] text-[#087E8B] font-semibold border border-[#DCE3E8]'
                  : 'hover:text-[#17232D]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('kn')}
              className={`px-2 py-0.5 rounded transition-colors ${
                language === 'kn'
                  ? 'bg-[#F2F5F7] text-[#087E8B] font-semibold border border-[#DCE3E8]'
                  : 'hover:text-[#17232D]'
              }`}
            >
              ಕನ್ನಡ
            </button>
            <button
              type="button"
              onClick={() => setLanguage('hi')}
              className={`px-2 py-0.5 rounded transition-colors ${
                language === 'hi'
                  ? 'bg-[#F2F5F7] text-[#087E8B] font-semibold border border-[#DCE3E8]'
                  : 'hover:text-[#17232D]'
              }`}
            >
              हिन्दी
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
