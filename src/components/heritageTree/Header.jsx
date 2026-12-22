/** The heritage tree's toolbar: whose tree it is, and what can be done with it. */
import React from 'react';
import { ChartColumn, House, Printer, RotateCw } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { PersonPicker } from '../charts/PersonPicker.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { PopoverDivider, PopoverHeading, PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { exportTreeToPdf } from './exportTree.js';

const THEME_KEYS = ['app', 'classic', 'ink', 'ocean', 'forest', 'monochrome'];

export default function Header({ maxGen, individuals, rootId, onRootChange, theme, onThemeChange, onShowAnalytics, onDefaultPerson, onReload }) {
  const { t } = useTranslation();
  const modal = useModal();
  const exportPdf = () => exportTreeToPdf().catch((error) => {
    console.error('[CloudTreeWeb] heritage tree export failed', error);
    modal.alert(t('charts.exportFailed'));
  });
  return (
    <PageHeader
      title={t('heritageTree.title')}
      summary={t('heritageTree.subtitle', { count: maxGen })}
      actions={(
        <PopoverMenu label={t('heritageTree.moreActions')}>
          {({ close }) => {
            const item = (icon, key, action) => (
              <PopoverItem icon={icon} onClick={() => { close(); action(); }}>{t(`heritageTree.tooltips.${key}`)}</PopoverItem>
            );
            return (
              <>
                {item(ChartColumn, 'analytics', onShowAnalytics)}
                {item(Printer, 'exportPdf', exportPdf)}
                {item(House, 'resetRoot', onDefaultPerson)}
                {item(RotateCw, 'reload', onReload)}
                <PopoverDivider />
                <PopoverHeading>{t('heritageTree.tooltips.theme')}</PopoverHeading>
                {THEME_KEYS.map((key) => (
                  <PopoverItem key={key} checked={theme === key} onClick={() => onThemeChange(key)}>{t(`heritageTree.themes.${key}`)}</PopoverItem>
                ))}
              </>
            );
          }}
        </PopoverMenu>
      )}
    >
      <PersonPicker
        persons={individuals}
        value={rootId || ''}
        onChange={onRootChange}
        className="max-md:max-w-none max-md:flex-1"
        note={(person) => (person.disconnected ? t('heritageTree.notConnected') : null)}
      />
    </PageHeader>
  );
}
