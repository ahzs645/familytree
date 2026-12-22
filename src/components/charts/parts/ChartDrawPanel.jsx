/** Text, lines and pictures added on top of a chart, and the selected item. */
import React from 'react';
import {
  AlignCenterVertical, AlignCenterHorizontal, AlignStartHorizontal, AlignStartVertical, BringToFront,
  Image as ImageIcon, Minus, MoveHorizontal, MoveVertical, Redo2, SendToBack, Trash2, Type, Undo2,
} from 'lucide-react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { Button } from '../../ui/Button.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { ChartObjectInspector } from '../ChartObjectInspector.jsx';
import { Section } from './FormFields.jsx';

export function ChartDrawPanel({ onClose, commands, isReadOnly, pageSize, pageOrientation, onAddText, onAddLine, onAddImage, onMoveAway, onUpdateOverlay }) {
  const { t } = useTranslation();
  const { overlays, selectedOverlayId, selectedObject } = commands;
  const page = { paperSize: pageSize, orientation: pageOrientation };
  const act = (key, icon, onClick, enabled = true) => {
    const Icon = icon;
    return (
      <Button key={key} className="justify-start max-md:h-11" disabled={isReadOnly || !enabled} onClick={onClick}>
        {Icon ? <Icon size={15} aria-hidden="true" className="shrink-0" /> : null}
        <span className="truncate">{t(`chartDraw.${key}`)}</span>
      </Button>
    );
  };

  return (
    <SidePanel title={isReadOnly ? t('charts.overlays.readOnlyTitle') : t('charts.drawPanel')} onClose={onClose}>
      <Section label={t('chartDraw.add')}>
        <div className="grid grid-cols-3 gap-2">
          {act('text', Type, onAddText)}
          {act('line', Minus, onAddLine)}
          {act('image', ImageIcon, onAddImage)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {act('undo', Undo2, commands.undo, commands.hasUndo)}
          {act('redo', Redo2, commands.redo, commands.hasRedo)}
          {act('delete', Trash2, commands.removeSelected, Boolean(selectedOverlayId))}
        </div>
      </Section>

      {selectedOverlayId || selectedObject ? (
        <Section label={t('charts.objectInspector.title')}>
          <ChartObjectInspector
            overlays={overlays}
            objectStyles={commands.objectStyles}
            connectionStyles={commands.connectionStyles}
            selectedOverlayId={selectedOverlayId}
            selectedObject={selectedObject}
            onUpdateOverlay={onUpdateOverlay}
            onUpdateObjectStyle={commands.updateObjectStyle}
            onUpdateConnectionStyle={commands.updateConnectionStyle}
          />
        </Section>
      ) : <p className="pb-5 text-sm text-muted-foreground">{t('chartDraw.hint')}</p>}

      {selectedOverlayId ? (
        <Section label={t('chartDraw.arrange')}>
          <div className="grid grid-cols-2 gap-2">
            {act('alignLeft', AlignStartVertical, () => commands.alignHorizontal('left'))}
            {act('alignCenter', AlignCenterVertical, () => commands.alignHorizontal('center'))}
            {act('alignTop', AlignStartHorizontal, () => commands.alignVertical('top'))}
            {act('alignMiddle', AlignCenterHorizontal, () => commands.alignVertical('middle'))}
            {act('front', BringToFront, commands.bringToFront)}
            {act('back', SendToBack, commands.sendToBack)}
            {act('spreadH', MoveHorizontal, () => commands.distributeEvenly('horizontal'))}
            {act('spreadV', MoveVertical, () => commands.distributeEvenly('vertical'))}
          </div>
        </Section>
      ) : null}

      <Section label={t('charts.tab.page')}>
        {overlays.length > 1 ? (
          <div className="grid gap-2">
            {act('spreadPageH', MoveHorizontal, () => commands.distributeBorderToBorder('horizontal', page))}
            {act('spreadPageV', MoveVertical, () => commands.distributeBorderToBorder('vertical', page))}
          </div>
        ) : null}
        <Button className="self-start max-md:h-11" disabled={isReadOnly} onClick={onMoveAway}>{t('charts.overlays.moveAway')}</Button>
        <p className="text-xs text-muted-foreground">{t('charts.overlays.moveAwayHint')}</p>
      </Section>
    </SidePanel>
  );
}
