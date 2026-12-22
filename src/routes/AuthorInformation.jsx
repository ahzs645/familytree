/**
 * Who made the tree and how to reach them. Reports, books, websites and
 * exports print this.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { PaneCard, PaneField, PaneGrid } from '../components/editors/RecordPane.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { getAuthorInfo, saveAuthorInfo } from '../lib/authorInfo.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { readField } from '../lib/schema.js';

const AUTHOR_FIELDS = [['authorName'], ['organization'], ['email', 'email'], ['phone', 'tel'], ['website', 'url']];
const ADDRESS_FIELDS = [['address1'], ['address2'], ['city'], ['region'], ['postalCode'], ['country']];
const LEFT_TO_RIGHT = new Set(['email', 'tel', 'url']);

export default function AuthorInformation() {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(null);
  const [values, setValues] = useState(null);
  const { records: media } = useRecords('MediaPicture');
  const iconUrl = usePictureUrl(values?.iconMediaRecordName);

  useEffect(() => {
    let cancelled = false;
    getAuthorInfo().then((info) => {
      if (cancelled) return;
      setSaved(info);
      setValues(info);
    });
    return () => { cancelled = true; };
  }, []);

  const pictures = useMemo(() => [
    { value: '', label: t('authorInfo.noPicture') },
    ...media.map((record) => ({ value: record.recordName, label: readField(record, ['title', 'caption', 'filename'], '') || t('recordPane.unnamed') })),
  ], [media, t]);

  if (!values) return <div className="p-10 text-muted-foreground">{t('common.loading')}</div>;

  const dirty = Object.keys(values).some((key) => (values[key] || '') !== (saved[key] || ''));
  const set = (key) => (value) => setValues((current) => ({ ...current, [key]: value }));
  const save = async () => {
    const next = await saveAuthorInfo(values);
    setSaved(next);
    setValues(next);
  };
  const field = ([key, type = 'text']) => (
    <PaneField key={key} label={t(`authorInfo.${key}`)}>
      <Input type={type} dir={LEFT_TO_RIGHT.has(type) ? 'ltr' : 'auto'} value={values[key] || ''} onChange={(event) => set(key)(event.target.value)} />
    </PaneField>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.author')}
        summary={t(dirty ? 'editor.unsavedChanges' : 'editor.allChangesSaved')}
        actions={<Button variant="primary" size="md" onClick={save} disabled={!dirty} className="max-md:min-h-11">{t('common.save')}</Button>}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex max-w-3xl flex-col gap-4 px-4 pb-8 pt-1 md:px-6">
          <p className="max-w-prose text-sm text-muted-foreground">{t('authorInfo.intro')}</p>
          <PaneCard title={t('authorInfo.author')}>
            <PaneGrid>{AUTHOR_FIELDS.map(field)}</PaneGrid>
          </PaneCard>
          <PaneCard title={t('authorInfo.address')}>
            <PaneGrid>{ADDRESS_FIELDS.map(field)}</PaneGrid>
          </PaneCard>
          <PaneCard title={t('authorInfo.tree')}>
            <PaneGrid>
              {[['treeName'], ['subtitle'], ['copyright']].map(field)}
              <PaneField label={t('authorInfo.picture')}>
                <Select className="w-full" ariaLabel={t('authorInfo.picture')} value={values.iconMediaRecordName || ''} onChange={set('iconMediaRecordName')} options={pictures} />
              </PaneField>
            </PaneGrid>
            {iconUrl ? <img src={iconUrl} alt="" className="h-16 w-16 rounded-lg object-cover" /> : null}
          </PaneCard>
          <PaneCard title={t('editor.person.notes')}>
            <Textarea dir="auto" rows={5} value={values.notes || ''} onChange={(event) => set('notes')(event.target.value)} aria-label={t('editor.person.notes')} />
          </PaneCard>
        </div>
      </div>
    </div>
  );
}

function usePictureUrl(recordName) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!recordName) { setUrl(''); return undefined; }
    let cancelled = false;
    (async () => {
      const data = getAppDataClient();
      const picture = await data.records.get(recordName);
      const [assetId] = picture?.fields?.assetIds?.value || [];
      const asset = (assetId ? await data.assets.get(assetId) : null) || (await data.assets.listForRecord(recordName) || [])[0];
      return asset?.dataBase64 ? `data:${asset.mimeType || 'image/png'};base64,${asset.dataBase64}` : '';
    })().catch(() => '').then((next) => { if (!cancelled) setUrl(next); });
    return () => { cancelled = true; };
  }, [recordName]);
  return url;
}
