import React, { useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';

const POLICY_LINKS = {
  memories: 'https://www.familysearch.org/legal/terms',
  ordinances: 'https://www.familysearch.org/legal/privacy',
};

export function FamilySearchPolicySheet({ policy, onAccept, onDecline }) {
  const { t } = useTranslation();
  const [acknowledged, setAcknowledged] = useState(false);
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onDecline);

  const prefix = `familySearch.policy.${policy}`;
  return (
    <Sheet
      dialogRef={dialogRef}
      title={t(`${prefix}.title`)}
      ariaLabel={t(`${prefix}.title`)}
      maxWidth="max-w-xl"
      align="center"
      footer={(
        <>
          <Button size="md" onClick={onDecline}>{t('familySearch.policy.decline')}</Button>
          <Button variant="primary" size="md" disabled={!acknowledged} onClick={onAccept}>{t('familySearch.policy.accept')}</Button>
        </>
      )}
    >
      <p className="text-sm leading-relaxed">{t(`${prefix}.summary`)}</p>
      <a className="inline-flex min-h-11 items-center text-sm text-interactive underline" href={POLICY_LINKS[policy]} target="_blank" rel="noopener noreferrer">
        {t(`${prefix}.link`)}
      </a>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(event) => setAcknowledged(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <span>{t('familySearch.policy.acknowledge')}</span>
      </label>
    </Sheet>
  );
}

export default FamilySearchPolicySheet;
