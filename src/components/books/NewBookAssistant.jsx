import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSISTANT_BOOK_TYPES,
  BOOK_THEME_PRESETS,
  DEFAULT_BOOK_THEME_ID,
  SECTION_KINDS,
  bookFromAssistant,
  buildAssistantSectionPlan,
} from '../../lib/books.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { PersonPicker } from '../charts/PersonPicker.jsx';
import { FamilyPicker } from '../editors/FamilyPickerSheet.jsx';
import { LanguageSelect } from '../LanguageSelect.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';

export function NewBookAssistant({ persons, families = [], initialPersonId, outputLanguage = 'en', onFinish, onCancel }) {
  const { t, localization } = useTranslation();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({
    bookType: 'person',
    title: t('books.defaultTitle'),
    subtitle: '',
    author: '',
    date: '',
    targetPersonId: initialPersonId || persons[0]?.recordName || '',
    targetFamilyId: families[0]?.recordName || '',
    generationsUp: 5,
    generationsDown: 4,
    includeSources: true,
    includeMedia: true,
    includeNotes: true,
    outputLanguage,
    themeId: DEFAULT_BOOK_THEME_ID,
  });
  const focusRef = useRef(null);
  const previousFocusRef = useRef(null);
  // An empty book has nobody to choose and nothing to include yet.
  const steps = draft.bookType === 'empty' ? ['type', 'presentation', 'plan'] : ['type', 'subject', 'scope', 'presentation', 'plan'];
  const current = steps[step];
  const plan = useMemo(() => buildAssistantSectionPlan(draft), [draft]);

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      requestAnimationFrame(() => previousFocusRef.current?.focus?.());
    };
  }, [onCancel]);

  useEffect(() => {
    requestAnimationFrame(() => focusRef.current?.focus?.());
  }, [step]);

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const generationsKey = { ancestor: 'generationsUp', descendant: 'generationsDown' }[draft.bookType];
  const needsPerson = draft.bookType !== 'empty' && draft.bookType !== 'family';
  const needsFamily = draft.bookType === 'family';
  const subjectReady = (!needsPerson || !!draft.targetPersonId) && (!needsFamily || !!draft.targetFamilyId);
  const canContinue = current !== 'subject' || subjectReady;

  const finish = async () => {
    setBusy(true);
    try {
      await onFinish(bookFromAssistant(draft));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={t('books.assistant.title')}
      subtitle={t('books.assistant.stepOf', { current: formatInteger(step + 1, localization), total: formatInteger(steps.length, localization), name: t(`books.assistant.steps.${current}`) })}
      maxWidth="max-w-xl"
      scroll="card"
      maxHeight="max-h-[90vh]"
      bodyClassName="p-4"
      footerClassName="flex items-center justify-between gap-3"
      footer={(
        <>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <div className="flex gap-2">
            {step > 0 && <Button size="md" onClick={() => setStep((value) => value - 1)}>{t('common.back')}</Button>}
            {step < steps.length - 1
              ? <Button variant="primary" size="md" disabled={!canContinue} onClick={() => setStep((value) => value + 1)}>{t('common.next')}</Button>
              : <Button variant="primary" size="md" disabled={busy} onClick={finish}>{busy ? t('books.assistant.creating') : t('books.assistant.create')}</Button>}
          </div>
        </>
      )}
    >
      {current === 'type' && (
        <fieldset>
          <legend className="mb-2 text-sm text-muted-foreground">{t('books.assistant.chooseType')}</legend>
          <div className="space-y-1">
            {ASSISTANT_BOOK_TYPES.map((type, index) => (
              <label key={type.id} className={cn('flex cursor-pointer items-start gap-3 rounded-md px-3 py-2.5', draft.bookType === type.id ? 'bg-selected' : 'hover:bg-accent')}>
                <input ref={index === 0 ? focusRef : undefined} type="radio" name="book-type" value={type.id} checked={draft.bookType === type.id} onChange={() => set('bookType', type.id)} />
                <span><span className="block text-sm font-medium">{t(type.labelKey)}</span><span className="block text-xs text-muted-foreground">{t(`books.assistant.typeDescriptions.${type.id}`)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {current === 'subject' && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t(`books.assistant.subjectHelp.${draft.bookType}`)}</p>
          {needsPerson && <div><div className="mb-1 text-sm">{t('books.config.startPerson')}</div><PersonPicker persons={persons} value={draft.targetPersonId} onChange={(value) => set('targetPersonId', value)} ariaLabel={t('books.config.startPerson')} /></div>}
          {needsFamily && (
            <div className="block text-sm">
              <div className="mb-1">{t('books.config.targetFamily')}</div>
              <FamilyPicker value={draft.targetFamilyId} families={families} persons={persons} ariaLabel={t('books.config.targetFamily')} onChange={(familyId, family) => {
                setDraft((current) => ({ ...current, targetFamilyId: familyId, targetPersonId: family?.primaryPersonRecordName || current.targetPersonId }));
              }} />
            </div>
          )}
        </div>
      )}

      {current === 'scope' && (
        <div className="space-y-4">
          {generationsKey ? (
            <label className="block text-sm">
              {t(`books.assistant.${generationsKey}`)}
              <Input ref={focusRef} className="mt-1 block max-w-28" type="number" min={1} max={12} value={draft[generationsKey]} onChange={(event) => set(generationsKey, Number(event.target.value) || 1)} />
            </label>
          ) : null}
          <fieldset>
            <legend className="text-sm text-muted-foreground">{t('books.config.include')}</legend>
            <div className="grid sm:grid-cols-3">
              <CheckField label={t('books.config.sources')} checked={draft.includeSources} onChange={(value) => set('includeSources', value)} />
              <CheckField label={t('books.config.media')} checked={draft.includeMedia} onChange={(value) => set('includeMedia', value)} />
              <CheckField label={t('books.config.notes')} checked={draft.includeNotes} onChange={(value) => set('includeNotes', value)} />
            </div>
          </fieldset>
        </div>
      )}

      {current === 'presentation' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm">{t('books.config.title')}<Input ref={focusRef} className="mt-1" value={draft.title} onChange={(event) => set('title', event.target.value)} /></label>
            <label className="text-sm">{t('books.config.subtitle')}<Input className="mt-1" value={draft.subtitle} onChange={(event) => set('subtitle', event.target.value)} /></label>
            <label className="text-sm">{t('books.config.author')}<Input className="mt-1" value={draft.author} onChange={(event) => set('author', event.target.value)} /></label>
            <label className="text-sm">{t('books.config.date')}<Input className="mt-1" value={draft.date} onChange={(event) => set('date', event.target.value)} /></label>
            <div><div className="mb-1 text-sm">{t('books.assistant.outputLanguage')}</div><LanguageSelect value={draft.outputLanguage} onChange={(value) => set('outputLanguage', value)} ariaLabel={t('books.assistant.outputLanguage')} align="start" /></div>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm">{t('books.bookTheme')}</legend>
            <div className="grid grid-cols-2 gap-2.5 p-0.5 sm:grid-cols-3">
              {BOOK_THEME_PRESETS.map((theme) => (
                <label key={theme.id} className={cn('flex min-h-11 cursor-pointer items-center rounded-md px-3 ring-1 has-focus-visible:ring-2', draft.themeId === theme.id ? 'ring-2 ring-primary' : 'ring-border')} style={{ background: theme.preview.background, color: theme.preview.foreground }}>
                  <input className="sr-only" type="radio" name="book-theme" value={theme.id} checked={draft.themeId === theme.id} onChange={() => set('themeId', theme.id)} />
                  <span className="flex items-center gap-2 text-sm"><span aria-hidden="true" className="size-3 rounded-full" style={{ background: theme.preview.accent }} />{t(theme.labelKey)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      {current === 'plan' && (
        <div ref={focusRef} tabIndex={-1} className="space-y-4 outline-none">
          <div>
            <div className="text-base font-semibold"><bdi>{draft.title || t('books.defaultTitle')}</bdi></div>
            <div className="text-xs text-muted-foreground">
              {t(ASSISTANT_BOOK_TYPES.find((entry) => entry.id === draft.bookType)?.labelKey)} · {t(BOOK_THEME_PRESETS.find((entry) => entry.id === draft.themeId)?.labelKey)}
            </div>
          </div>
          <ol className="list-decimal space-y-1.5 ps-6 text-sm marker:text-muted-foreground">
            {plan.map((section) => {
              const def = SECTION_KINDS.find((entry) => entry.id === section.kind);
              return (
                <li key={section.kind}>
                  {def ? t(def.labelKey) : section.kind}
                  {section.generations ? (
                    <span className="text-muted-foreground"> · {t('books.assistant.generationCount', { count: section.generations, formatted: formatInteger(section.generations, localization) })}</span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </Sheet>
  );
}

function CheckField({ label, checked, onChange }) {
  return <label className="flex min-h-9 items-center gap-2.5 text-sm max-md:min-h-11"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
}

export default NewBookAssistant;
