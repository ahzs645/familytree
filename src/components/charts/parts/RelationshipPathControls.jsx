/**
 * Options of the relationship chart: which of the connections between the two
 * people is drawn, and what counts as one. Values are the useRelationshipPaths
 * result.
 */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { Button } from '../../ui/Button.jsx';
import { CheckOption, RangeField, SelectOption } from './FormFields.jsx';

export function RelationshipPathControls({
  secondId, setSecondId,
  relationshipPaths: paths, setRelationshipPaths,
  selectedRelationshipPathId, setSelectedRelationshipPathId,
  relationshipBloodlineOnly, setRelationshipBloodlineOnly,
  relationshipExcludeNonBiological, setRelationshipExcludeNonBiological,
  relationshipMaxPaths, setRelationshipMaxPaths,
  relationshipMaxDepth, setRelationshipMaxDepth,
}) {
  const { t, localization } = useTranslation();
  if (!secondId) return <p className="text-sm text-muted-foreground">{t('chartOptions.connection.pickSecond')}</p>;
  return (
    <>
      {paths.length ? (
        <SelectOption
          label={t('chartOptions.connection.path')}
          value={selectedRelationshipPathId || paths[0].id}
          onChange={setSelectedRelationshipPathId}
          options={paths.map((path, index) => [path.id, t('chartOptions.connection.pathName', {
            number: formatInteger(index + 1, localization),
            label: path.label,
            steps: formatInteger(path.steps.length - 1, localization),
          })])}
        />
      ) : <p className="text-sm text-muted-foreground">{t('chartOptions.connection.none')}</p>}
      <CheckOption label={t('chartOptions.connection.bloodline')} checked={relationshipBloodlineOnly} onChange={setRelationshipBloodlineOnly} />
      <CheckOption label={t('chartOptions.connection.fullBlood')} checked={relationshipExcludeNonBiological} onChange={setRelationshipExcludeNonBiological} />
      <RangeField label={t('chartOptions.connection.maxPaths')} value={relationshipMaxPaths} min={1} max={40} onChange={setRelationshipMaxPaths} />
      <RangeField label={t('chartOptions.connection.maxDepth')} value={relationshipMaxDepth} min={2} max={24} onChange={setRelationshipMaxDepth} />
      <Button
        className="self-start"
        onClick={() => {
          setSecondId(null);
          setRelationshipPaths([]);
          setSelectedRelationshipPathId(null);
        }}
      >
        {t('chartOptions.connection.clear')}
      </Button>
    </>
  );
}
