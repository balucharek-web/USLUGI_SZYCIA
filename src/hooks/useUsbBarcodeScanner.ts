import { useEffect, useRef } from 'react';
import { normalizeBarcodeValue } from '../lib/barcodeLookup';

interface UseUsbBarcodeScannerOptions {
  /** Whether the global USB/Bluetooth HID keyboard scanner listener is active */
  enabled: boolean;
  /** Minimum characters required to treat a rapid keystroke burst as a barcode scan */
  minLength?: number;
  /** Max milliseconds between consecutive characters from a hardware scanner */
  maxInterKeyMs?: number;
  /** Callback fired with the scanned barcode value */
  onScan: (code: string) => void;
}

function isEditableElement(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
  return el.isContentEditable;
}

/**
 * Listens globally for hardware USB / Bluetooth HID barcode scanners (keyboard-wedge mode).
 *
 * Hardware scanners emit 6–24 characters in rapid succession (< 65ms per character) followed by
 * Enter (or Tab). Works automatically without focusing any specific field, AND detects accidental
 * rapid scans while a search or numeric field has focus so the scan still routes cleanly.
 */
export function useUsbBarcodeScanner({
  enabled,
  minLength = 6,
  maxInterKeyMs = 65,
  onScan,
}: UseUsbBarcodeScannerOptions): void {
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let firstKeyTime = 0;
    let capturedInput: HTMLInputElement | HTMLTextAreaElement | null = null;
    let valueBeforeBurst = '';
    let resetTimer: number | null = null;

    const clearBuffer = () => {
      buffer = '';
      lastKeyTime = 0;
      firstKeyTime = 0;
      capturedInput = null;
      valueBeforeBurst = '';
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = performance.now();
      const target = e.target;
      const inEditable = isEditableElement(target);

      // Ignore inputs explicitly opting out or product search inputs that accept direct USB typing + Enter
      if (
        target instanceof HTMLElement &&
        (target.getAttribute('type') === 'password' ||
          target.dataset.usbScannerIgnore === 'true' ||
          target.dataset.usbDirect === 'true')
      ) {
        clearBuffer();
        return;
      }

      // Scanner terminator key (Enter or Tab after a rapid burst)
      if (e.key === 'Enter' || e.key === 'Tab') {
        const elapsed = now - firstKeyTime;
        const avgPerChar = buffer.length > 1 ? elapsed / (buffer.length - 1) : 999;
        const isRapidBurst =
          buffer.length >= minLength &&
          now - lastKeyTime <= maxInterKeyMs * 2 &&
          avgPerChar <= maxInterKeyMs;

        if (isRapidBurst) {
          const code = normalizeBarcodeValue(buffer);
          const prevEl = capturedInput;
          const prevVal = valueBeforeBurst;
          clearBuffer();

          if (code.length >= minLength) {
            e.preventDefault();
            e.stopPropagation();

            // If focus happened to be inside a numeric/text input, restore its pre-scan value
            // so e.g. "250 cm" isn't corrupted with a 13-digit EAN barcode
            if (prevEl && (prevEl instanceof HTMLInputElement || prevEl instanceof HTMLTextAreaElement)) {
              const nativeSetter = Object.getOwnPropertyDescriptor(
                prevEl instanceof HTMLInputElement
                  ? HTMLInputElement.prototype
                  : HTMLTextAreaElement.prototype,
                'value'
              )?.set;
              if (nativeSetter) {
                nativeSetter.call(prevEl, prevVal);
                prevEl.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }

            onScanRef.current(code);
          }
        } else {
          clearBuffer();
        }
        return;
      }

      // Only collect printable single characters (digits, letters, -, _)
      if (e.key.length !== 1) return;
      if (!/^[a-zA-Z0-9_-]$/.test(e.key)) {
        clearBuffer();
        return;
      }

      // Start fresh buffer if pause between keys is too long (human typing)
      if (buffer.length > 0 && now - lastKeyTime > maxInterKeyMs) {
        clearBuffer();
      }

      if (buffer.length === 0) {
        firstKeyTime = now;
        if (inEditable) {
          capturedInput = target;
          valueBeforeBurst = target.value;
        }
      }

      buffer += e.key;
      lastKeyTime = now;

      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(clearBuffer, maxInterKeyMs * 3);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      clearBuffer();
    };
  }, [enabled, minLength, maxInterKeyMs]);
}
