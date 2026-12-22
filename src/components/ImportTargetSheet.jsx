import React, { useEffect, useId, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { IMPORT_TARGET } from '../lib/treeImport.js';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { Sheet } from './ui/Sheet.jsx';
import { Button } from './ui/Button.jsx';
import { Input } from './ui/Input.jsx';

/**
 * Asked before every import while a tree is open: where should this file go?
 *
 * "Add as a new tree" is preselected because it is the only answer that cannot
 * lose anything. Replacing is confirmed again by the caller.
 *
 *   openTree       { name, recordCount } of the tree that is open now
 *   suggestedName  the tree name in the file, or the file's own name
 *   recordCount    how many records were read from the file
 *   onChoose({ target, name }) / onCancel()
 */
export function ImportTargetSheet({ openTree, sourceName, suggestedName = '', recordCount = 0, onChoose, onCancel }) {
  const { t, localization } = useTranslation();
  const [target, setTarget] = useState(IMPORT_TARGET.NEW);
  const [name, setName] = useState(suggestedName);
  const groupName = useId();
  const openName = openTree?.name || t('home.untitledTree');

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const options = [
    {
      id: IMPORT_TARGET.NEW,
      label: t('import.target.new'),
      hint: t('import.target.newHint', { tree: openName }),
    },
    {
      id: IMPORT_TARGET.MERGE,
      label: t('import.target.merge', { tree: openName }),
      hint: t('import.target.mergeHint'),
    },
    {
      id: IMPORT_TARGET.REPLACE,
      label: t('import.target.replace', { tree: openName }),
      hint: t('import.target.replaceHint', {
        count: openTree?.recordCount || 0,
        formatted: formatInteger(openTree?.recordCount || 0, localization),
      }),
    },
  ];
  const actionLabel = {
    [IMPORT_TARGET.NEW]: t('import.target.newAction'),
    [IMPORT_TARGET.MERGE]: t('import.target.mergeAction'),
    [IMPORT_TARGET.REPLACE]: t('import.target.replaceAction'),
  }[target];

  const submit = (event) => {
    event.preventDefault();
    onChoose({ target, name: name.trim() });
  };

  return (
    <Sheet
      title={t('import.target.title')}
      subtitle={(
        <span dir="auto">
          {t('import.target.subtitle', {
            file: sourceName,
            count: recordCount,
            formatted: formatInteger(recordCount, localization),
          })}
        </span>
      )}
      ariaLabel={t('import.target.title')}
      align="center"
      maxWidth="max-w-md"
      scroll="card"
      maxHeight="max-h-[calc(100dvh-2rem)]"
      footer={(
        <>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button
            size="md"
            variant={target === IMPORT_TARGET.REPLACE ? 'destructive' : 'primary'}
            type="submit"
            form={`${groupName}-form`}
          >
            {actionLabel}
          </Button>
        </>
      )}
    >
      <form id={`${groupName}-form`} onSubmit={submit} className="space-y-2">
        <fieldset className="space-y-1">
          <legend className="sr-only">{t('import.target.title')}</legend>
          {options.map((option) => (
            <label
              key={option.id}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5',
                target === option.id ? 'bg-selected' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={option.id}
                checked={target === option.id}
                onChange={() => setTarget(option.id)}
                className="mt-1 shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium" dir="auto">{option.label}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground" dir="auto">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {target === IMPORT_TARGET.NEW ? (
          <label className="block px-3 pt-1">
            <span className="mb-1 block text-xs text-muted-foreground">{t('import.target.nameLabel')}</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} dir="auto" />
          </label>
        ) : null}
      </form>
    </Sheet>
  );
}

export default ImportTargetSheet;
