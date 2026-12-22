/**
 * /welcome — a new family tree: its name and the person who starts it.
 *
 * startNewTree() saves the tree that is open into the library before it clears
 * anything. Relatives are added afterwards, in the tree itself.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../components/ui/Button.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { ImportDropZone } from '../components/ImportDropZone.jsx';
import { normalizeDateDigits } from '../lib/dateWords.js';
import { generateId } from '../lib/ids.js';
import { createWithChangeLog } from '../lib/recordWrite.js';
import { loadSampleTree } from '../lib/sampleTree.js';
import { saveActiveTree, startNewTree } from '../lib/treeLibrary.js';
import { saveFound } from '../lib/webSearch.js';
import { Gender } from '../models/index.js';

const GENDER_OPTIONS = [
  { value: Gender.Male, labelKey: 'onboarding.genderMale' },
  { value: Gender.Female, labelKey: 'onboarding.genderFemale' },
  { value: Gender.UnknownGender, labelKey: 'onboarding.genderUnspecified' },
  { value: Gender.Intersex, labelKey: 'onboarding.genderIntersex' },
];

export default function Welcome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refresh } = useDatabaseStatus();
  const modal = useModal();

  const [treeName, setTreeName] = useState(() => t('onboarding.defaultTreeName'));
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState(Gender.UnknownGender);
  const [birthYear, setBirthYear] = useState('');
  const [busy, setBusy] = useState(false);

  const canSubmit = Boolean(treeName.trim() && (firstName.trim() || lastName.trim()));

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit || busy) return;
    setBusy(true);
    try {
      await startNewTree(treeName.trim());
      const first = firstName.trim();
      const last = lastName.trim();
      const fullName = `${first} ${last}`.trim();
      const fields = {
        firstName: { value: first, type: 'STRING' },
        lastName: { value: last, type: 'STRING' },
        gender: { value: gender, type: 'NUMBER' },
        cached_fullName: { value: fullName, type: 'STRING' },
        isStartPerson: { value: true, type: 'BOOLEAN' },
      };
      const record = { recordName: generateId('person'), recordType: 'Person', fields };
      await createWithChangeLog(record);
      // Saved as an event too: that is what the person page shows and edits.
      if (birthYear) await saveFound(record.recordName, 'birthDate', birthYear);
      await saveActiveTree();
      await refresh();
      modal.toast(t('onboarding.createdToast'), { kind: 'success' });
      navigate('/tree', { replace: true });
    } catch (err) {
      console.error('[welcome] failed to create tree', err);
      await modal.alert(t('onboarding.error'));
      setBusy(false);
    }
  };

  // ImportDropZone stored the file already, and asked first if a tree is open.
  const onImported = () => navigate('/tree', { replace: true });

  const openSample = async () => {
    setBusy(true);
    try {
      await loadSampleTree(t('home.sampleName'));
      onImported();
    } catch (err) {
      console.error('[welcome] failed to open the sample tree', err);
      await modal.alert(t('onboarding.error'));
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('onboarding.title')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto max-w-xl space-y-4">
          <form onSubmit={onSubmit} className="space-y-4 rounded-xl bg-card p-4">
            <label className="block">
              <span className="mb-1 block text-sm">{t('onboarding.treeNameLabel')}</span>
              <Input dir="auto" value={treeName} onChange={(event) => setTreeName(event.target.value)} required />
            </label>
            <fieldset className="space-y-3">
              <legend className="text-base font-semibold">{t('onboarding.you')}</legend>
              <p className="text-sm text-muted-foreground">{t('onboarding.intro')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm">{t('onboarding.firstNameLabel')}</span>
                  <Input dir="auto" autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm">{t('onboarding.lastNameLabel')}</span>
                  <Input dir="auto" autoComplete="family-name" value={lastName} onChange={(event) => setLastName(event.target.value)} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm">{t('onboarding.genderLabel')}</span>
                  <Select
                    value={String(gender)}
                    onChange={(value) => setGender(Number(value))}
                    ariaLabel={t('onboarding.genderLabel')}
                    options={GENDER_OPTIONS.map((option) => ({ value: String(option.value), label: t(option.labelKey) }))}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm">{t('onboarding.birthYearLabel')}</span>
                  <Input
                    inputMode="numeric"
                    value={birthYear}
                    onChange={(event) => setBirthYear(normalizeDateDigits(event.target.value).replace(/\D/g, '').slice(0, 4))}
                  />
                </label>
              </div>
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="md" disabled={busy} onClick={() => navigate('/')}>{t('common.cancel')}</Button>
              <Button variant="primary" size="md" type="submit" disabled={!canSubmit || busy}>
                {busy ? t('onboarding.creating') : t('onboarding.create')}
              </Button>
            </div>
          </form>

          <section>
            <h2 className="mb-2 text-base font-semibold">{t('onboarding.importTitle')}</h2>
            <ImportDropZone onImported={onImported} />
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="md" disabled={busy} onClick={openSample}>{t('home.loadSample')}</Button>
              <span className="text-sm text-muted-foreground">{t('home.sampleHint')}</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
