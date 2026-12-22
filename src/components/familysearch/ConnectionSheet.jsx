import React, { useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import {
  FAMILYSEARCH_ENVIRONMENTS,
  beginFamilySearchPkceAuthorization,
  saveFamilySearchConfig,
} from '../../lib/familySearchApi.js';
import { useSheetBehavior } from '../editors/useSheetBehavior.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { familySearchErrorText } from './errorText.js';

/** Signing in to FamilySearch, or using an access token somebody already has. */
export function ConnectionSheet({ config, message = '', onSaved, onClose }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onClose);
  const [draft, setDraft] = useState(config);
  const [problem, setProblem] = useState(message);
  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  const onSave = async () => {
    try {
      onSaved(await saveFamilySearchConfig(draft));
    } catch (error) {
      setProblem(familySearchErrorText(error, t));
    }
  };
  const onSignIn = async () => {
    try {
      // Saved first: signing in leaves this page and comes back to it.
      await saveFamilySearchConfig(draft);
      window.location.href = (await beginFamilySearchPkceAuthorization(draft)).url;
    } catch (error) {
      setProblem(familySearchErrorText(error, t));
    }
  };
  const input = (key, label, props = {}) => (
    <label className="block">
      <span className="mb-1 block text-sm">{t(`familySearch.connection.${label}`)}</span>
      <Input dir="ltr" autoComplete="off" value={draft[key] || ''} onChange={(event) => change(key, event.target.value)} {...props} />
    </label>
  );

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.connection.title')}
      ariaLabel={t('familySearch.connection.title')}
      scroll="card"
      bodyClassName="space-y-4 p-4"
      footer={(
        <>
          <Button size="md" onClick={onClose}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={onSave}>{t('common.save')}</Button>
        </>
      )}
    >
      {problem ? <p role="alert" className="text-sm text-destructive-text">{problem}</p> : null}
      <p className="text-sm text-muted-foreground">{t('familySearch.connection.intro')}</p>
      <label className="block">
        <span className="mb-1 block text-sm">{t('familySearch.connection.environment')}</span>
        <Select
          value={draft.environment}
          onChange={(value) => change('environment', value)}
          ariaLabel={t('familySearch.connection.environment')}
          options={Object.keys(FAMILYSEARCH_ENVIRONMENTS).map((id) => ({ value: id, label: t(`familySearch.connection.environments.${id}`) }))}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-primary"
          checked={draft.termsConfirmed}
          onChange={(event) => change('termsConfirmed', event.target.checked)}
        />
        {t('familySearch.connection.terms')}
      </label>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t('familySearch.connection.signInTitle')}</h3>
        {input('clientId', 'clientId')}
        {input('redirectUri', 'redirectUri')}
        {input('tokenEndpoint', 'tokenEndpoint', { placeholder: t('familySearch.connection.tokenEndpointHint'), dir: draft.tokenEndpoint ? 'ltr' : undefined })}
        <Button size="md" disabled={!draft.clientId || !draft.redirectUri} onClick={onSignIn}>{t('familySearch.connection.signIn')}</Button>
      </section>

      <section className="space-y-1">
        <h3 className="text-sm font-semibold">{t('familySearch.connection.tokenTitle')}</h3>
        {input('accessToken', 'accessToken', { type: 'password' })}
        <p className="text-xs text-muted-foreground">{t('familySearch.connection.tokenHint')}</p>
      </section>
    </Sheet>
  );
}
