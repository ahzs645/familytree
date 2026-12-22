import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { loadResearchCompleteness } from '../../lib/researchCompleteness.js';
import { Disclosure } from '../ui/Disclosure.jsx';
import { toneClass } from './uiPrimitives.jsx';

/** How well this person is documented. Scans the tree, so only when opened. */
export function EvidenceDetails({ personId }) {
  const { t } = useTranslation();
  return <Disclosure title={t('editor.person.evidenceSummary')}><Evidence personId={personId} /></Disclosure>;
}

function Evidence({ personId }) {
  const { t, localization } = useTranslation();
  const [row, setRow] = useState(undefined);
  useEffect(() => {
    let cancelled = false;
    loadResearchCompleteness().then(
      (analysis) => { if (!cancelled) setRow(analysis.rowsByPerson.get(personId) || null); },
      () => { if (!cancelled) setRow(null); },
    );
    return () => { cancelled = true; };
  }, [personId]);

  if (row === undefined) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>;
  if (!row) return <p className="text-sm text-muted-foreground">{t('common.noData')}</p>;
  const level = (value) => t(`editor.evidence.level.${value}`, { defaultValue: value });
  const lines = [
    ['sourceState', t(`editor.evidence.state.${row.sourceState}`, { defaultValue: row.sourceState }), row.sourceState],
    ['sourceLinks', formatInteger(row.sourceCount, localization)],
    ['unplacedEvents', formatInteger(row.unplacedEvents, localization), row.unplacedEvents ? 'Weak' : ''],
    ['duplicateRisk', level(row.duplicateRisk), row.duplicateRisk === 'Low' ? '' : 'Weak'],
    ['researchPriority', level(row.researchPriority), row.researchPriority === 'High' ? 'Unsourced' : ''],
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {lines.map(([key, value, tone]) => (
        <div key={key} className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t(`editor.evidence.${key}`)}</dt>
          <dd className={toneClass(tone)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
