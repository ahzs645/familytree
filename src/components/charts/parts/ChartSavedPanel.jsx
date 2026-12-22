/** Saving, opening and sharing: the chart itself, and layouts to reuse. */
import React from 'react';
import { Copy, FilePlus2, Lock, Mail, QrCode, Share2, Trash2 } from 'lucide-react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { BdiText } from '../../BdiText.jsx';
import { Button } from '../../ui/Button.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { Section } from './FormFields.jsx';

const ROW = 'flex min-h-9 min-w-0 flex-1 items-center rounded-md px-2 text-start text-sm hover:bg-accent max-md:min-h-11';

export function ChartSavedPanel({ onClose, library, sharing, document, rootId }) {
  const { t } = useTranslation();
  const { templates, documents } = library;
  const { currentDocumentId, currentDocumentName, isDirty, isReadOnly } = document;
  const status = [isReadOnly && t('chartFile.readOnly'), isDirty && t('chartFile.unsaved')].filter(Boolean).join(' · ');

  return (
    <SidePanel title={t('charts.savedPanel')} onClose={onClose}>
      <Section>
        <div className="text-sm">
          <span className="block truncate font-medium"><BdiText>{currentDocumentName || t('chartFile.untitled')}</BdiText></span>
          {status ? <span className="text-xs text-muted-foreground">{status}</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="max-md:h-11" onClick={library.onSaveDocument} disabled={isReadOnly}>{t('common.save')}</Button>
          {currentDocumentId ? <Button className="max-md:h-11" onClick={library.onSaveAsDocument}><Copy size={15} aria-hidden="true" />{t('chartFile.saveAs')}</Button> : null}
          <Button className="max-md:h-11" onClick={library.onNewChart}><FilePlus2 size={15} aria-hidden="true" />{t('chartFile.newChart')}</Button>
          {isReadOnly ? null : <Button className="max-md:h-11" onClick={library.onFinishEditing}><Lock size={15} aria-hidden="true" />{t('chartFile.finish')}</Button>}
        </div>
      </Section>

      <Section label={t('chartFile.openSaved')}>
        <SavedList items={documents} current={currentDocumentId} empty={t('chartFile.noneSaved')} onOpen={library.onApplyDocument} onDelete={library.onDeleteDocument} />
      </Section>

      <Section label={t('chartFile.share')}>
        <div className="grid grid-cols-2 gap-2">
          <Button className="max-md:h-11" disabled={!rootId} onClick={sharing.onCopyShareLink}><Copy size={15} aria-hidden="true" />{t('chartFile.copyLink')}</Button>
          <Button className="max-md:h-11" disabled={!rootId} onClick={sharing.onShareByEmail}><Mail size={15} aria-hidden="true" />{t('chartFile.email')}</Button>
          <Button className="max-md:h-11" disabled={!rootId} onClick={sharing.onShareChart}><Share2 size={15} aria-hidden="true" />{t('chartFile.shareWith')}</Button>
          <Button className="max-md:h-11" disabled={!rootId} onClick={sharing.onShowShareQr}><QrCode size={15} aria-hidden="true" />{t('chartFile.qr')}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t('chartFile.shareHint')}</p>
      </Section>

      <Section label={t('chartFile.templates')}>
        <SavedList items={templates} onOpen={library.onApplyTemplate} onDelete={library.onDeleteTemplate} />
        <Button className="self-start max-md:h-11" onClick={library.onSaveTemplate}>{t('chartFile.saveTemplate')}</Button>
        <p className="text-xs text-muted-foreground">{t('chartFile.templatesHint')}</p>
      </Section>
    </SidePanel>
  );
}

function SavedList({ items, current, empty, onOpen, onDelete }) {
  const { t } = useTranslation();
  if (!items.length) return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  return (
    <ul className="-mx-2">
      {items.map((item) => (
        <li key={item.id} className="flex items-center">
          <button type="button" className={ROW} aria-current={item.id === current || undefined} onClick={() => onOpen(item.id)}>
            <span className="truncate"><BdiText>{item.name}</BdiText></span>
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground max-md:h-11 max-md:w-11"
            aria-label={t('chartFile.deleteNamed', { name: item.name })}
            onClick={() => onDelete(item.id)}
          >
            <Trash2 size={15} aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
