import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  Loader2,
  ScanBarcode,
  SwitchCamera,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { normalizeBarcodeValue, playScanBeep } from '../lib/barcodeLookup';

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

interface BarcodeScannerModalProps {
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

const TARGET_FORMATS = [
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'upc_a',
  'upc_e',
  'itf',
  'qr_code',
];

export function BarcodeScannerModal({
  title = 'Skaner kodów kreskowych',
  subtitle = 'Nakieruj aparat na kod EAN na metce',
  onDetected,
  onClose,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hasDetectedRef = useRef(false);

  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'unavailable'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  const soundOnRef = useRef(soundOn);
  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const stopCameraStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const emitCode = useCallback(
    (raw: string) => {
      const cleaned = normalizeBarcodeValue(raw);
      if (!cleaned || hasDetectedRef.current) return;
      hasDetectedRef.current = true;
      if (soundOnRef.current) {
        playScanBeep('success');
      }
      stopCameraStream();
      onDetected(cleaned);
    },
    [onDetected, stopCameraStream]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCameraStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, stopCameraStream]);

  // Start camera & barcode decoder (native BarcodeDetector with @zxing/browser fallback)
  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    let zxingStop: (() => void) | null = null;

    const startScanner = async () => {
      setCameraStatus('starting');
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('unavailable');
        setCameraError(
          'Ta przeglądarka lub urządzenie nie udostępnia aparatu. Na komputerze możesz skanować czytnikiem USB bezpośrednio w polu produktu.'
        );
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            setCameras(allDevices.filter((d) => d.kind === 'videoinput'));
          }
        } catch {
          // ignore
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        await videoEl.play();
        if (cancelled) return;

        setCameraStatus('active');

        // 1. Prefer native hardware-accelerated BarcodeDetector
        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }
        ).BarcodeDetector;

        let detector: NativeBarcodeDetector | null = null;
        if (DetectorCtor) {
          try {
            const supported = DetectorCtor.getSupportedFormats
              ? await DetectorCtor.getSupportedFormats()
              : TARGET_FORMATS;
            const usable = TARGET_FORMATS.filter((f) => supported.includes(f));
            if (usable.length > 0) {
              detector = new DetectorCtor({ formats: usable });
            }
          } catch {
            detector = null;
          }
        }

        if (detector) {
          let lastDetectMs = 0;
          const scanLoop = async (now: number) => {
            if (cancelled || hasDetectedRef.current) return;
            if (now - lastDetectMs >= 90 && videoEl.readyState >= 2) {
              lastDetectMs = now;
              try {
                const hits = await detector!.detect(videoEl);
                if (!cancelled && hits.length > 0 && hits[0].rawValue) {
                  emitCode(hits[0].rawValue);
                  return;
                }
              } catch {
                // Keep scanning
              }
            }
            rafId = window.requestAnimationFrame((t) => void scanLoop(t));
          };
          rafId = window.requestAnimationFrame((t) => void scanLoop(t));
          return;
        }

        // 2. Automatic cross-browser fallback via @zxing/browser
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
          await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        if (cancelled) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.ITF,
          BarcodeFormat.QR_CODE,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 120,
          delayBetweenScanSuccess: 500,
        });

        const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
          if (cancelled || hasDetectedRef.current) return;
          if (result) {
            const text = result.getText();
            if (text) emitCode(text);
          }
        });

        if (cancelled) {
          controls.stop();
        } else {
          zxingStop = () => controls.stop();
        }
      } catch (err) {
        if (cancelled) return;
        stopCameraStream();
        setCameraStatus('unavailable');
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Brak zgody na dostęp do aparatu. Zezwól przeglądarce na aparat w ustawieniach.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'Nie wykryto kamery w tym urządzeniu. Na komputerze czytnik USB wpisuje kod bezpośrednio do pola wyszukiwania.'
              : 'Nie udało się uruchomić aparatu. Sprawdź uprawnienia przeglądarki lub użyj czytnika USB w polu wyszukiwania.';
        setCameraError(msg);
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (zxingStop) {
        try {
          zxingStop();
        } catch {
          // ignore
        }
      }
      stopCameraStream();
    };
  }, [selectedDeviceId, emitCode, stopCameraStream]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return;
    const currentIdx = cameras.findIndex((c) => c.deviceId === selectedDeviceId);
    const nextCam = cameras[(currentIdx + 1) % cameras.length];
    if (nextCam) {
      setSelectedDeviceId(nextCam.deviceId);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        stopCameraStream();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="barcode-scanner-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                {title}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onClose();
            }}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            aria-label="Zamknij skaner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-slate-950 aspect-[4/3] w-full overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${
              cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Viewfinder Frame Overlay */}
          {cameraStatus === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-[82%] h-[46%] rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.48)]">
                <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-lg" />
                <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-lg" />
                <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-lg" />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-lg" />
                <span className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-[2px] bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse" />
              </div>
            </div>
          )}

          {/* Camera Floating Controls */}
          {cameraStatus === 'active' && (
            <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/90 bg-slate-900/70 backdrop-blur-xs px-2.5 py-1 rounded-md">
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                <span>Umieść kod EAN w ramce</span>
              </span>
              <div className="flex items-center gap-1.5">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={() => void handleToggleTorch()}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center backdrop-blur-xs border transition-colors ${
                      torchOn
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900/70 text-white border-white/20 hover:bg-slate-800'
                    }`}
                    title={torchOn ? 'Wyłącz latarkę' : 'Włącz latarkę'}
                    aria-label={torchOn ? 'Wyłącz latarkę' : 'Włącz latarkę'}
                  >
                    {torchOn ? (
                      <FlashlightOff className="w-4 h-4" />
                    ) : (
                      <Flashlight className="w-4 h-4" />
                    )}
                  </button>
                )}
                {cameras.length > 1 && (
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className="w-9 h-9 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-white border border-white/20 flex items-center justify-center backdrop-blur-xs transition-colors"
                    title="Przełącz kamerę"
                    aria-label="Przełącz kamerę"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSoundOn((v) => !v)}
                  className="w-9 h-9 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-white border border-white/20 flex items-center justify-center backdrop-blur-xs transition-colors"
                  title={soundOn ? 'Wycisz dźwięk skanu' : 'Włącz dźwięk skanu'}
                  aria-label={soundOn ? 'Wycisz dźwięk skanu' : 'Włącz dźwięk skanu'}
                >
                  {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {/* Loading State */}
          {cameraStatus === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 p-6 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
              <span className="text-xs font-medium">Uruchamianie aparatu...</span>
            </div>
          )}

          {/* Camera Unavailable / Permission Denied State */}
          {cameraStatus === 'unavailable' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-200 p-6 text-center">
              <div className="w-11 h-11 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400">
                <CameraOff className="w-6 h-6" />
              </div>
              <div className="text-xs font-semibold text-white">Aparat niedostępny</div>
              <p className="text-[11px] text-slate-300 max-w-xs leading-relaxed">
                {cameraError}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
