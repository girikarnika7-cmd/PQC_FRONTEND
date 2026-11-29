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
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppTranslation } from '../../i18n/LanguageContext';
import { inspectionProvider } from '../../data/providers/inspectionProvider';
import type {
  CameraPermissionState,
  InspectionJob,
  InspectionResult,
  PartImageFile,
  StepReferenceFile,
  StepUploadStatus,
} from '../../types/inspection';
import {
  formatBytes,
  validatePartImageFile,
  validateStepFile,
} from '../../utils/inspectionValidation';
import { InspectionResultsView } from '../../components/results/InspectionResultsView';

import { FLANGE_GEOMETRY_SPEC, holePolarToXY } from '../../components/3d/flangeGeometrySpec';

type WorkflowStage = 1 | 2 | 3;

export const NewInspectionPage: React.FC = () => {
  const { t, effectiveReducedMotion } = useAppTranslation();
  const [stage, setStage] = useState<WorkflowStage>(1);

  // Stage 1 — STEP Model Upload State
  const [selectedStepFile, setSelectedStepFile] = useState<File | null>(null);
  const [stepStatus, setStepStatus] = useState<StepUploadStatus>('idle');
  const [stepError, setStepError] = useState<string | null>(null);
  const [stepReference, setStepReference] = useState<StepReferenceFile | null>(
    null,
  );
  const [isDraggingStep, setIsDraggingStep] = useState(false);
  const [stageUnlockHint, setStageUnlockHint] = useState<string | null>(null);
  const stepInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  // Stage 2 — Capture Part Image State
  const [captureMethod, setCaptureMethod] = useState<'camera' | 'upload'>(
    'camera',
  );
  const [cameraState, setCameraState] =
    useState<CameraPermissionState>('idle');
  const [cameraStreamReady, setCameraStreamReady] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [partImage, setPartImage] = useState<PartImageFile | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Stage 3 — Inspection Processing & Results State
  const [job, setJob] = useState<InspectionJob | null>(null);
  const [demoResult, setDemoResult] = useState<InspectionResult | null>(null);
  const [stage3Loading, setStage3Loading] = useState(false);

  const stopCameraStream = () => {
    setCameraStreamReady(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
      }
      uploadAbortRef.current?.abort();
    };
  }, []);

  // Ensure MediaStream always attaches once <video> mounts in Stage 2
  useEffect(() => {
    if (
      stage === 2 &&
      captureMethod === 'camera' &&
      cameraState === 'active' &&
      streamRef.current &&
      videoRef.current
    ) {
      const video = videoRef.current;
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
      }
      if (video.readyState >= 2 && video.videoWidth > 0) {
        setCameraStreamReady(true);
      }
      video.play().catch(() => {
        // Ignore muted autoplay timing rejections
      });
    }
  }, [stage, captureMethod, cameraState]);

  // Stage 1 Handlers
  const handleStepFileSelection = (file: File | undefined) => {
    if (!file) return;
    setStepError(null);
    setStageUnlockHint(null);
    setStepStatus('validating');
    const check = validateStepFile(file);
    if (!check.valid) {
      setSelectedStepFile(null);
      setStepReference(null);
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
      setStageUnlockHint(null);

      // Transition automatically ONLY after confirmed upload acceptance
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        setStage(2);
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
    setStepError(null);
    setStageUnlockHint(null);
    setStepStatus('idle');
    if (stepInputRef.current) {
      stepInputRef.current.value = '';
    }
  };

  // Stage 2 Handlers
  const startCamera = async () => {
    setImageError(null);
    setCameraStreamReady(false);
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraState('insecure_context');
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraState('unavailable');
      return;
    }

    stopCameraStream();
    setCameraState('requesting');

    const attachStream = (stream: MediaStream) => {
      streamRef.current = stream;
      setCameraState('active');
      window.requestAnimationFrame(() => {
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            setCameraStreamReady(true);
          }
          video.play().catch(() => {
            // Autoplay muted preview fallback
          });
        }
      });
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      attachStream(stream);
    } catch (err: unknown) {
      const errName = err instanceof DOMException ? err.name : '';
      // Fallback for desktop webcams / constrained drivers that reject ideal constraints
      if (
        errName === 'OverconstrainedError' ||
        errName === 'ConstraintNotSatisfiedError' ||
        errName === 'TypeError'
      ) {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          attachStream(fallbackStream);
          return;
        } catch (fallbackErr: unknown) {
          err = fallbackErr;
        }
      }

      stopCameraStream();
      const finalName = err instanceof DOMException ? err.name : '';
      if (
        finalName === 'NotAllowedError' ||
        finalName === 'PermissionDeniedError'
      ) {
        setCameraState('denied');
      } else if (finalName === 'SecurityError') {
        setCameraState('insecure_context');
      } else if (
        finalName === 'NotReadableError' ||
        finalName === 'TrackStartError'
      ) {
        setCameraState('busy');
      } else if (
        finalName === 'NotFoundError' ||
        finalName === 'DevicesNotFoundError' ||
        finalName === 'OverconstrainedError'
      ) {
        setCameraState('unavailable');
      } else {
        setCameraState('error');
      }
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setImageError(t.inspection.cameraWarmingBtn);
      return;
    }
    setImageError(null);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const previewUrl = URL.createObjectURL(blob);
        setPartImage({
          id: `img-${Date.now()}`,
          fileName: `captured_part_${Date.now()}.jpg`,
          fileSizeBytes: blob.size,
          mimeType: 'image/jpeg',
          source: 'camera',
          previewUrl,
          capturedAt: new Date().toISOString(),
          width: canvas.width,
          height: canvas.height,
        });
        setImageZoom(1);
        stopCameraStream();
        setCameraState('idle');
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleCaptureSamplePhoto = () => {
    setImageError(null);
    stopCameraStream();
    setCameraState('idle');

    const size = 900;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#1C2833';
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const scale = 175;
    const {
      outerRadius,
      rimInnerRadius,
      channelInnerRadius,
      centralBoreRadius,
      notchStartDeg,
      notchEndDeg,
      peripheralHoles,
      internalPocketHoles,
    } = FLANGE_GEOMETRY_SPEC;

    const grad = ctx.createRadialGradient(cx - 40, cy - 40, 40, cx, cy, outerRadius * scale);
    grad.addColorStop(0, '#D4DCE3');
    grad.addColorStop(0.55, '#B4BFC9');
    grad.addColorStop(1, '#8D9BA8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.fillStyle = '#1C2833';
    ctx.beginPath();
    const startRad = ((notchStartDeg - 90) * Math.PI) / 180;
    const endRad = ((notchEndDeg - 90) * Math.PI) / 180;
    ctx.arc(cx, cy, outerRadius * scale + 3, startRad, endRad, false);
    ctx.arc(cx, cy, rimInnerRadius * scale, endRad, startRad, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#738290';
    ctx.beginPath();
    ctx.arc(cx, cy, rimInnerRadius * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#C8D2DC';
    ctx.beginPath();
    ctx.arc(cx, cy, channelInnerRadius * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1C2833';
    ctx.beginPath();
    ctx.arc(cx, cy, centralBoreRadius * scale, 0, Math.PI * 2);
    ctx.fill();

    for (const h of [...peripheralHoles, ...internalPocketHoles]) {
      const pt = holePolarToXY(h.angleDeg, outerRadius * h.radiusRatio);
      ctx.fillStyle = '#1C2833';
      ctx.beginPath();
      ctx.arc(cx + pt.x * scale, cy - pt.y * scale, h.holeRadius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const previewUrl = URL.createObjectURL(blob);
        setPartImage({
          id: `img-${Date.now()}`,
          fileName: 'sample_flange_capture.jpg',
          fileSizeBytes: blob.size,
          mimeType: 'image/jpeg',
          source: 'camera',
          previewUrl,
          capturedAt: new Date().toISOString(),
          width: size,
          height: size,
        });
        setImageZoom(1);
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleImageFileSelected = (file: File | undefined) => {
    if (!file) return;
    setImageError(null);
    const check = validatePartImageFile(file);
    if (!check.valid) {
      setImageError(t.inspection.imageErrorFormat);
      return;
    }
    stopCameraStream();
    setCameraState('idle');

    const previewUrl = URL.createObjectURL(file);
    const mimeType =
      file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';

    setPartImage({
      id: `img-${Date.now()}`,
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType,
      source: 'upload',
      previewUrl,
      capturedAt: new Date().toISOString(),
    });
    setImageZoom(1);
  };

  const handleRemoveImage = () => {
    if (partImage?.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(partImage.previewUrl);
    }
    setPartImage(null);
    setImageError(null);
    setImageZoom(1);
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
  };

  // Stage 3 Handlers
  const handleContinueToInspection = async () => {
    if (!stepReference || !partImage) return;
    stopCameraStream();
    setStage(3);
    setDemoResult(null);
    setStage3Loading(true);
    const res = await inspectionProvider.submitInspectionJob(
      stepReference,
      partImage,
    );
    setStage3Loading(false);
    if (res.ok && res.data) {
      setJob(res.data);
    }
  };

  const handleLoadDemoResult = async () => {
    if (!stepReference) return;
    setStage3Loading(true);
    const res = await inspectionProvider.getDemoInspectionResult(
      stepReference,
      partImage ?? undefined,
    );
    setStage3Loading(false);
    if (res.ok && res.data) {
      setDemoResult(res.data);
    }
  };

  const handleResetAll = () => {
    stopCameraStream();
    handleRemoveStepFile();
    handleRemoveImage();
    setJob(null);
    setDemoResult(null);
    setStage(1);
  };

  return (
    <div className="space-y-6">
      {/* Page Heading & Sequential Step Indicator */}
      <section className="rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#17232D]">
              {t.inspection.pageHeading}
            </h1>
            <p className="mt-1 text-sm text-[#455563]">
              {t.inspection.pageSupport}
            </p>
          </div>

          <ol className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <li>
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setStageUnlockHint(null);
                  setStage(1);
                }}
                className={`rounded-md border px-3 py-1.5 whitespace-nowrap transition-colors ${
                  stage === 1
                    ? 'border-[#087E8B] bg-[#087E8B] text-white'
                    : stepReference
                      ? 'border-[#16A36A]/40 bg-[#16A36A]/10 text-[#16A36A] hover:bg-[#16A36A]/15'
                      : 'border-[#DCE3E8] bg-[#F2F5F7] text-[#647586]'
                }`}
              >
                {t.inspection.stage1Indicator}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  if (stepReference) {
                    setStageUnlockHint(null);
                    setStage(2);
                  } else {
                    setStageUnlockHint(t.inspection.stage1UnlockNotice);
                  }
                }}
                className={`rounded-md border px-3 py-1.5 whitespace-nowrap transition-colors ${
                  stage === 2
                    ? 'border-[#087E8B] bg-[#087E8B] text-white'
                    : partImage
                      ? 'border-[#16A36A]/40 bg-[#16A36A]/10 text-[#16A36A] hover:bg-[#16A36A]/15'
                      : stepReference
                        ? 'border-[#087E8B]/40 bg-[#087E8B]/8 text-[#087E8B] hover:bg-[#087E8B]/15'
                        : 'border-[#DCE3E8] bg-[#F2F5F7] text-[#647586] hover:border-[#087E8B]/50 hover:text-[#17232D]'
                }`}
              >
                {t.inspection.stage2Indicator}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  if (stepReference && partImage) {
                    setStageUnlockHint(null);
                    setStage(3);
                  } else if (!stepReference) {
                    setStageUnlockHint(t.inspection.stage1UnlockNotice);
                  }
                }}
                className={`rounded-md border px-3 py-1.5 whitespace-nowrap transition-colors ${
                  stage === 3
                    ? 'border-[#087E8B] bg-[#087E8B] text-white'
                    : stepReference && partImage
                      ? 'border-[#087E8B]/40 bg-[#087E8B]/8 text-[#087E8B] hover:bg-[#087E8B]/15'
                      : 'border-[#DCE3E8] bg-[#F2F5F7] text-[#647586]'
                }`}
              >
                {t.inspection.stage3Indicator}
              </button>
            </li>
          </ol>
        </div>
      </section>

      {/* STAGE 1 — UPLOAD STEP MODEL ONLY (NO CAMERA CONTROLS) */}
      <AnimatePresence mode="wait">
        {stage === 1 && (
          <motion.section
            key="stage-1"
            aria-labelledby="stage1-heading"
            initial={effectiveReducedMotion ? false : { opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={effectiveReducedMotion ? undefined : { opacity: 0, x: -18 }}
            transition={
              effectiveReducedMotion
                ? { duration: 0 }
                : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
            }
            className="mx-auto max-w-3xl rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-6 sm:p-8"
          >
          <h2
            id="stage1-heading"
            className="font-display text-xl font-bold text-[#17232D]"
          >
            {t.inspection.stage1Heading}
          </h2>
          <p className="mt-1 text-xs font-medium text-[#647586]">
            {t.inspection.stage1FormatNote}
          </p>

          {/* Dropzone */}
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
            className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              isDraggingStep
                ? 'border-[#087E8B] bg-[#087E8B]/5'
                : 'border-[#DCE3E8] bg-[#F2F5F7]'
            }`}
          >
            <div className="rounded-lg bg-[#FFFFFF] p-3 border border-[#DCE3E8] text-[#087E8B]">
              <FileBox className="h-7 w-7" aria-hidden="true" />
            </div>
            <p className="mt-4 max-w-md text-sm text-[#455563]">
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
                className="inline-flex items-center gap-2 rounded-md border border-[#087E8B] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#087E8B] hover:bg-[#087E8B] hover:text-white transition-colors"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{t.inspection.stage1ChooseFile}</span>
              </button>
              <button
                type="button"
                onClick={() => handleLoadSampleStep(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#455563] hover:border-[#087E8B] hover:text-[#087E8B] transition-colors"
              >
                <FileBox className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.inspection.stage1SampleBtn}</span>
              </button>
            </div>
          </div>

          {stageUnlockHint && (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5A12A]/45 bg-[#E5A12A]/12 px-4 py-3 text-xs sm:text-sm text-[#94620B]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E5A12A]" aria-hidden="true" />
                <span>{stageUnlockHint}</span>
              </div>
              <button
                type="button"
                onClick={() => handleLoadSampleStep(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#087E8B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#066875] transition-colors whitespace-nowrap"
              >
                <span>{t.inspection.stage1UnlockQuickBtn}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Validation Error Feedback */}
          {stepError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#DC5454]/40 bg-[#DC5454]/8 px-4 py-3 text-xs sm:text-sm text-[#DC5454]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{stepError}</span>
            </div>
          )}

          {/* Selected File Details & Explicit Upload Trigger */}
          {selectedStepFile && (
            <div className="mt-5 rounded-lg border border-[#DCE3E8] bg-[#E9EFF2] p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-[#647586]">
                    {t.inspection.stage1SelectedLabel}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-sm font-semibold text-[#17232D]">
                    {selectedStepFile.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#647586] tabular-nums">
                    {t.inspection.stage1SizeLabel}:{' '}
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
                    onClick={() => setStage(2)}
                    className="inline-flex items-center gap-1 rounded bg-[#16A36A] px-2.5 py-1 text-xs font-semibold text-white shrink-0 hover:bg-[#128a58] transition-colors"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              )}
            </div>
          )}
        </motion.section>
      )}

      {/* STAGE 2 — SEPARATE SPACIOUS CAPTURE PART IMAGE SCREEN */}
      {stage === 2 && stepReference && (
        <motion.section
          key="stage-2"
          aria-labelledby="stage2-heading"
          initial={effectiveReducedMotion ? false : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={effectiveReducedMotion ? undefined : { opacity: 0, x: -18 }}
          transition={
            effectiveReducedMotion
              ? { duration: 0 }
              : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
          }
          className="rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-6 sm:p-8 space-y-6"
        >
          {/* Non-intrusive preserved STEP status bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE3E8] pb-4">
            <div>
              <h2
                id="stage2-heading"
                className="font-display text-xl font-bold text-[#17232D]"
              >
                {t.inspection.stage2Heading}
              </h2>
              <p className="mt-1 text-sm text-[#455563]">
                {t.inspection.stage2Support}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-[#16A36A]/30 bg-[#16A36A]/8 px-3 py-2 text-xs">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#16A36A]"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold text-[#16A36A]">
                  {t.inspection.stepReadyBadge}:
                </span>{' '}
                <span className="font-mono text-[#17232D]">
                  {stepReference.fileName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setStage(1);
                }}
                className="ml-2 text-xs font-medium text-[#087E8B] hover:underline whitespace-nowrap"
              >
                {t.inspection.backToStepBtn}
              </button>
            </div>
          </div>

          {/* Two clear methods: Capture Image | Upload Image */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Part image input method"
              className="inline-flex rounded-lg bg-[#E9EFF2] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={captureMethod === 'camera'}
                onClick={() => {
                  setCaptureMethod('camera');
                  setImageError(null);
                }}
                className={`relative inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  captureMethod === 'camera'
                    ? 'text-[#17232D]'
                    : 'text-[#455563] hover:text-[#17232D]'
                }`}
              >
                {captureMethod === 'camera' && (
                  <motion.span
                    layoutId={
                      effectiveReducedMotion ? undefined : 'capture-method-pill'
                    }
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-md bg-[#FFFFFF] shadow-sm"
                  />
                )}
                <Camera className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10">{t.inspection.methodCapture}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={captureMethod === 'upload'}
                onClick={() => {
                  stopCameraStream();
                  setCameraState('idle');
                  setCaptureMethod('upload');
                  setImageError(null);
                }}
                className={`relative inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  captureMethod === 'upload'
                    ? 'text-[#17232D]'
                    : 'text-[#455563] hover:text-[#17232D]'
                }`}
              >
                {captureMethod === 'upload' && (
                  <motion.span
                    layoutId={
                      effectiveReducedMotion ? undefined : 'capture-method-pill'
                    }
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-md bg-[#FFFFFF] shadow-sm"
                  />
                )}
                <ImagePlus className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10">{t.inspection.methodUpload}</span>
              </button>
            </div>

            <span className="text-xs text-[#647586]">
              {t.inspection.imageFormatNote}
            </span>
          </div>

          {imageError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-[#DC5454]/40 bg-[#DC5454]/8 px-4 py-3 text-xs sm:text-sm text-[#DC5454]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{imageError}</span>
            </div>
          )}

          {/* Spacious Centered Preview Area */}
          <div className="mx-auto max-w-4xl">
            <div
              onDragOver={(e) => {
                if (!partImage) {
                  e.preventDefault();
                  setIsDraggingImage(true);
                }
              }}
              onDragLeave={() => setIsDraggingImage(false)}
              onDrop={(e) => {
                if (!partImage) {
                  e.preventDefault();
                  setIsDraggingImage(false);
                  handleImageFileSelected(e.dataTransfer.files?.[0]);
                }
              }}
              className={`relative flex min-h-[360px] sm:min-h-[440px] flex-col items-center justify-center overflow-hidden rounded-xl border bg-[#17232D] bg-cad-grid transition-colors ${
                isDraggingImage ? 'border-[#35D0BE] ring-2 ring-[#35D0BE]/30' : 'border-[#DCE3E8]'
              }`}
            >
              {/* Subtle CAD framing guide corners */}
              <div className="pointer-events-none absolute inset-4" aria-hidden="true">
                <span className="absolute left-0 top-0 h-4 w-4 border-l border-t border-[#35D0BE]/45" />
                <span className="absolute right-0 top-0 h-4 w-4 border-r border-t border-[#35D0BE]/45" />
                <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-[#35D0BE]/45" />
                <span className="absolute bottom-0 right-0 h-4 w-4 border-b border-r border-[#35D0BE]/45" />
              </div>

              {partImage ? (
                <>
                  <div className="relative z-10 flex h-[360px] sm:h-[440px] w-full items-center justify-center overflow-auto p-3">
                    <motion.img
                      key={partImage.id}
                      initial={
                        effectiveReducedMotion
                          ? false
                          : { opacity: 0, scale: 0.98 }
                      }
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.25 }}
                      src={partImage.previewUrl}
                      alt="Captured physical part preview"
                      style={{
                        transform: `scale(${imageZoom})`,
                        transformOrigin: 'center center',
                      }}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                    />
                  </div>
                  <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-md border border-[#DCE3E8]/30 bg-[#17232D]/85 px-2 py-1 text-xs text-white backdrop-blur-xs">
                    <button
                      type="button"
                      aria-label={t.inspection.zoomOutLabel}
                      disabled={imageZoom <= 1}
                      onClick={() =>
                        setImageZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))
                      }
                      className="rounded p-1 hover:bg-white/10 disabled:opacity-40"
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[42px] text-center font-mono text-[11px] tabular-nums">
                      {Math.round(imageZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      aria-label={t.inspection.zoomInLabel}
                      disabled={imageZoom >= 2.5}
                      onClick={() =>
                        setImageZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                      }
                      className="rounded p-1 hover:bg-white/10 disabled:opacity-40"
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {imageZoom > 1 && (
                      <button
                        type="button"
                        aria-label={t.inspection.zoomResetLabel}
                        onClick={() => setImageZoom(1)}
                        className="ml-0.5 rounded p-1 text-[#35D0BE] hover:bg-white/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </>
              ) : captureMethod === 'camera' && cameraState === 'active' ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    if (e.currentTarget.videoWidth > 0) {
                      setCameraStreamReady(true);
                    }
                  }}
                  onCanPlay={(e) => {
                    if (e.currentTarget.videoWidth > 0) {
                      setCameraStreamReady(true);
                    }
                  }}
                  className="relative z-10 h-[360px] sm:h-[440px] w-full object-contain"
                />
              ) : (
                <div className="relative z-10 max-w-lg px-6 py-10 text-center">
                  {captureMethod === 'camera' ? (
                    <>
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#8495A5]/40 bg-[#263544] text-[#35D0BE]">
                        <Camera className="h-7 w-7" aria-hidden="true" />
                      </div>
                      {cameraState === 'requesting' && (
                        <p className="mt-4 text-sm text-[#DCE3E8]">
                          Requesting browser camera access...
                        </p>
                      )}
                      {cameraState === 'denied' && (
                        <p className="mt-4 text-sm text-[#F2F5F7]">
                          {t.inspection.cameraPermissionDenied}
                        </p>
                      )}
                      {cameraState === 'insecure_context' && (
                        <p className="mt-4 text-sm text-[#F2F5F7]">
                          {t.inspection.cameraInsecureContext}
                        </p>
                      )}
                      {cameraState === 'busy' && (
                        <p className="mt-4 text-sm text-[#F2F5F7]">
                          {t.inspection.cameraBusy}
                        </p>
                      )}
                      {cameraState === 'unavailable' && (
                        <p className="mt-4 text-sm text-[#F2F5F7]">
                          {t.inspection.cameraUnavailable}
                        </p>
                      )}
                      {cameraState === 'error' && (
                        <p className="mt-4 text-sm text-[#F2F5F7]">
                          {t.inspection.cameraUnavailable}
                        </p>
                      )}
                      {cameraState === 'idle' && (
                        <p className="mt-4 text-sm text-[#DCE3E8]">
                          {t.inspection.cameraIdleHelp}
                        </p>
                      )}
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={startCamera}
                          className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875]"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {cameraState === 'denied' ||
                            cameraState === 'unavailable' ||
                            cameraState === 'busy' ||
                            cameraState === 'insecure_context' ||
                            cameraState === 'error'
                              ? t.inspection.cameraRetryBtn
                              : t.inspection.cameraStartBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-md border border-[#8495A5]/40 bg-[#263544] px-4 py-2 text-xs font-medium text-[#F2F5F7] hover:border-[#35D0BE]"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.inspection.uploadImageBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCaptureSamplePhoto}
                          className="inline-flex items-center gap-2 rounded-md border border-[#35D0BE]/40 bg-[#1B2B38] px-4 py-2 text-xs font-medium text-[#35D0BE] hover:bg-[#223646]"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.inspection.useSampleImageBtn}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#8495A5]/40 bg-[#263544] text-[#35D0BE]">
                        <ImagePlus className="h-7 w-7" aria-hidden="true" />
                      </div>
                      <p className="mt-4 text-sm text-[#DCE3E8]">
                        {t.inspection.imageFormatNote}
                      </p>
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875]"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.inspection.uploadImageBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCaptureSamplePhoto}
                          className="inline-flex items-center gap-2 rounded-md border border-[#35D0BE]/40 bg-[#1B2B38] px-4 py-2 text-xs font-medium text-[#35D0BE] hover:bg-[#223646]"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.inspection.useSampleImageBtn}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Hidden File Input (always available for Upload Image fallback) */}
            <input
              ref={imageInputRef}
              id="part-image-input"
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => handleImageFileSelected(e.target.files?.[0])}
            />

            {/* Controls Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                {partImage ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handleRemoveImage();
                        setCaptureMethod('camera');
                        startCamera();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-3.5 py-2 text-xs font-medium text-[#17232D] hover:border-[#087E8B]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.imageRetakeBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-3.5 py-2 text-xs font-medium text-[#17232D] hover:border-[#087E8B]"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.imageReplaceBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#DC5454] hover:border-[#DC5454]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.imageRemoveBtn}</span>
                    </button>
                  </>
                ) : captureMethod === 'camera' ? (
                  <>
                    {cameraState === 'active' ? (
                      <>
                        <button
                          type="button"
                          disabled={!cameraStreamReady}
                          onClick={captureFromCamera}
                          className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#066875] disabled:opacity-60"
                        >
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {cameraStreamReady
                              ? t.inspection.cameraCaptureBtn
                              : t.inspection.cameraWarmingBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopCameraStream();
                            setCameraState('idle');
                          }}
                          className="rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-4 py-2.5 text-xs font-medium text-[#455563]"
                        >
                          {t.inspection.cameraStopBtn}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={startCamera}
                          className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#066875]"
                        >
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {cameraState === 'denied' ||
                            cameraState === 'unavailable' ||
                            cameraState === 'busy' ||
                            cameraState === 'insecure_context' ||
                            cameraState === 'error'
                              ? t.inspection.cameraRetryBtn
                              : t.inspection.cameraStartBtn}
                          </span>
                        </button>
                        {/* Never block Upload Image when camera fails */}
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-4 py-2.5 text-sm font-medium text-[#17232D] hover:border-[#087E8B]"
                        >
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          <span>{t.inspection.uploadImageBtn}</span>
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#066875]"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>{t.inspection.uploadImageBtn}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={!stepReference || !partImage}
                onClick={handleContinueToInspection}
                className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#066875] disabled:cursor-not-allowed disabled:bg-[#AAB6C0]"
              >
                <span>{t.inspection.continueBtn}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {partImage && (
              <p className="mt-2 text-xs text-[#647586] font-mono tabular-nums">
                {partImage.fileName} · {formatBytes(partImage.fileSizeBytes)}
              </p>
            )}
          </div>
        </motion.section>
      )}

      {/* STAGE 3 — CONTINUE TO INSPECTION / HANDOFF / OPTIONAL DEMO PREVIEW */}
      {stage === 3 && stepReference && partImage && (
        <motion.div
          key="stage-3"
          initial={effectiveReducedMotion ? false : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={effectiveReducedMotion ? undefined : { opacity: 0, x: -18 }}
          transition={
            effectiveReducedMotion
              ? { duration: 0 }
              : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
          }
          className="space-y-6"
        >
          <section className="rounded-xl border border-[#DCE3E8] bg-[#FFFFFF] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#17232D]">
                  {t.inspection.stage3Heading}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#647586]">
                  <span className="font-mono text-[#17232D]">
                    {stepReference.fileName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#17232D]">
                    {partImage.fileName}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStage(2)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-3.5 py-2 text-xs font-medium text-[#17232D] hover:border-[#087E8B]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.inspection.stage3BackToImageBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#455563] hover:text-[#17232D]"
                >
                  {t.inspection.stage3StartAnotherBtn}
                </button>
              </div>
            </div>

            {stage3Loading ? (
              <div className="mt-8 space-y-3">
                <div className="flex items-center gap-3 text-sm font-medium text-[#087E8B]">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>{t.inspection.stage3Processing}</span>
                </div>
                <div className="relative h-1.5 max-w-md overflow-hidden rounded-full bg-[#DCE3E8]">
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
            ) : !demoResult ? (
              <div className="mt-6 rounded-xl border border-[#DCE3E8] bg-[#F2F5F7] p-6">
                <h3 className="font-display text-base font-semibold text-[#17232D]">
                  {t.inspection.stage3AwaitingTitle}
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#455563]">
                  {t.inspection.stage3AwaitingBody}
                </p>
                {job && (
                  <p className="mt-2 font-mono text-xs text-[#647586]">
                    Handoff Job ID: {job.jobId}
                  </p>
                )}

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={handleLoadDemoResult}
                    className="inline-flex items-center gap-2 rounded-md border border-[#087E8B] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#087E8B] hover:bg-[#087E8B] hover:text-white transition-colors"
                  >
                    <span>{t.inspection.stage3LoadDemoBtn}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          {demoResult && <InspectionResultsView result={demoResult} />}
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
