/** /person/:id — the person's profile, and their edit form once Edit is pressed. */
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { UserX } from 'lucide-react';
import { EvidenceDetails } from '../components/personEditor/EvidenceDetails.jsx';
import PersonEditForm from '../components/personEditor/PersonEditForm.jsx';
import { PersonProfile, usePersonProfile } from '../components/profile/PersonProfile.jsx';
import { RecordActions } from '../components/profile/RecordActions.jsx';
import { useProfilePage } from '../components/profile/useProfilePage.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useMyRelatives } from '../lib/kinship/useMyRelatives.js';
import { isRecordLocked } from '../lib/recordLock.js';

export default function PersonEditor() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((n) => n + 1);
  const profile = usePersonProfile(id, version);
  const { relationOf } = useMyRelatives();
  const { setActivePerson } = useActivePerson();
  const path = `/person/${encodeURIComponent(id)}`;
  const locked = Boolean(profile) && isRecordLocked(profile.record);
  const { mode, finishRef } = useProfilePage({ id, path, locked, onSaved: reload });

  // Tree, charts and lists open on the person last looked at.
  useEffect(() => { if (profile) setActivePerson(id); }, [id, profile, setActivePerson]);

  if (profile === undefined) return <p className="p-10 text-muted-foreground">{t('common.loading')}</p>;
  if (!profile) {
    return <EmptyState icon={UserX} title={t('editor.person.notFound')} action={{ label: t('nav.persons'), to: '/persons' }} />;
  }
  if (mode.editing) return <PersonEditForm key={id} id={id} mode={mode} finishRef={finishRef} />;
  return (
    <div className="h-full overflow-auto">
      <PersonProfile
        profile={profile}
        relation={relationOf(id)?.label}
        actions={<RecordActions record={profile.record} locked={locked} mode={mode} personId={id} onChanged={reload} />}
        editPath={locked ? null : (section) => `${path}?edit=${section}`}
        footer={<EvidenceDetails personId={id} />}
      />
    </div>
  );
}
