import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  FileBox,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppTranslation } from '../../i18n/LanguageContext';
import { inspectionProvider } from '../../data/providers/inspectionProvider';
import type {
  InspectionJob,
  InspectionResult,
  PartImageFile,
  StepReferenceFile,
  StepUploadStatus,
} from '../../types/inspection';
import {
  formatBytes,
  validateStepFile,
} from '../../utils/inspectionValidation';
import { InspectionResultsView } from '../../components/results/InspectionResultsView';
import { PartCapturePanel } from '../../components/inspection/PartCapturePanel';

type WorkflowView = 'choose' | 'capture' | 'upload' | 'step' | 'results';

export const NewInspectionPage: React.FC = () => {
  const { t, effectiveReducedMotion } = useAppTranslation();
  const [view, setView] = useState<WorkflowView>('choose');

  // STEP Model Upload State (initializes from existing module STEP entry if present)
  const [selectedStepFile, setSelectedStepFile] = useState<File | null>(null);
  const [stepReference, setStepReference] = useState<StepReferenceFile | null>(
    () => inspectionProvider.getStoredStepReference(),
  );
  const [stepStatus, setStepStatus] = useState<StepUploadStatus>(() =>
    inspectionProvider.getStoredStepReference() ? 'success' : 'idle',
  );
  const [stepError, setStepError] = useState<string | null>(null);
  const [isDraggingStep, setIsDraggingStep] = useState(false);
  const stepInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  // Captured or uploaded physical part image
  const [partImage, setPartImage] = useState<PartImageFile | null>(null);

  // Inspection Summary / Results State
  const [job, setJob] = useState<InspectionJob | null>(null);
  const [demoResult, setDemoResult] = useState<InspectionResult | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
      }
      uploadAbortRef.current?.abort();
    };
  }, []);

  const scrollTop = () => {
    window.scrollTo({
      top: 0,
      behavior: effectiveReducedMotion ? 'auto' : 'smooth',
    });
  };

  const navigateTo = (next: WorkflowView) => {
    setView(next);
    scrollTop();
  };

  // STEP Handlers
  const handleStepFileSelection = (file: File | undefined) => {
    if (!file) return;
    setStepError(null);
    setStepStatus('validating');
    const check = validateStepFile(file);
    if (!check.valid) {
      setSelectedStepFile(null);
      setStepReference(null);
      inspectionProvider.clearStoredStepReference();
      setStepStatus('error');
      if (check.reasonCode === 'DXF_NOT_SUPPORTED') {
        setStepError(t.inspection.stage1ErrorDxf);
      } else if (check.reasonCode === 'EMPTY_FILE') {
        setStepError(t.inspection.stage1ErrorEmpty);
      } else if (check.reasonCode === 'FILE_TOO_LARGE') {
        setStepError(t.inspection.stage1ErrorTooLarge);
      } else {
        setStepError(t.inspection.stage1ErrorFormat);
      }
      return;
    }

    setSelectedStepFile(file);
    setStepReference(null);
    setStepStatus('selected');
  };

  const runStepUpload = async (fileToUpload: File) => {
    setStepError(null);
    setStepStatus('uploading');

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    try {
      const res = await inspectionProvider.uploadStepModel(
        fileToUpload,
        controller.signal,
      );
      if (!res.ok || !res.data) {
        if (res.errorCode === 'UPLOAD_CANCELLED') {
          setStepStatus('cancelled');
          return;
        }
        setStepStatus('error');
        setStepError(t.inspection.stage1ErrorGeneric);
        return;
      }

      setStepReference(res.data);
      setStepStatus('success');

      autoAdvanceTimerRef.current = window.setTimeout(() => {
        navigateTo('capture');
      }, 450);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStepStatus('cancelled');
      } else {
        setStepStatus('error');
        setStepError(t.inspection.stage1ErrorGeneric);
      }
    }
  };

  const handleUploadStep = async () => {
    if (!selectedStepFile) return;
    await runStepUpload(selectedStepFile);
  };

  const handleLoadSampleStep = async (autoUpload = true) => {
    const sampleContent =
      'ISO-10303-21;\nHEADER;\nFILE_NAME("circular_housing_demo.step");\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n';
    const sampleFile = new File([sampleContent], 'circular_housing_demo.step', {
      type: 'application/step',
    });
    handleStepFileSelection(sampleFile);
    if (autoUpload) {
      await runStepUpload(sampleFile);
    }
  };

  const handleCancelStepUpload = () => {
    uploadAbortRef.current?.abort();
    setStepStatus('cancelled');
  };

  const handleRemoveStepFile = () => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    setSelectedStepFile(null);
    setStepReference(null);
    inspectionProvider.clearStoredStepReference();
    setStepError(null);
    setStepStatus('idle');
    if (stepInputRef.current) {
      stepInputRef.current.value = '';
    }
  };

  const resolveEffectiveStepReference = (): StepReferenceFile =>
    stepReference ?? {
      id: 'step-module-background',
      fileName: 'module_background_reference.step',
      fileSizeBytes: 0,
      extension: '.step',
      uploadedAt: new Date().toISOString(),
      uploadMode: 'mock',
      partLabel: 'Module Reference',
    };

  // Inspection & Results Handlers
  const handleContinueToInspection = async () => {
    if (!partImage) return;
    navigateTo('results');
    setDemoResult(null);
    setResultsLoading(true);
    const res = await inspectionProvider.submitInspectionJob(
      resolveEffectiveStepReference(),
      partImage,
    );
    setResultsLoading(false);
    if (res.ok && res.data) {
      setJob(res.data);
    }
  };

  const handleLoadDemoResult = async () => {
    setResultsLoading(true);
    const res = await inspectionProvider.getDemoInspectionResult(
      resolveEffectiveStepReference(),
      partImage ?? undefined,
    );
    setResultsLoading(false);
    if (res.ok && res.data) {
      setDemoResult(res.data);
    }
  };

  const handleResetAll = () => {
    handleRemoveStepFile();
    if (partImage?.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(partImage.previewUrl);
    }
    setPartImage(null);
    setJob(null);
    setDemoResult(null);
    navigateTo('choose');
  };

  const transitionProps = effectiveReducedMotion
    ? {
        initial: false as const,
        animate: { opacity: 1, x: 0 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, x: 16 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -16 },
        transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="flex flex-col gap-5">
      <AnimatePresence mode="wait">
        {/* PAGE 1: DEDICATED OPTION BOXES — CAPTURE / UPLOAD (+ CONDITIONAL STEP) */}
        {view === 'choose' && (
          <motion.section
            key="view-choose"
            {...transitionProps}
            className="mx-auto w-full max-w-5xl rounded-2xl border border-[#DCE3E8] bg-[#FFFFFF] p-8 sm:p-12"
          >
            <div className="relative text-center">
              {partImage && (
                <button
                  type="button"
                  onClick={handleContinueToInspection}
                  className="absolute right-0 top-0 inline-flex items-center gap-2 rounded-lg bg-[#087E8B] px-6 py-3 text-base font-bold text-white shadow-sm hover:bg-[#066875] transition-colors whitespace-nowrap"
                >
                  <span>{t.inspection.continueBtn}</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#17232D]">
                {t.inspection.pageHeading}
              </h1>
              <p className="mt-2 text-base text-[#647586]">
                {t.inspection.pageSupport}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => navigateTo('capture')}
                className="group flex min-h-[240px] lg:min-h-[290px] flex-col items-center justify-center gap-4 rounded-2xl border-2 border-[#DCE3E8] bg-[#F2F5F7] px-8 py-12 text-center transition-all hover:border-[#087E8B] hover:bg-[#087E8B]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B]"
              >
                <div className="flex h-18 w-18 items-center justify-center rounded-2xl bg-[#087E8B] text-white shadow-sm transition-transform group-hover:scale-105">
                  <Camera className="h-9 w-9" aria-hidden="true" />
                </div>
                <span className="font-display text-2xl font-bold text-[#17232D]">
                  {t.inspection.methodCapture}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('upload')}
                className="group flex min-h-[240px] lg:min-h-[290px] flex-col items-center justify-center gap-4 rounded-2xl border-2 border-[#DCE3E8] bg-[#F2F5F7] px-8 py-12 text-center transition-all hover:border-[#087E8B] hover:bg-[#087E8B]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B]"
              >
                <div className="flex h-18 w-18 items-center justify-center rounded-2xl border border-[#DCE3E8] bg-[#FFFFFF] text-[#087E8B] shadow-xs transition-transform group-hover:scale-105">
                  <ImagePlus className="h-9 w-9" aria-hidden="true" />
                </div>
                <span className="font-display text-2xl font-bold text-[#17232D]">
                  {t.inspection.methodUpload}
                </span>
              </button>
            </div>

            {/* Conditional STEP status / option */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 border-t border-[#DCE3E8] pt-5">
              {stepReference ? (
                <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#16A36A]/35 bg-[#16A36A]/8 px-3.5 py-2 text-xs">
                  <CheckCircle2
                    className="h-4 w-4 text-[#16A36A]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#16A36A]">
                    {t.inspection.stepReadyBadge}:
                  </span>
                  <span className="font-mono text-[#17232D]">
                    {stepReference.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateTo('step')}
                    className="ml-1 font-semibold text-[#087E8B] hover:underline"
                  >
                    {t.inspection.backToStepBtn}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('step')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#DCE3E8] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#17232D] hover:border-[#087E8B] hover:text-[#087E8B] transition-colors"
                >
                  <FileBox className="h-4 w-4 text-[#087E8B]" aria-hidden="true" />
                  <span>{t.inspection.stage1Heading}</span>
                </button>
              )}
            </div>
          </motion.section>
        )}

        {/* PAGE 2A: DEDICATED CAPTURE SCREEN */}
        {view === 'capture' && (
          <motion.div
            key="view-capture"
            {...transitionProps}
            className="mx-auto w-full max-w-[1280px]"
          >
            <PartCapturePanel
              variant="stage2"
              initialMethod="camera"
              headingId="capture-heading"
              stepReference={stepReference}
              partImage={partImage}
              onPartImageChange={setPartImage}
              onBack={() => navigateTo('choose')}
              onBackToStep={() => navigateTo('step')}
              onContinueToInspection={handleContinueToInspection}
            />
          </motion.div>
        )}

        {/* PAGE 2B: DEDICATED UPLOAD SCREEN */}
        {view === 'upload' && (
          <motion.div
            key="view-upload"
            {...transitionProps}
            className="mx-auto w-full max-w-[1280px]"
          >
            <PartCapturePanel
              variant="quick"
              initialMethod="upload"
              headingId="upload-heading"
              stepReference={stepReference}
              partImage={partImage}
              onPartImageChange={setPartImage}
              onBack={() => navigateTo('choose')}
              onBackToStep={() => navigateTo('step')}
              onContinueToInspection={handleContinueToInspection}
            />
          </motion.div>
        )}

        {/* PAGE 2C: DEDICATED STEP MODEL UPLOAD SCREEN (ONLY NEEDED IF NO STEP PRESENT) */}
        {view === 'step' && (
          <motion.section
            key="view-step"
            {...transitionProps}
            aria-labelledby="step-screen-heading"
            className="mx-auto w-full max-w-5xl rounded-2xl border border-[#DCE3E8] bg-[#FFFFFF] p-7 sm:p-10"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Back"
                  onClick={() => navigateTo('choose')}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE3E8] bg-[#F2F5F7] text-[#17232D] transition-colors hover:border-[#087E8B] hover:bg-[#087E8B]/8 hover:text-[#087E8B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B]"
                >
                  <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
                <h2
                  id="step-screen-heading"
                  className="font-display text-xl font-bold text-[#17232D]"
                >
                  {t.inspection.stage1Heading}
                </h2>
              </div>
              <span className="text-xs text-[#647586]">
                {t.inspection.stage1FormatNote}
              </span>
            </div>

            {stepReference && !selectedStepFile ? (
              <div className="mt-5 flex flex-col gap-4 rounded-xl border border-[#16A36A]/35 bg-[#16A36A]/8 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <CheckCircle2
                    className="h-5 w-5 shrink-0 text-[#16A36A]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#17232D]">
                      {t.inspection.stepReadyBadge}
                    </p>
                    <p className="font-mono text-xs text-[#455563]">
                      {stepReference.fileName}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateTo('capture')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875]"
                  >
                    <span>{t.inspection.methodCapture}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveStepFile}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#DC5454] hover:border-[#DC5454]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.inspection.stage1RemoveBtn}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingStep(true);
                }}
                onDragLeave={() => setIsDraggingStep(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingStep(false);
                  handleStepFileSelection(e.dataTransfer.files?.[0]);
                }}
                className={`mt-6 flex min-h-[280px] lg:min-h-[340px] flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
                  isDraggingStep
                    ? 'border-[#087E8B] bg-[#087E8B]/5'
                    : 'border-[#DCE3E8] bg-[#F2F5F7]'
                }`}
              >
                <div className="rounded-lg bg-[#FFFFFF] p-3 border border-[#DCE3E8] text-[#087E8B]">
                  <FileBox className="h-7 w-7" aria-hidden="true" />
                </div>
                <p className="mt-4 text-sm font-medium text-[#455563]">
                  {t.inspection.stage1DropPrompt}
                </p>
                <input
                  ref={stepInputRef}
                  id="step-file-input"
                  type="file"
                  accept=".step,.stp"
                  className="hidden"
                  onChange={(e) => handleStepFileSelection(e.target.files?.[0])}
                />
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => stepInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#066875] transition-colors"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>{t.inspection.stage1ChooseFile}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleStep(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#455563] hover:border-[#087E8B] hover:text-[#087E8B] transition-colors"
                  >
                    <FileBox className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.inspection.stage1SampleBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {stepError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#DC5454]/40 bg-[#DC5454]/8 px-4 py-3 text-xs sm:text-sm text-[#DC5454]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{stepError}</span>
              </div>
            )}

            {selectedStepFile && (
              <div className="mt-5 rounded-lg border border-[#DCE3E8] bg-[#E9EFF2] p-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-[#17232D]">
                      {selectedStepFile.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#647586] tabular-nums">
                      {formatBytes(selectedStepFile.size)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {stepStatus === 'uploading' ? (
                      <button
                        type="button"
                        onClick={handleCancelStepUpload}
                        className="rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#DC5454] hover:border-[#DC5454]"
                      >
                        {t.inspection.stage1CancelBtn}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => stepInputRef.current?.click()}
                          className="rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#455563] hover:text-[#17232D]"
                        >
                          {t.inspection.stage1ReplaceBtn}
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveStepFile}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#DC5454] hover:border-[#DC5454]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.inspection.stage1RemoveBtn}</span>
                        </button>
                        {stepStatus !== 'success' && (
                          <button
                            type="button"
                            onClick={handleUploadStep}
                            className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875] transition-colors"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.inspection.stage1UploadBtn}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {stepStatus === 'uploading' && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-2.5 text-xs font-medium text-[#087E8B]">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>{t.inspection.stage1UploadingMock}</span>
                    </div>
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#DCE3E8]">
                      <motion.div
                        initial={{ x: '-45%' }}
                        animate={
                          effectiveReducedMotion
                            ? { x: '0%' }
                            : { x: ['-45%', '145%'] }
                        }
                        transition={
                          effectiveReducedMotion
                            ? { duration: 0 }
                            : { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
                        }
                        className="h-full w-2/5 rounded-full bg-[#087E8B]"
                      />
                    </div>
                  </div>
                )}

                {stepStatus === 'success' && (
                  <motion.div
                    role="status"
                    initial={effectiveReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                    className="mt-4 flex items-center justify-between gap-3 rounded-md border border-[#16A36A]/40 bg-[#16A36A]/10 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#16A36A]"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t.inspection.stage1SuccessMessage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('capture')}
                      className="inline-flex items-center gap-1 rounded bg-[#16A36A] px-2.5 py-1 text-xs font-semibold text-white shrink-0 hover:bg-[#128a58] transition-colors"
                    >
                      <span>{t.inspection.methodCapture}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end border-t border-[#DCE3E8] pt-3">
              <span className="text-xs text-[#647586]">
                {t.inspection.stage1ConditionalNote}
              </span>
            </div>
          </motion.section>
        )}

        {/* PAGE 3: INSPECTION SUMMARY & RESULTS (PART VIEW + PARAMETERS BESIDE EACH OTHER, RESULTS BELOW) */}
        {view === 'results' && partImage && (
          <motion.div
            key="view-results"
            {...transitionProps}
            className="space-y-4"
          >
            {/* Top-left Back arrow bar + New action */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                aria-label="Back"
                onClick={() => navigateTo('capture')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE3E8] bg-[#FFFFFF] text-[#17232D] transition-colors hover:border-[#087E8B] hover:bg-[#087E8B]/8 hover:text-[#087E8B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B]"
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#455563] hover:border-[#087E8B] hover:text-[#17232D]"
              >
                {t.inspection.stage3StartAnotherBtn}
              </button>
            </div>

            {demoResult ? (
              <InspectionResultsView result={demoResult} />
            ) : (
              <section className="flex w-full min-h-[480px] lg:min-h-[560px] flex-col rounded-2xl border border-[#DCE3E8] bg-[#FFFFFF] p-7 sm:p-10 lg:p-12">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#17232D]">
                    {t.inspection.stage3Heading}
                  </h2>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-[#647586]">
                    <span className="font-mono text-[#17232D]">
                      {stepReference?.fileName ?? 'module_background_reference.step'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#17232D]">
                      {partImage.fileName}
                    </span>
                  </div>
                </div>

                {resultsLoading ? (
                  <div className="mt-8 flex flex-1 flex-col items-center justify-center space-y-4">
                    <div className="flex items-center gap-3 text-base font-medium text-[#087E8B]">
                      <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                      <span>{t.inspection.stage3Processing}</span>
                    </div>
                    <div className="relative h-2 w-full max-w-md overflow-hidden rounded-full bg-[#DCE3E8]">
                      <motion.div
                        initial={{ x: '-45%' }}
                        animate={
                          effectiveReducedMotion
                            ? { x: '0%' }
                            : { x: ['-45%', '145%'] }
                        }
                        transition={
                          effectiveReducedMotion
                            ? { duration: 0 }
                            : { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
                        }
                        className="h-full w-2/5 rounded-full bg-[#087E8B]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="mt-8 flex flex-1 flex-col items-center justify-center rounded-2xl border border-[#DCE3E8] bg-[#F2F5F7] px-8 py-14 sm:py-20 text-center gap-5">
                    <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#17232D]">
                      {t.inspection.stage3AwaitingTitle}
                    </h3>
                    <p className="max-w-lg text-sm sm:text-base text-[#647586]">
                      {t.inspection.stage3AwaitingBody}
                    </p>
                    {job && (
                      <p className="rounded-lg border border-[#DCE3E8] bg-[#FFFFFF] px-4 py-1.5 font-mono text-sm text-[#455563] tabular-nums">
                        ID: {job.jobId}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={handleLoadDemoResult}
                      className="mt-2 inline-flex items-center gap-3 rounded-xl bg-[#087E8B] px-10 py-4 text-base sm:text-lg font-bold text-white shadow-[0_10px_26px_rgba(8,126,139,0.28)] hover:bg-[#066875] hover:shadow-[0_12px_30px_rgba(8,126,139,0.36)] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B] focus-visible:ring-offset-2"
                    >
                      <span>{t.inspection.stage3LoadDemoBtn}</span>
                      <ArrowRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </section>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
