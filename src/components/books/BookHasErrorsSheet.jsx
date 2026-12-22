import React, { useEffect, useRef } from 'react';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';

/**
 * What needs attention in the book before it is exported. Errors stop the
 * export; with warnings only, `onProceedAnyway` exports as it is.
 */
export function BookHasErrorsSheet({ errors = [], warnings = [], onProceedAnyway, onJumpToSection, onClose }) {
  const { t } = useTranslation();
  const closeRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    requestAnimationFrame(() => closeRef.current?.focus());
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      requestAnimationFrame(() => previous?.focus?.());
    };
  }, [onClose]);
  const hasErrors = errors.length > 0;
  const issues = [...errors.map((item) => ({ ...item, error: true })), ...warnings];
  return (
    <Sheet
      title={hasErrors ? t('books.errors.title') : t('books.errors.warningTitle')}
      subtitle={hasErrors ? t('books.errors.fixBeforeExport') : t('books.errors.warningHelp')}
      ariaLabel={hasErrors ? t('books.errors.title') : t('books.errors.warningTitle')}
      bodyClassName="p-2"
      scroll="card"
      footer={(
        <>
          <Button ref={closeRef} size="md" onClick={onClose}>{t('common.close')}</Button>
          {!hasErrors && onProceedAnyway ? <Button variant="primary" size="md" onClick={onProceedAnyway}>{t('books.errors.exportAnyway')}</Button> : null}
        </>
      )}
    >
      <ul>
        {issues.map((item, index) => {
          const Icon = item.error ? CircleAlert : TriangleAlert;
          return (
            // The same message can appear for two sections.
            <li key={`${index}-${item.message}`} className="flex items-center gap-3 px-2 py-1.5 text-sm">
              <Icon size={16} aria-hidden="true" className={item.error ? 'shrink-0 text-destructive-text' : 'shrink-0 text-warning-text'} />
              <span className="min-w-0 flex-1">{item.message}</span>
              {item.sectionIndex >= 0 && onJumpToSection ? (
                <Button size="md" variant="ghost" onClick={() => onJumpToSection(item.sectionIndex)}>{t('books.errors.show')}</Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export default BookHasErrorsSheet;
