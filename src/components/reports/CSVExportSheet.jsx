import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

export function CSVExportSheet({ onExport, onCancel }) {
  const { t } = useTranslation();
  const [options, setOptions] = useState({ delimiter: ',', newline: '\n', includeHeader: true });
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return (
    <Sheet
      title={t('reports.csv.title')}
      ariaLabel={t('reports.csv.title')}
      maxWidth="max-w-sm"
      align="center"
      footer={(
        <>
          <Button ref={firstRef} size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={() => onExport(options)}>{t('reports.export')}</Button>
        </>
      )}
    >
      {[
        ['delimiter', t('reports.csv.delimiter'), [[',', t('reports.csv.comma')], [';', t('reports.csv.semicolon')], ['\t', t('reports.csv.tab')]]],
        ['newline', t('reports.csv.newline'), [['\n', t('reports.csv.lf')], ['\r\n', t('reports.csv.crlf')]]],
      ].map(([key, label, choices]) => (
        <div key={key}>
          <div className="mb-1 text-sm">{label}</div>
          <Select
            value={options[key]}
            onChange={(value) => setOptions((current) => ({ ...current, [key]: value }))}
            ariaLabel={label}
            options={choices.map(([value, text]) => ({ value, label: text }))}
          />
        </div>
      ))}
      <label className="flex min-h-11 items-center gap-2.5 text-sm">
        <input type="checkbox" checked={options.includeHeader} onChange={(event) => setOptions((current) => ({ ...current, includeHeader: event.target.checked }))} />
        {t('reports.csv.includeHeader')}
      </label>
    </Sheet>
  );
}

export default CSVExportSheet;
