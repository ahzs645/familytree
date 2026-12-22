/**
 * What a GEDCOM import could not read: lines, tags and dates that were skipped
 * or guessed. Counterpart of MacFamilyTree's import issues sheet.
 */
import React, { useMemo, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger, formatList } from '../lib/i18n.js';
import { Button } from './ui/Button.jsx';
import { SegmentedButtons } from './ui/SegmentedButtons.jsx';
import { Sheet } from './ui/Sheet.jsx';

const COUNT_KEYS = ['INDI', 'FAM', 'SOUR', 'NOTE', 'OBJE', 'unsupportedEvents', 'customTags'];
const LIST_LIMIT = 500;

export function GedcomImportReviewSheet({ result, onClose }) {
  const { t, localization } = useTranslation();
  const { errors, warnings } = useMemo(() => {
    const all = Array.isArray(result?.issues) ? result.issues : [];
    return {
      errors: all.filter((item) => item.severity === 'error'),
      warnings: all.filter((item) => item.severity !== 'error'),
    };
  }, [result]);
  const [tab, setTab] = useState(errors.length ? 'errors' : 'warnings');
  if (!result) return null;

  const num = (value) => formatInteger(value, localization);
  const counts = result.counts || {};
  const items = tab === 'errors' ? errors : warnings;
  const title = t('import.review.title');

  return (
    <Sheet
      title={title}
      ariaLabel={title}
      subtitle={t('import.review.subtitle', { count: result.total || 0, formatted: num(result.total || 0) })}
      align="center"
      maxWidth="max-w-2xl"
      scroll="body"
      footer={<Button variant="primary" size="md" onClick={onClose}>{t('import.review.continue')}</Button>}
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm wide:grid-cols-3">
        {COUNT_KEYS.filter((key) => counts[key]).map((key) => (
          <div key={key} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t(`import.review.counts.${key}`)}</dt>
            <dd className="tabular-nums">{num(counts[key])}</dd>
          </div>
        ))}
      </dl>
      {errors.length && warnings.length ? (
        <SegmentedButtons
          value={tab}
          onChange={setTab}
          ariaLabel={title}
          options={[
            { value: 'errors', label: t('import.review.errors', { formatted: num(errors.length) }) },
            { value: 'warnings', label: t('import.review.warnings', { formatted: num(warnings.length) }) },
          ]}
        />
      ) : null}
      {items.length ? (
        <ul className="divide-y divide-border text-sm">
          {items.slice(0, LIST_LIMIT).map((issue, index) => (
            <li key={index} className="py-2">
              <span className="block">{issueText(issue, t, localization)}</span>
              {issue.line ? (
                <span className="text-xs text-muted-foreground">{t('import.review.line', { line: num(issue.line) })}</span>
              ) : null}
            </li>
          ))}
          {items.length > LIST_LIMIT ? (
            <li className="py-2 text-muted-foreground">{t('import.review.more', { formatted: num(items.length - LIST_LIMIT) })}</li>
          ) : null}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{t('import.review.clean')}</p>}
    </Sheet>
  );
}

/** The analyzer writes English; its `code` is what gets translated. */
export function issueText(issue, t, localization) {
  const refs = formatList((issue.refs || []).slice(0, 8), localization, 'unit');
  return t(`import.issue.${issue.code}`, { refs, defaultValue: issue.message });
}

export default GedcomImportReviewSheet;
