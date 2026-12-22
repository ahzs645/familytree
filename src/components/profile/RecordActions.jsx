import React, { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Lock, LockOpen, Pencil, TreePine } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { contextualActions } from '../../lib/contextualActions.js';
import { useRecordLock } from '../../lib/useRecordLock.js';
import { Button } from '../ui/Button.jsx';
import { MenuItem, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';

/** Edit, Open in Tree, and everything else the record can be opened in. */
export function RecordActions({ record, locked, mode, personId, familyId, onChanged }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toggleLock = useRecordLock({ record, reload: onChanged });
  const { recordName, recordType } = record;
  const groups = useMemo(
    () => contextualActions({ personId, familyId, recordType, recordId: recordName }),
    [personId, familyId, recordType, recordName],
  );
  return (
    <>
      <Button variant="primary" size="md" onClick={mode.beginEditing} disabled={locked} title={t('editor.mode.shortcut')} className="max-md:min-h-11 max-md:flex-1">
        <Pencil size={16} aria-hidden="true" />
        {t('editor.mode.edit')}
      </Button>
      {personId ? (
        <Button size="md" onClick={() => navigate(`/tree?person=${encodeURIComponent(personId)}`)} className="max-md:min-h-11 max-md:flex-1">
          <TreePine size={16} aria-hidden="true" />
          {t('persons.openTree')}
        </Button>
      ) : null}
      <ToolbarOverflow label={t('contextActions.title')} size="md">
        {({ close }) => (
          <div className="max-h-[60vh] overflow-y-auto">
            <MenuItem icon={locked ? LockOpen : Lock} onClick={() => { close(); toggleLock(); }}>
              {locked ? t('editor.lock.unlockAction') : t('editor.lock.lockAction')}
            </MenuItem>
            {groups.map((group) => (
              <div key={group.id} role="group" aria-label={t(`contextActions.group.${group.id}`)}>
                <p className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground">{t(`contextActions.group.${group.id}`)}</p>
                {group.actions.map((action) => (
                  <MenuItem key={action.id} onClick={() => { close(); navigate(action.href); }}>
                    {t(`contextActions.action.${action.id}`)}
                  </MenuItem>
                ))}
              </div>
            ))}
          </div>
        )}
      </ToolbarOverflow>
    </>
  );
}
