import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { buildPersonContext } from '../../lib/personContext.js';
import { PopoverDivider, PopoverItem } from '../ui/PopoverMenu.jsx';

/**
 * The relatives that can be added to a person: someone new, or someone already
 * in the tree. A child is offered once for each partner, because it is added to
 * that family.
 */
export function AddRelativeItems({ personId, onAdd }) {
  const { t } = useTranslation();
  const [partners, setPartners] = useState([]);

  useEffect(() => {
    let cancelled = false;
    setPartners([]);
    buildPersonContext(personId, { onScreen: true, includeSelf: true }).then((context) => {
      if (!cancelled) setPartners((context?.families || []).map((family) => family.partner).filter(Boolean));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [personId]);

  const add = (relation, partnerId) => () => onAdd({ relation, anchorId: personId, partnerId });
  const childItems = partners.length
    ? partners.flatMap((partner) => {
      const name = localizeNoName(partner.fullName);
      return [
        <PopoverItem key={`son:${partner.recordName}`} onClick={add('son', partner.recordName)}>{t('interactiveTree.addSonWith', { name })}</PopoverItem>,
        <PopoverItem key={`daughter:${partner.recordName}`} onClick={add('daughter', partner.recordName)}>{t('interactiveTree.addDaughterWith', { name })}</PopoverItem>,
      ];
    })
    : [
      <PopoverItem key="son" onClick={add('son')}>{t('interactiveTree.addSon')}</PopoverItem>,
      <PopoverItem key="daughter" onClick={add('daughter')}>{t('interactiveTree.addDaughter')}</PopoverItem>,
    ];

  return (
    <>
      <PopoverItem onClick={add('father')}>{t('interactiveTree.addFather')}</PopoverItem>
      <PopoverItem onClick={add('mother')}>{t('interactiveTree.addMother')}</PopoverItem>
      <PopoverItem onClick={add('partner')}>{t('interactiveTree.addPartner')}</PopoverItem>
      {childItems}
      <PopoverItem onClick={add('brother')}>{t('interactiveTree.addBrother')}</PopoverItem>
      <PopoverItem onClick={add('sister')}>{t('interactiveTree.addSister')}</PopoverItem>
      <PopoverDivider />
      <PopoverItem onClick={add('existingFather')}>{t('interactiveTree.selectExistingFather')}</PopoverItem>
      <PopoverItem onClick={add('existingMother')}>{t('interactiveTree.selectExistingMother')}</PopoverItem>
      <PopoverItem onClick={add('existingPartner')}>{t('interactiveTree.selectExistingPartner')}</PopoverItem>
      <PopoverItem onClick={add('existingChild')}>{t('interactiveTree.selectExistingChild')}</PopoverItem>
    </>
  );
}

export default AddRelativeItems;
