import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * What a modal sheet owes a keyboard user: focus moves in, Tab stays in,
 * Escape leaves, and focus goes back to where it was.
 */
export function useSheetBehavior(dialogRef, onCancel) {
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const opener = document.activeElement;
    const focusable = () => [...dialog.querySelectorAll(FOCUSABLE)];
    if (!dialog.contains(document.activeElement)) (dialog.querySelector('[data-autofocus]') || focusable()[0])?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        // An open dropdown inside the sheet takes this Escape for itself.
        if (event.target.getAttribute?.('aria-expanded') === 'true') return;
        event.preventDefault();
        event.stopPropagation();
        cancelRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = focusable();
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    dialog.addEventListener('keydown', onKeyDown);
    return () => {
      dialog.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus?.();
    };
  }, [dialogRef]);
}
