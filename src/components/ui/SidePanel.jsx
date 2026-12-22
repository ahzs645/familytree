import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { cn } from '../../lib/utils.js';
import { Button } from './Button.jsx';

/**
 * SidePanel — details or options beside a canvas: a column at the inline end
 * where there is width for one, a bottom sheet over the canvas on a phone. It
 * does not block what is behind it.
 *
 * Put it after the canvas inside a `relative flex` row that fills the page.
 */
export function SidePanel({ title, label, onClose, footer, children, className, bodyClassName }) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside
      aria-label={label || (typeof title === 'string' ? title : undefined)}
      className={cn(
        'z-30 flex min-h-0 flex-col bg-card text-card-foreground print:hidden',
        'absolute inset-x-0 bottom-0 max-h-[62%] rounded-t-2xl shadow-[0_-8px_24px_rgb(0_0_0/0.18)]',
        'wide:static wide:max-h-none wide:w-80 wide:shrink-0 wide:rounded-none wide:shadow-none',
        className,
      )}
    >
      <header className="flex shrink-0 items-start gap-2 px-4 pb-2 pt-3">
        <div className="min-w-0 flex-1 text-base font-semibold">{title}</div>
        {onClose ? (
          <Button variant="ghost" size="icon" className="-me-2 -mt-1 shrink-0 max-md:h-11 max-md:w-11" onClick={onClose} aria-label={t('common.close')}>
            <X size={18} aria-hidden="true" />
          </Button>
        ) : null}
      </header>
      <div className={cn('min-h-0 flex-1 overflow-y-auto px-4 pb-4', bodyClassName)}>{children}</div>
      {footer ? <div className="shrink-0 px-4 py-3">{footer}</div> : null}
    </aside>
  );
}

export default SidePanel;
