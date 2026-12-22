import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';

/**
 * What to save it as. Picking a kind of file starts the download.
 *
 *   formats   [{ id, label, hint }]
 *   children  settings that apply to one of them, under the list
 */
export function ExportSheet({ title, formats, onPick, onClose, children }) {
  const { t } = useTranslation();
  return (
    <Sheet
      title={title}
      ariaLabel={title}
      scroll="card"
      bodyClassName="p-2"
      footer={<Button size="md" onClick={onClose}>{t('common.cancel')}</Button>}
    >
      <ul>
        {formats.map((format) => (
          <li key={format.id}>
            <button type="button" onClick={() => onPick(format.id)} className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-start hover:bg-accent">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{format.label}</span>
                {format.hint ? <span className="block text-xs text-muted-foreground">{format.hint}</span> : null}
              </span>
              <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
            </button>
          </li>
        ))}
      </ul>
      {children ? <div className="px-3 py-2">{children}</div> : null}
    </Sheet>
  );
}

export default ExportSheet;
