/**
 * Two records side by side. Where they differ, the reader picks the value to
 * keep; everything linked to either of them stays.
 */
import React, { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { deepLinkForRecord } from '../../lib/deepLinks.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { fieldName, fieldValueText, recordTitle, recordTypeName } from '../../lib/recordText.js';
import { cn } from '../../lib/utils.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';
import { comparedFields, defaultChoices, mergedFields } from './pairs.js';

const DATES = { Person: ['cached_birthDate', 'cached_deathDate'], Family: ['cached_marriageDate'] };

export function MergePair({ pair, relatives, position, onMerge, onDifferent, onPrevious, onNext }) {
  const { t, localization } = useTranslation();
  const { a, b, reasons } = pair;
  const rows = useMemo(() => comparedFields(a, b), [a, b]);
  const [choices, setChoices] = useState(() => defaultChoices(rows));
  const [busy, setBusy] = useState(false);
  const group = useId();

  const title = (record) => recordTitle(record, { people: relatives.people, t }) || recordTypeName(t, record.recordType);
  const text = (name, value) => fieldValueText(t, name, value, relatives.people);
  const names = (people) => people.map((person) => recordTitle(person, { t })).join(t('duplicatesPage.listSeparator'));

  // Kept from both, so there is nothing to choose; shown to tell them apart.
  const around = [
    ...(DATES[a.recordType] || []).map((field) => [
      fieldName(t, field),
      ...[a, b].map((record) => formatEventDate(record.fields?.[field]?.value, localization)),
    ]),
    ...(['Person', 'Family'].includes(a.recordType) ? ['parents', 'partners', 'children'] : []).map((relation) => [
      t(`duplicatesPage.${relation}`),
      ...[a, b].map((record) => names(relatives[relation](record.recordName))),
    ]),
  ].filter(([, left, right]) => left || right);

  const act = async (work) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-6 pt-1 md:px-6">
        <div className="mx-auto max-w-3xl rounded-xl bg-card p-4">
          {reasons.length ? (
            <p className="text-sm text-muted-foreground">
              {reasons.map((reason) => t(`duplicatesPage.reason.${reason}`, { defaultValue: reason })).join(' · ')}
            </p>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-x-3">
            {[a, b].map((record) => (
              <h2 key={record.recordName} className="min-w-0 text-base font-semibold">
                <Link to={deepLinkForRecord(record.recordType, record.recordName, record) || '#'} className="block break-words hover:underline">
                  <bdi>{title(record)}</bdi>
                </Link>
              </h2>
            ))}
          </div>

          {around.length ? (
            <dl className="mt-3 divide-y divide-border border-y border-border">
              {around.map(([label, left, right]) => (
                <div key={label} className="grid grid-cols-2 gap-x-3 py-2">
                  <dt className="col-span-2 text-xs text-muted-foreground">{label}</dt>
                  {[left, right].map((value, side) => (
                    <dd key={side} className="min-w-0 break-words text-sm">
                      {value ? <bdi>{value}</bdi> : <span className="text-muted-foreground">{t('duplicatesPage.nothing')}</span>}
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
          ) : null}

          {rows.some((row) => !row.same) ? (
            <div className="mt-4 space-y-3">
              <h3 className="text-sm font-medium">{t('duplicatesPage.choose')}</h3>
              {rows.filter((row) => !row.same).map((row) => (
                <fieldset key={row.name}>
                  <legend className="mb-1 text-xs text-muted-foreground">{fieldName(t, row.name)}</legend>
                  <div className="grid grid-cols-2 gap-x-3">
                    {['a', 'b'].map((side) => {
                      const value = text(row.name, row[side]);
                      const chosen = choices[row.name] === side;
                      return (
                        <label
                          key={side}
                          className={cn('flex min-h-11 cursor-pointer items-start gap-2 rounded-md px-3 py-2.5 text-sm', chosen ? 'bg-selected' : 'bg-secondary hover:bg-accent')}
                        >
                          <input
                            type="radio"
                            name={`${group}-${row.name}`}
                            checked={chosen}
                            onChange={() => setChoices((now) => ({ ...now, [row.name]: side }))}
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {value ? <bdi>{value}</bdi> : <span className="text-muted-foreground">{t('duplicatesPage.leaveEmpty')}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          ) : null}

          {rows.some((row) => row.same) ? (
            <div className="mt-4">
              <h3 className="text-sm font-medium">{t('duplicatesPage.same')}</h3>
              <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                {rows.filter((row) => row.same).map((row) => (
                  <React.Fragment key={row.name}>
                    <dt className="text-muted-foreground">{fieldName(t, row.name)}</dt>
                    <dd className="min-w-0 break-words"><bdi>{text(row.name, row.a ?? row.b)}</bdi></dd>
                  </React.Fragment>
                ))}
              </dl>
            </div>
          ) : null}
          <p className="mt-4 text-sm text-muted-foreground">{t('duplicatesPage.keepsLinks')}</p>
        </div>
      </div>
      <div className="shrink-0 border-t border-border bg-card px-4 py-2.5 md:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          <Button size="md" variant="ghost" className="w-11 px-0" onClick={onPrevious} disabled={!onPrevious || busy} aria-label={t('duplicatesPage.previous')} title={t('duplicatesPage.previous')}>
            <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">{position}</span>
          <Button size="md" variant="ghost" className="w-11 px-0" onClick={onNext} disabled={!onNext || busy} aria-label={t('duplicatesPage.next')} title={t('duplicatesPage.next')}>
            <ChevronRight size={18} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <Button size="md" className="ms-auto" onClick={() => act(onDifferent)} disabled={busy}>{t('duplicatesPage.different')}</Button>
          <Button size="md" variant="primary" onClick={() => act(() => onMerge(mergedFields(a, b, choices)))} disabled={busy}>
            {t(busy ? 'duplicatesPage.merging' : 'duplicatesPage.mergeAction')}
          </Button>
        </div>
      </div>
    </>
  );
}

export default MergePair;
