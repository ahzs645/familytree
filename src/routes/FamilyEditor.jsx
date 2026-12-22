/** /family/:id — the family's profile, and its edit form once Edit is pressed. */
import React, { useState } from 'react';
import { useParams } from 'react-router';
import { Users } from 'lucide-react';
import FamilyEditForm from '../components/editors/FamilyEditForm.jsx';
import { FamilyProfile, useFamilyProfile } from '../components/profile/FamilyProfile.jsx';
import { RecordActions } from '../components/profile/RecordActions.jsx';
import { useProfilePage } from '../components/profile/useProfilePage.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { isRecordLocked } from '../lib/recordLock.js';

export default function FamilyEditor() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((n) => n + 1);
  const profile = useFamilyProfile(id, version);
  const path = `/family/${encodeURIComponent(id)}`;
  const locked = Boolean(profile) && isRecordLocked(profile.record);
  const { mode, finishRef } = useProfilePage({ id, path, locked, onSaved: reload });

  if (profile === undefined) return <p className="p-10 text-muted-foreground">{t('common.loading')}</p>;
  if (!profile) {
    return <EmptyState icon={Users} title={t('editor.family.notFound')} action={{ label: t('nav.families'), to: '/families' }} />;
  }
  if (mode.editing) return <FamilyEditForm key={id} id={id} mode={mode} finishRef={finishRef} />;
  const partner = profile.man.person || profile.woman.person;
  return (
    <div className="h-full overflow-auto">
      <FamilyProfile
        profile={profile}
        actions={<RecordActions record={profile.record} locked={locked} mode={mode} personId={partner?.recordName} familyId={id} onChanged={reload} />}
        editPath={locked ? null : (section) => `${path}?edit=${section}`}
      />
    </div>
  );
}
