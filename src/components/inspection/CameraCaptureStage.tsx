import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SwitchCamera,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppTranslation } from '../../i18n/LanguageContext';
import type {
  CameraPermissionState,
  PartImageFile,
  StepReferenceFile,
} from '../../types/inspection';
import {
  formatBytes,
  validatePartImageFile,
} from '../../utils/inspectionValidation';
import {
  buildCameraConstraints,
  classifyCameraError,
  isCameraApiAvailable,
  listVideoInputDevices,
  queryCameraPermission,
  renderSampleFlangePhotoBlob,
  shouldRetryWithBasicConstraints,
  type CameraFacingMode,
  type VideoInputOption,
} from '../../utils/cameraAccess';

interface CameraCaptureStageProps {
  stepReference: StepReferenceFile;
  partImage: PartImageFile | null;
  onPartImageChange: (nextImage: PartImageFile | null) => void;
  onBackToStep: () => void;
  onContinueToInspection: () => void;
}

export const CameraCaptureStage: React.FC<CameraCaptureStageProps> = ({
  stepReference,
  partImage,
  onPartImageChange,
  onBackToStep,
  onContinueToInspection,
}) => {
  const { t, effectiveReducedMotion } = useAppTranslation();
  const [captureMethod, setCaptureMethod] = useState<'camera' | 'upload'>(
    'camera',
  );
  const [cameraState, setCameraState] =
    useState<CameraPermissionState>('idle');
  const [cameraStreamReady, setCameraStreamReady] = useState(false);
  const [streamResolution, setStreamResolution] = useState<string | null>(null);
  const [facingMode, setFacingMode] =
    useState<CameraFacingMode>('environment');
  const [videoInputs, setVideoInputs] = useState<VideoInputOption[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const [shutterFlash, setShutterFlash] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const requestEpochRef = useRef(0);
  const startCameraRef = useRef<() => Promise<void>>(async () => {});

  const stopCameraStream = useCallback(() => {
    requestEpochRef.current += 1;
    setCameraStreamReady(false);
    setStreamResolution(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const syncVideoDimensions = useCallback((video: HTMLVideoElement | null) => {
    if (!video || !mountedRef.current) return;
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      setCameraStreamReady(true);
      setStreamResolution(`${video.videoWidth}×${video.videoHeight}`);
    }
  }, []);

  const startCamera = useCallback(
    async (
      nextFacingMode: CameraFacingMode = facingMode,
      preferredDeviceId: string | null = activeDeviceId,
    ) => {
      setImageError(null);
      setCameraStreamReady(false);
      setStreamResolution(null);

      const secure =
        typeof window === 'undefined' ? true : Boolean(window.isSecureContext);
      const apiAvailable = isCameraApiAvailable();
      if (!secure) {
        setCameraState('insecure_context');
        return;
      }
      if (!apiAvailable) {
        setCameraState('unavailable');
        return;
      }

      stopCameraStream();
      const epoch = ++requestEpochRef.current;
      setCameraState('requesting');

      const attachStream = async (stream: MediaStream) => {
        if (!mountedRef.current || epoch !== requestEpochRef.current) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }

        const primaryVideoTrack = stream.getVideoTracks()[0];
        if (primaryVideoTrack) {
          const settings = primaryVideoTrack.getSettings?.();
          if (settings?.deviceId) {
            setActiveDeviceId(settings.deviceId);
          }
          primaryVideoTrack.onended = () => {
            if (!mountedRef.current || streamRef.current !== stream) return;
            stopCameraStream();
            setCameraState('unavailable');
          };
        }

        streamRef.current = stream;
        setCameraState('active');

        const devices = await listVideoInputDevices();
        if (mountedRef.current && epoch === requestEpochRef.current) {
          setVideoInputs(devices);
        }

        window.requestAnimationFrame(() => {
          const video = videoRef.current;
          if (!video || streamRef.current !== stream) return;
          if (video.srcObject !== stream) {
            video.srcObject = stream;
          }
          syncVideoDimensions(video);
          video.play().catch(() => {
            // Muted autoplay policy fallback handled by readiness events
          });
        });
      };

      try {
        const constraints = buildCameraConstraints(
          nextFacingMode,
          preferredDeviceId,
        );
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        await attachStream(stream);
      } catch (err: unknown) {
        let finalError = err;
        if (shouldRetryWithBasicConstraints(err)) {
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
            await attachStream(fallbackStream);
            return;
          } catch (fallbackErr: unknown) {
            finalError = fallbackErr;
          }
        }

        if (!mountedRef.current || epoch !== requestEpochRef.current) return;
        stopCameraStream();
        setCameraState(
          classifyCameraError(finalError, {
            isSecureContext: secure,
            hasMediaDevices: apiAvailable,
          }),
        );
      }
    },
    [activeDeviceId, facingMode, stopCameraStream, syncVideoDimensions],
  );

  useEffect(() => {
    startCameraRef.current = () => startCamera();
  }, [startCamera]);

  // Automatically open camera permission/preview once when entering Stage 2, and clean up only on unmount
  useEffect(() => {
    mountedRef.current = true;
    if (captureMethod === 'camera' && !partImage) {
      void startCameraRef.current();
    }

    return () => {
      mountedRef.current = false;
      stopCameraStream();
    };
    // Run only on mount/unmount so camera stream stays active across state updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for live Permissions API changes so granting camera permission updates preview automatically
  useEffect(() => {
    let cancelled = false;
    let permissionStatus: PermissionStatus | null = null;

    const attachPermissionWatcher = async () => {
      const { statusObj } = await queryCameraPermission();
      if (cancelled || !statusObj) return;
      permissionStatus = statusObj;
      permissionStatus.onchange = () => {
        if (!mountedRef.current) return;
        if (
          statusObj.state === 'granted' &&
          captureMethod === 'camera' &&
          !partImage &&
          cameraState !== 'active' &&
          cameraState !== 'requesting'
        ) {
          void startCamera();
        } else if (statusObj.state === 'denied') {
          stopCameraStream();
          setCameraState('denied');
        }
      };
    };

    void attachPermissionWatcher();
    return () => {
      cancelled = true;
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
    };
  }, [cameraState, captureMethod, partImage, startCamera, stopCameraStream]);

  // Keep <video> bound and ready whenever stream is active
  useEffect(() => {
    if (captureMethod !== 'camera' || cameraState !== 'active') return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      syncVideoDimensions(video);
      video.play().catch(() => {
        // Ignore muted autoplay timing rejections
      });
    }

    if (cameraStreamReady) return;
    const pollId = window.setInterval(() => {
      syncVideoDimensions(videoRef.current);
    }, 150);

    return () => window.clearInterval(pollId);
  }, [cameraState, cameraStreamReady, captureMethod, syncVideoDimensions]);

  const handleSwitchCamera = () => {
    if (videoInputs.length > 1) {
      const currentIdx = videoInputs.findIndex(
        (d) => d.deviceId === activeDeviceId,
      );
      const nextDevice =
        videoInputs[(currentIdx + 1) % videoInputs.length] ?? videoInputs[0];
      setActiveDeviceId(nextDevice.deviceId);
      void startCamera(facingMode, nextDevice.deviceId);
      return;
    }

    const nextFacing: CameraFacingMode =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setActiveDeviceId(null);
    void startCamera(nextFacing, null);
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setImageError(t.inspection.cameraWarmingBtn);
      return;
    }
    setImageError(null);
    setShutterFlash(true);
    window.setTimeout(() => {
      if (mountedRef.current) setShutterFlash(false);
    }, 220);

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
        onPartImageChange({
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

  const handleCaptureSamplePhoto = async () => {
    setImageError(null);
    stopCameraStream();
    setCameraState('idle');

    const rendered = await renderSampleFlangePhotoBlob();
    if (!rendered || !mountedRef.current) return;
    const previewUrl = URL.createObjectURL(rendered.blob);
    onPartImageChange({
      id: `img-${Date.now()}`,
      fileName: 'sample_flange_capture.jpg',
      fileSizeBytes: rendered.blob.size,
      mimeType: 'image/jpeg',
      source: 'camera',
      previewUrl,
      capturedAt: new Date().toISOString(),
      width: rendered.width,
      height: rendered.height,
    });
    setImageZoom(1);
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

    onPartImageChange({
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
    onPartImageChange(null);
    setImageError(null);
    setImageZoom(1);
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
  };

  const isCameraBlockedOrMissing =
    cameraState === 'denied' ||
    cameraState === 'unavailable' ||
    cameraState === 'busy' ||
    cameraState === 'insecure_context' ||
    cameraState === 'error';

  const statusBadgeText = partImage
    ? 'CAPTURED IMAGE READY'
    : captureMethod === 'upload'
      ? t.inspection.cameraFallbackBadge
      : cameraState === 'active'
        ? t.inspection.cameraLiveBadge
        : cameraState === 'requesting'
          ? t.inspection.cameraRequestingBadge
          : isCameraBlockedOrMissing
            ? t.inspection.cameraFallbackBadge
            : 'CAMERA STANDBY';

  const statusDotClass = partImage
    ? 'bg-[#16A36A]'
    : captureMethod === 'camera' && cameraState === 'active'
      ? 'bg-[#16A36A] animate-pulse'
      : captureMethod === 'camera' && cameraState === 'requesting'
        ? 'bg-[#35D0BE] animate-pulse'
        : isCameraBlockedOrMissing
          ? 'bg-[#E5A12A]'
          : 'bg-[#8495A5]';

  return (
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
      {/* Preserved STEP Reference Status Bar */}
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

        <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-[#16A36A]/30 bg-[#16A36A]/8 px-3.5 py-2 text-xs">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[#16A36A]"
            aria-hidden="true"
          />
          <div className="min-w-0 break-all">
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
              onBackToStep();
            }}
            className="text-xs font-medium text-[#087E8B] hover:underline whitespace-nowrap"
          >
            {t.inspection.backToStepBtn}
          </button>
        </div>
      </div>

      {/* Mode Selector: Capture Image | Upload Image */}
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
              if (!partImage && cameraState !== 'active') {
                void startCamera();
              }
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

      {/* Optical Viewport Container */}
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
          className={`relative flex min-h-[380px] sm:min-h-[460px] flex-col items-center justify-center overflow-hidden rounded-xl border bg-[#17232D] bg-cad-grid transition-colors ${
            isDraggingImage
              ? 'border-[#35D0BE] ring-2 ring-[#35D0BE]/35'
              : 'border-[#DCE3E8]'
          }`}
        >
          {/* Top Optical Telemetry Bar */}
          <div className="absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#17232D]/85 px-4 py-2.5 backdrop-blur-xs">
            <div className="flex items-center gap-2 text-[11px] font-mono tracking-wider text-[#DCE3E8]">
              <span
                className={`inline-block h-2 w-2 rounded-full ${statusDotClass}`}
                aria-hidden="true"
              />
              <span>{statusBadgeText}</span>
              {streamResolution && cameraState === 'active' && !partImage && (
                <span className="text-[#35D0BE]">· {streamResolution}</span>
              )}
              {partImage?.width && partImage?.height && (
                <span className="text-[#35D0BE]">
                  · {partImage.width}×{partImage.height}
                </span>
              )}
            </div>

            {partImage ? (
              <div className="flex items-center gap-1 rounded-md border border-white/15 bg-[#1E2C38] px-2 py-0.5 text-xs text-white">
                <button
                  type="button"
                  aria-label={t.inspection.zoomOutLabel}
                  disabled={imageZoom <= 1}
                  onClick={() =>
                    setImageZoom((z) =>
                      Math.max(1, Number((z - 0.25).toFixed(2))),
                    )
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
                    setImageZoom((z) =>
                      Math.min(2.5, Number((z + 0.25).toFixed(2))),
                    )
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
            ) : captureMethod === 'camera' && cameraState === 'active' ? (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-[#1E2C38] px-2.5 py-1 text-[11px] font-medium text-[#DCE3E8] hover:border-[#35D0BE] hover:text-white transition-colors"
              >
                <SwitchCamera className="h-3.5 w-3.5 text-[#35D0BE]" aria-hidden="true" />
                <span>{t.inspection.switchCameraBtn}</span>
              </button>
            ) : null}
          </div>

          {/* Framing Corner Brackets */}
          <div
            className="pointer-events-none absolute inset-x-4 bottom-4 top-14 z-10"
            aria-hidden="true"
          >
            <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-[#35D0BE]/55" />
            <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-[#35D0BE]/55" />
            <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-[#35D0BE]/55" />
            <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-[#35D0BE]/55" />
          </div>

          {/* Active Camera Optical Alignment Reticle */}
          {!partImage && captureMethod === 'camera' && cameraState === 'active' && (
            <div
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center pt-8"
              aria-hidden="true"
            >
              <div className="relative h-52 w-52 sm:h-64 sm:w-64 rounded-full border border-dashed border-[#35D0BE]/40">
                <span className="absolute left-1/2 top-1/2 h-6 w-px -translate-x-1/2 -translate-y-1/2 bg-[#35D0BE]/50" />
                <span className="absolute left-1/2 top-1/2 h-px w-6 -translate-x-1/2 -translate-y-1/2 bg-[#35D0BE]/50" />
              </div>
            </div>
          )}

          {/* Shutter Flash Pulse */}
          <AnimatePresence>
            {shutterFlash && (
              <motion.div
                initial={{ opacity: 0.45 }}
                animate={{ opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="pointer-events-none absolute inset-0 z-30 bg-white"
              />
            )}
          </AnimatePresence>

          {partImage ? (
            <div className="relative z-10 flex h-[380px] sm:h-[460px] w-full items-center justify-center overflow-auto px-4 pb-4 pt-14">
              <motion.img
                key={partImage.id}
                initial={
                  effectiveReducedMotion
                    ? false
                    : { opacity: 1, scale: 0.985 }
                }
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.16 }}
                src={partImage.previewUrl}
                alt="Captured physical part preview"
                style={{
                  transform: `scale(${imageZoom})`,
                  transformOrigin: 'center center',
                }}
                className="max-h-full max-w-full object-contain transition-transform duration-150"
              />
            </div>
          ) : captureMethod === 'camera' && cameraState === 'active' ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={(e) => syncVideoDimensions(e.currentTarget)}
              onLoadedData={(e) => syncVideoDimensions(e.currentTarget)}
              onCanPlay={(e) => syncVideoDimensions(e.currentTarget)}
              onPlaying={(e) => syncVideoDimensions(e.currentTarget)}
              className="relative z-0 h-[380px] sm:h-[460px] w-full object-contain pt-10"
            />
          ) : (
            <div className="relative z-10 mx-4 my-14 w-[calc(100%-2rem)] max-w-xl rounded-xl border border-white/10 bg-[#1B2A36]/92 px-5 py-7 sm:px-6 text-center shadow-lg backdrop-blur-xs">
              {captureMethod === 'camera' ? (
                <>
                  <div
                    className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full border ${
                      cameraState === 'denied' || cameraState === 'insecure_context'
                        ? 'border-[#E5A12A]/45 bg-[#E5A12A]/12 text-[#E5A12A]'
                        : 'border-[#35D0BE]/35 bg-[#263544] text-[#35D0BE]'
                    }`}
                  >
                    {cameraState === 'requesting' ? (
                      <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
                    ) : cameraState === 'denied' ||
                      cameraState === 'insecure_context' ? (
                      <ShieldAlert className="h-7 w-7" aria-hidden="true" />
                    ) : (
                      <Camera className="h-7 w-7" aria-hidden="true" />
                    )}
                  </div>

                  {cameraState === 'requesting' && (
                    <p className="mt-4 text-sm font-medium text-[#F2F5F7]">
                      Requesting browser camera permission...
                    </p>
                  )}
                  {cameraState === 'denied' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2F5F7]">
                      {t.inspection.cameraPermissionDenied}
                    </p>
                  )}
                  {cameraState === 'insecure_context' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2F5F7]">
                      {t.inspection.cameraInsecureContext}
                    </p>
                  )}
                  {cameraState === 'busy' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2F5F7]">
                      {t.inspection.cameraBusy}
                    </p>
                  )}
                  {cameraState === 'unavailable' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2F5F7]">
                      {t.inspection.cameraUnavailable}
                    </p>
                  )}
                  {cameraState === 'error' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2F5F7]">
                      {t.inspection.cameraUnavailable}
                    </p>
                  )}
                  {cameraState === 'idle' && (
                    <p className="mt-4 text-sm leading-relaxed text-[#DCE3E8]">
                      {t.inspection.cameraIdleHelp}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      disabled={cameraState === 'requesting'}
                      onClick={() => void startCamera()}
                      className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875] disabled:opacity-60 transition-colors"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isCameraBlockedOrMissing
                          ? t.inspection.cameraRetryBtn
                          : t.inspection.cameraStartBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-semibold transition-colors ${
                        isCameraBlockedOrMissing
                          ? 'border-[#35D0BE] bg-[#087E8B]/25 text-white hover:bg-[#087E8B]/40'
                          : 'border-[#8495A5]/45 bg-[#263544] text-[#F2F5F7] hover:border-[#35D0BE]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.uploadImageBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCaptureSamplePhoto()}
                      className="inline-flex items-center gap-2 rounded-md border border-[#35D0BE]/40 bg-[#1B2B38] px-4 py-2 text-xs font-medium text-[#35D0BE] hover:bg-[#223646] transition-colors"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.useSampleImageBtn}</span>
                    </button>
                  </div>
                  <p className="mt-4 text-[11px] text-[#9FB0BF]">
                    {t.inspection.dropImagePrompt}
                  </p>
                </>
              ) : (
                <>
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#35D0BE]/35 bg-[#263544] text-[#35D0BE]">
                    <ImagePlus className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[#DCE3E8]">
                    {t.inspection.dropImagePrompt}
                  </p>
                  <p className="mt-1 text-xs text-[#9FB0BF]">
                    {t.inspection.imageFormatNote}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066875] transition-colors"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.inspection.uploadImageBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCaptureSamplePhoto()}
                      className="inline-flex items-center gap-2 rounded-md border border-[#35D0BE]/40 bg-[#1B2B38] px-4 py-2 text-xs font-medium text-[#35D0BE] hover:bg-[#223646] transition-colors"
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

        {/* Hidden File Input (clears value on click so same-file re-selection works) */}
        <input
          ref={imageInputRef}
          id="part-image-input"
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="hidden"
          onClick={(e) => {
            (e.currentTarget as HTMLInputElement).value = '';
          }}
          onChange={(e) => handleImageFileSelected(e.target.files?.[0])}
        />

        {/* Primary Action & Handoff Footer Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {partImage ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveImage();
                    setCaptureMethod('camera');
                    void startCamera();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-3.5 py-2 text-xs font-medium text-[#17232D] hover:border-[#087E8B] transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.inspection.imageRetakeBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-3.5 py-2 text-xs font-medium text-[#17232D] hover:border-[#087E8B] transition-colors"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.inspection.imageReplaceBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#DC5454] hover:border-[#DC5454] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.inspection.imageRemoveBtn}</span>
                </button>
              </>
            ) : captureMethod === 'camera' ? (
              cameraState === 'active' ? (
                <>
                  <button
                    type="button"
                    disabled={!cameraStreamReady}
                    onClick={captureFromCamera}
                    className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#066875] disabled:opacity-60 transition-colors"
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
                    className="rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-4 py-2.5 text-xs font-medium text-[#455563] hover:text-[#17232D] transition-colors"
                  >
                    {t.inspection.cameraStopBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md border border-[#DCE3E8] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#17232D] hover:border-[#087E8B] transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.inspection.uploadImageBtn}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={cameraState === 'requesting'}
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#066875] disabled:opacity-60 transition-colors"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isCameraBlockedOrMissing
                        ? t.inspection.cameraRetryBtn
                        : t.inspection.cameraStartBtn}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md border border-[#DCE3E8] bg-[#F2F5F7] px-4 py-2.5 text-sm font-medium text-[#17232D] hover:border-[#087E8B] transition-colors"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>{t.inspection.uploadImageBtn}</span>
                  </button>
                </>
              )
            ) : (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#066875] transition-colors"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>{t.inspection.uploadImageBtn}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!stepReference || !partImage}
            onClick={onContinueToInspection}
            className="inline-flex items-center gap-2 rounded-md bg-[#087E8B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#066875] disabled:cursor-not-allowed disabled:bg-[#AAB6C0]"
          >
            <span>{t.inspection.continueBtn}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {partImage && (
          <p className="mt-2 text-xs text-[#647586] font-mono tabular-nums">
            {partImage.fileName} · {formatBytes(partImage.fileSizeBytes)} ·{' '}
            {partImage.source === 'camera' ? 'Camera capture' : 'Uploaded image'}
          </p>
        )}
      </div>
    </motion.section>
  );
};
