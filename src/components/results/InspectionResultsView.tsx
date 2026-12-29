import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ChevronDown, Download, FileJson, FileSpreadsheet, Info, Printer, X } from 'lucide-react';
import type { InspectionFeatureResult, InspectionResult } from '../../types/inspection';
import {
  buildInspectionCsvReport,
  formatMm,
  isWithinGuardBandUncertainty,
  summarizeFeatureStatuses,
} from '../../utils/inspectionValidation';
import {
  FeatureStatusIndicator,
  VerdictIndicator,
} from '../ui/StatusBadge';
import { useAppTranslation } from '../../i18n/LanguageContext';

interface InspectionResultsViewProps {
  result: InspectionResult;
}

export const InspectionResultsView: React.FC<InspectionResultsViewProps> = ({
  result,
}) => {
  const { t, effectiveReducedMotion } = useAppTranslation();
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(
    null,
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(event.target as Node)
      ) {
        setDownloadMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [downloadMenuOpen]);

  const CORE_STATUSES = [
    'OK',
    'DETECTED',
    'DEVIATES',
    'MISSING',
    'NOT MEASURED',
  ] as const;

  const statusCounts = useMemo(
    () => summarizeFeatureStatuses(result.features),
    [result.features],
  );

  const extraStatusKeys = useMemo(
    () =>
      Object.keys(statusCounts).filter(
        (key) =>
          !(CORE_STATUSES as readonly string[]).includes(key) &&
          statusCounts[key] > 0,
      ),
    [statusCounts],
  );

  const selectedFeature: InspectionFeatureResult | undefined = useMemo(
    () => result.features.find((f) => f.id === selectedFeatureId),
    [result.features, selectedFeatureId],
  );

  const activeImage = result.annotatedImages[activeImageIdx];
  const hasAnyUncertainty = result.features.some(
    (f) => f.measurementUncertaintyMm !== undefined && f.measurementUncertaintyMm !== null,
  );

  const triggerDownload = (content: string, mime: string, filename: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = buildInspectionCsvReport(result);
    triggerDownload(
      csv,
      'text/csv;charset=utf-8',
      `${result.inspectionId}_report.csv`,
    );
  };

  const handleExportJson = () => {
    triggerDownload(
      JSON.stringify(result, null, 2),
      'application/json;charset=utf-8',
      `${result.inspectionId}_report.json`,
    );
  };

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {result.isDemoData && (
        <div
          role="note"
          className="flex items-center gap-2.5 rounded-lg border border-[#3985D6]/40 bg-[#3985D6]/10 px-4 py-2 text-xs sm:text-sm font-medium text-[#17232D]"
        >
          <Info className="h-4 w-4 shrink-0 text-[#3985D6]" aria-hidden="true" />
          <span>{t.results.demoBanner}</span>
        </div>
      )}

      {result.warnings && result.warnings.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-[#E5A12A]/45 bg-[#E5A12A]/12 px-4 py-3 text-xs text-[#17232D]"
        >
          <div className="flex items-center gap-2 font-semibold text-[#94620B]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#E5A12A]" aria-hidden="true" />
            <span>{t.results.warningsTitle}</span>
          </div>
          <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-[#455563]">
            {result.warnings.map((warn, idx) => (
              <li key={idx}>{warn}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Top Row: Part View & Parameters Side by Side */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        {/* Left: Part View */}
        <section className="lg:col-span-7 rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#17232D]">
              {t.results.annotatedViewTitle}
            </h3>
            {selectedFeatureId && (
              <button
                type="button"
                onClick={() => setSelectedFeatureId(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#087E8B] hover:text-[#066875]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.results.clearSelection}</span>
              </button>
            )}
          </div>

          <div className="relative mt-2.5 aspect-[4/3] lg:aspect-auto lg:h-[460px] w-full overflow-hidden rounded-lg border border-[#DCE3E8] bg-[#17232D]">
            {activeImage ? (
              <>
                <img
                  src={activeImage.imageUrl}
                  alt={activeImage.label}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
                <div className="pointer-events-none absolute inset-0">
                  {result.features.map((feat) => {
                    if (!feat.position) return null;
                    const unit = feat.position.unit ?? 'percent';
                    if (unit !== 'percent') return null;
                    const isSelected = feat.id === selectedFeatureId;
                    const strokeColor =
                      feat.status === 'OK'
                        ? '#16A36A'
                        : feat.status === 'DETECTED'
                          ? '#A4B83D'
                          : feat.status === 'DEVIATES'
                            ? '#DC5454'
                            : feat.status === 'MISSING'
                              ? '#C44E91'
                              : '#8495A5';

                    return (
                      <motion.button
                        key={feat.id}
                        type="button"
                        aria-label={`${feat.name} (${feat.status})`}
                        animate={
                          isSelected && !effectiveReducedMotion
                            ? { scale: [1, 1.18, 1.08] }
                            : { scale: 1 }
                        }
                        transition={{ duration: 0.35 }}
                        onClick={() =>
                          setSelectedFeatureId((prev) =>
                            prev === feat.id ? null : feat.id,
                          )
                        }
                        style={{
                          left: `${feat.position.x}%`,
                          top: `${feat.position.y}%`,
                          borderColor: strokeColor,
                        }}
                        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors ${
                          isSelected
                            ? 'h-8 w-8 bg-[#35D0BE]/25 ring-2 ring-white'
                            : 'h-5 w-5 bg-[#17232D]/40 hover:scale-110'
                        }`}
                        title={`${feat.name} — ${feat.status}`}
                      />
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-center text-xs text-[#8495A5]">
                {t.results.noImageAvailable}
              </div>
            )}
          </div>

          {/* Image view switcher placed below image */}
          {result.annotatedImages.length > 1 && (
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {result.annotatedImages.map((img, idx) => (
                <button
                  key={img.label}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    idx === activeImageIdx
                      ? 'bg-[#087E8B] text-white'
                      : 'bg-[#E9EFF2] text-[#455563] hover:text-[#17232D]'
                  }`}
                >
                  {img.label}
                </button>
              ))}
            </div>
          )}

          <AnimatePresence>
            {selectedFeature && (
              <motion.div
                key={selectedFeature.id}
                initial={effectiveReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={effectiveReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="mt-3 rounded-lg border border-[#DCE3E8] bg-[#F2F5F7] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#17232D]">
                    {selectedFeature.name}
                  </span>
                  <FeatureStatusIndicator status={selectedFeature.status} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono tabular-nums text-[#455563]">
                  <div>
                    <span className="block text-[10px] text-[#647586]">
                      {t.results.colNominal}
                    </span>
                    {formatMm(selectedFeature.nominalMm)}
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#647586]">
                      {t.results.colMeasured}
                    </span>
                    {formatMm(selectedFeature.measuredMm)}
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#647586]">
                      {t.results.colDeviation}
                    </span>
                    {formatMm(selectedFeature.deviationMm, true)}
                  </div>
                </div>
                {isWithinGuardBandUncertainty(selectedFeature) && (
                  <p className="mt-2 inline-flex items-center gap-1 rounded border border-[#E5A12A]/45 bg-[#E5A12A]/12 px-2 py-0.5 text-[11px] font-medium text-[#94620B]">
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t.results.cantVerifyLabel}</span>
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Right: Parameters beside Part View */}
        <section className="lg:col-span-5 rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-4 sm:p-5 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#17232D]">
              {t.results.featureTableTitle}
            </h3>
            <span className="font-mono text-[11px] text-[#647586] tabular-nums">
              {result.features.length}
            </span>
          </div>

          <div className="mt-2.5 flex-1 max-h-[460px] overflow-y-auto divide-y divide-[#DCE3E8] pr-1">
            {result.features.map((feat) => {
              const isSelected = feat.id === selectedFeatureId;
              return (
                <button
                  key={feat.id}
                  type="button"
                  onClick={() =>
                    setSelectedFeatureId((prev) =>
                      prev === feat.id ? null : feat.id,
                    )
                  }
                  className={`w-full text-left py-3 px-2.5 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-[#087E8B]/8 ring-1 ring-[#087E8B]/30'
                      : 'hover:bg-[#F2F5F7]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#17232D] truncate">
                        {feat.name}
                      </p>
                      <p className="text-[11px] text-[#647586]">
                        {feat.featureType}
                        {feat.markerId ? ` · ${feat.markerId}` : ''}
                      </p>
                    </div>
                    <FeatureStatusIndicator status={feat.status} />
                  </div>

                  <div className="mt-2 grid grid-cols-4 gap-1.5 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="block text-[9px] text-[#8495A5]">
                        {t.results.colNominal}
                      </span>
                      <span className="text-[#17232D]">
                        {feat.nominalMm != null ? feat.nominalMm.toFixed(3) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9px] text-[#8495A5]">
                        {t.results.colMeasured}
                      </span>
                      <span className="text-[#17232D]">
                        {feat.measuredMm != null ? feat.measuredMm.toFixed(3) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9px] text-[#8495A5]">
                        {t.results.colDeviation}
                      </span>
                      <span className="text-[#17232D]">
                        {feat.deviationMm != null
                          ? `${feat.deviationMm > 0 ? '+' : ''}${feat.deviationMm.toFixed(3)}`
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9px] text-[#8495A5]">
                        {t.results.colTolerance}
                      </span>
                      <span className="text-[#647586]">
                        {feat.dimensionalToleranceMm != null
                          ? `±${feat.dimensionalToleranceMm.toFixed(3)}`
                          : '—'}
                      </span>
                    </div>
                  </div>

                  {(hasAnyUncertainty && feat.measurementUncertaintyMm != null) ||
                  isWithinGuardBandUncertainty(feat) ||
                  feat.notes ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-[#647586]">
                      {hasAnyUncertainty && feat.measurementUncertaintyMm != null && (
                        <span className="font-mono tabular-nums">
                          {t.results.colUncertainty}: ±{feat.measurementUncertaintyMm.toFixed(3)} mm
                        </span>
                      )}
                      {isWithinGuardBandUncertainty(feat) && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#94620B]">
                          <AlertTriangle className="h-3 w-3 shrink-0 text-[#E5A12A]" aria-hidden="true" />
                          <span>{t.results.cantVerifyLabel}</span>
                        </span>
                      )}
                      {feat.notes && <span>{feat.notes}</span>}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Row: Results Summary Below Part View & Parameters */}
      <section className="rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-xl font-bold text-[#17232D]">
              {t.results.heading}
            </h2>
            <VerdictIndicator verdict={result.verdict} />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#647586]">
            <span>
              {t.results.partLabel}:{' '}
              <strong className="font-medium text-[#17232D]">
                {result.partName}
              </strong>
            </span>
            <span>
              {t.results.stepFileLabel}:{' '}
              <span className="font-mono text-[#17232D]">
                {result.stepReference.fileName}
              </span>
            </span>
            <span className="font-mono tabular-nums">{result.inspectionId}</span>
          </div>
        </div>

        {/* Status Counts Strip */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-[#DCE3E8] pt-3 sm:grid-cols-3 lg:grid-cols-6">
          <motion.div
            initial={effectiveReducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="flex items-center justify-between gap-2 rounded-lg bg-[#F2F5F7] px-3 py-2"
          >
            <span className="text-xs font-medium text-[#455563]">
              {t.results.featuresCountLabel}
            </span>
            <span className="font-mono text-sm font-semibold text-[#17232D] tabular-nums">
              {result.features.length}
            </span>
          </motion.div>
          {CORE_STATUSES.map((st, idx) => (
            <motion.div
              key={st}
              initial={effectiveReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.03 * (idx + 1) }}
              className="flex items-center justify-between gap-2 rounded-lg bg-[#F2F5F7] px-3 py-2"
            >
              <FeatureStatusIndicator status={st} />
              <span className="font-mono text-sm font-semibold text-[#17232D] tabular-nums">
                {statusCounts[st] ?? 0}
              </span>
            </motion.div>
          ))}
          {extraStatusKeys.map((st) => (
            <motion.div
              key={st}
              initial={effectiveReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="flex items-center justify-between gap-2 rounded-lg bg-[#F2F5F7] px-3 py-2"
            >
              <FeatureStatusIndicator status={st} />
              <span className="font-mono text-sm font-semibold text-[#17232D] tabular-nums">
                {statusCounts[st]}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Prominent Download Action Below Features */}
        <div className="no-print flex justify-center border-t border-[#DCE3E8] pt-3.5">
          <div ref={downloadMenuRef} className="relative w-full max-w-sm">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={downloadMenuOpen}
              onClick={() => setDownloadMenuOpen((prev) => !prev)}
              className="inline-flex w-full items-center justify-center gap-3 rounded-xl bg-[#087E8B] px-8 py-3.5 text-base font-bold text-white shadow-[0_8px_22px_rgba(8,126,139,0.3)] hover:bg-[#066875] hover:shadow-[0_10px_26px_rgba(8,126,139,0.38)] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B] focus-visible:ring-offset-2"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span>{t.results.download}</span>
              <ChevronDown
                className={`h-5 w-5 transition-transform duration-150 ${
                  downloadMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence>
              {downloadMenuOpen && (
                <motion.div
                  role="menu"
                  aria-label={t.results.download}
                  initial={
                    effectiveReducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    effectiveReducedMotion
                      ? undefined
                      : { opacity: 0, y: 4, scale: 0.98 }
                  }
                  transition={{ duration: 0.15 }}
                  className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-2 shadow-[0_14px_32px_rgba(16,32,44,0.16)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      handleExportCsv();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-sm font-semibold text-[#17232D] hover:bg-[#087E8B]/10 hover:text-[#087E8B] transition-colors"
                  >
                    <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-[#087E8B]" aria-hidden="true" />
                    <span>{t.results.exportCsv}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      handleExportJson();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-sm font-semibold text-[#17232D] hover:bg-[#087E8B]/10 hover:text-[#087E8B] transition-colors"
                  >
                    <FileJson className="h-4.5 w-4.5 shrink-0 text-[#087E8B]" aria-hidden="true" />
                    <span>{t.results.exportJson}</span>
                  </button>
                  <div className="my-1 border-t border-[#DCE3E8]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      handlePrintReport();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-sm font-semibold text-[#17232D] hover:bg-[#087E8B]/10 hover:text-[#087E8B] transition-colors"
                  >
                    <Printer className="h-4.5 w-4.5 shrink-0 text-[#647586]" aria-hidden="true" />
                    <span>{t.results.printReport}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* Optional tolerance config */}
      {result.tolerance && (
        <section className="rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-4">
          <h4 className="font-display text-xs font-semibold text-[#17232D]">
            {t.results.toleranceConfigTitle}
          </h4>
          <dl className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums text-[#455563]">
            <div>
              <dt className="text-[10px] text-[#647586]">default</dt>
              <dd className="font-semibold text-[#17232D]">
                {result.tolerance.default_mm != null
                  ? `${result.tolerance.default_mm} mm`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] text-[#647586]">pos</dt>
              <dd className="font-semibold text-[#17232D]">
                {result.tolerance.detect_position_mm != null
                  ? `${result.tolerance.detect_position_mm} mm`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] text-[#647586]">size</dt>
              <dd className="font-semibold text-[#17232D]">
                {result.tolerance.detect_size_mm != null
                  ? `${result.tolerance.detect_size_mm} mm`
                  : '—'}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
};
