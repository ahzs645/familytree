/** Chart split — saves several smaller charts made from one large tree. */
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Users } from 'lucide-react';
import { BdiText } from '../components/BdiText.jsx';
import { RangeField, SelectOption, TextOption } from '../components/charts/parts/FormFields.jsx';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { createSplitChartDocuments, defaultSplitPerson, previewChartSplit, SPLIT_METHODS, splitChartName } from '../lib/chartSplitWizard.js';
import { findStartPerson, listAllPersons } from '../lib/treeQuery.js';

export default function ChartSplitWizard() {
  const { t } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const { recordName: activeId } = useActivePerson();
  const [persons, setPersons] = useState(null);
  const [previews, setPreviews] = useState([]);
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState(() => ({
    method: 'generation',
    rootPersonId: '',
    startPersonId: '',
    endPersonId: '',
    generations: 6,
    generationsPerChart: 3,
    surnames: '',
    namePrefix: t('chartSplit.prefixDefault'),
  }));

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllPersons(), findStartPerson()]).then(([list, start]) => {
      if (cancelled) return;
      const id = defaultSplitPerson(list, activeId, start?.recordName);
      setPersons(list);
      setOptions((current) => ({ ...current, rootPersonId: id, startPersonId: id, endPersonId: id }));
    });
    return () => { cancelled = true; };
    // Only when the page opens: a person chosen here stays chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!options.rootPersonId) return undefined;
    let cancelled = false;
    previewChartSplit(options).then((result) => { if (!cancelled) setPreviews(result); });
    return () => { cancelled = true; };
    // The names follow the language.
  }, [options, t]);

  const update = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  const create = async () => {
    setSaving(true);
    try {
      await createSplitChartDocuments(options);
      navigate('/saved-charts');
    } catch {
      setSaving(false);
      modal.alert(t('chartSplit.failed'));
    }
  };

  const personField = (key, label) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm">{label}</span>
      <PersonPicker persons={persons} value={options[key]} onChange={update(key)} ariaLabel={label} className="max-w-none" />
    </div>
  );
  const { method } = options;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.chartSplit')} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {persons?.length === 0 ? <EmptyState icon={Users} title={t('chartSplit.noPeople')} /> : null}
        {persons?.length ? (
          <div className="mx-auto max-w-5xl px-4 pb-10 pt-2 md:px-6">
            <p className="mb-4 text-sm text-muted-foreground">{t('chartSplit.intro')}</p>
            <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
              <div className="flex flex-col gap-4 rounded-xl bg-card p-4">
                <SelectOption label={t('chartSplit.method')} value={method} onChange={update('method')} options={SPLIT_METHODS.map((id) => [id, t(`chartSplit.methods.${id}`)])} />
                {method === 'lineage' ? (
                  <>
                    {personField('startPersonId', t('chartSplit.from'))}
                    {personField('endPersonId', t('chartSplit.to'))}
                  </>
                ) : null}
                {method === 'surname' ? (
                  <TextOption label={t('chartSplit.surnames')} hint={t('chartSplit.surnamesHint')} value={options.surnames} onChange={update('surnames')} dir="auto" />
                ) : null}
                {method === 'lineage' || method === 'surname' ? null : personField('rootPersonId', t('chartSplit.person'))}
                <RangeField label={t('chartSplit.generations')} min={1} max={12} value={options.generations} onChange={update('generations')} />
                {method === 'generation' ? (
                  <RangeField label={t('chartSplit.perChart')} min={1} max={6} value={options.generationsPerChart} onChange={update('generationsPerChart')} />
                ) : null}
                <TextOption label={t('chartSplit.prefix')} value={options.namePrefix} onChange={update('namePrefix')} dir="auto" />
                <Button variant="primary" className="max-md:h-11" onClick={create} disabled={saving || previews.length === 0}>{t('chartSplit.create')}</Button>
              </div>
              <section>
                <h2 className="mb-2.5 text-base font-semibold">{t('chartSplit.preview')}</h2>
                {previews.length ? (
                  <ul className="divide-y divide-border rounded-xl bg-card px-4">
                    {previews.map((preview) => (
                      <li key={preview.id} className="py-3">
                        <div className="text-sm"><BdiText>{splitChartName(options.namePrefix, preview.name)}</BdiText></div>
                        <div className="text-xs text-muted-foreground">
                          {t(`charts.chartType.${preview.chartType}`)} · {t('savedCharts.generationCount', { count: preview.generations })}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground">{t(method === 'lineage' ? 'chartSplit.noLineage' : 'chartSplit.none')}</p>
                )}
              </section>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
