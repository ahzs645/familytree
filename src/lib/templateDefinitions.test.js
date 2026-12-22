import { describe, expect, it } from 'vitest';
import {
  TEMPLATE_TABS,
  templateFieldsForType,
  templateRecordLabel,
} from './templateDefinitions.js';

describe('templateDefinitions', () => {
  it('exposes source and place relation editors with reference fields', () => {
    expect(TEMPLATE_TABS.map((tab) => tab.id)).toContain('SourceTemplateKeyRelation');
    expect(TEMPLATE_TABS.map((tab) => tab.id)).toContain('PlaceTemplateKeyRelation');

    expect(templateFieldsForType('SourceTemplateKeyRelation')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'template', referenceType: 'SourceTemplate' }),
        expect.objectContaining({ id: 'templateKey', referenceType: 'SourceTemplateKey' }),
        expect.objectContaining({ id: 'longCitationEnabled' }),
        expect.objectContaining({ id: 'shortCitationOrder' }),
      ]),
    );

    expect(templateFieldsForType('PlaceTemplateKeyRelation')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'template', referenceType: 'PlaceTemplate' }),
        expect.objectContaining({ id: 'templateKey', referenceType: 'PlaceTemplateKey' }),
        expect.objectContaining({ id: 'citationMode' }),
        expect.objectContaining({ id: 'citationBracketMode' }),
      ]),
    );
  });

  it('labels template-key relations by template and key references', () => {
    expect(templateRecordLabel({
      recordName: 'rel-1',
      recordType: 'SourceTemplateKeyRelation',
      fields: {
        template: { value: 'source-template-1---SourceTemplate', type: 'REFERENCE' },
        templateKey: { value: 'source-key-1---SourceTemplateKey', type: 'REFERENCE' },
      },
    })).toBe('source-template-1 / source-key-1');
  });

  it('names an unnamed template or key from its MacFamilyTree identifier', () => {
    const label = (recordType, recordName, uniqueID) => templateRecordLabel({ recordType, recordName, fields: { uniqueID: { value: uniqueID } } });
    expect(label('SourceTemplate', 'sourcetemplate-1', 'SourceTemplate_ChurchRecord_Books')).toBe('Church record, books');
    expect(label('SourceTemplate', 'sourcetemplate-2', 'SourceTemplate_USCongressionalRecord_Digital')).toBe('US congressional record, digital');
    expect(label('SourceTemplate', 'sourcetemplate-3', 'SourceTemplate_CDROM')).toBe('CDROM');
    expect(label('SourceTemplateKey', 'sourcetemplatekey-1', 'SourceTemplate_KeyName_MicrofilmRollNumber')).toBe('Microfilm roll number');
    expect(label('ConclusionPersonEventType', 'UniqueID_PersonEvent_Burial', 'UniqueID_PersonEvent_Burial')).toBe('Burial');
    expect(label('ConclusionAdditionalNameType', 'x', 'UniqueID_AdditionalName_SomeNewKind')).toBe('Some New Kind');
  });

  it('keeps a name someone gave it', () => {
    expect(templateRecordLabel({
      recordType: 'SourceTemplate',
      recordName: 'sourcetemplate-9',
      fields: { name: { value: 'Parish books of McTown' }, uniqueID: { value: 'SourceTemplate_ChurchRecord_Books' } },
    })).toBe('Parish books of McTown');
  });

  it('names both ends of a relation when it can look them up', () => {
    const records = new Map([
      ['t1', { recordName: 't1', recordType: 'SourceTemplate', fields: { uniqueID: { value: 'SourceTemplate_Will' } } }],
      ['k1', { recordName: 'k1', recordType: 'SourceTemplateKey', fields: { uniqueID: { value: 'SourceTemplate_KeyName_Court' } } }],
    ]);
    expect(templateRecordLabel({
      recordName: 'rel-2',
      recordType: 'SourceTemplateKeyRelation',
      fields: { template: { value: 't1---SourceTemplate' }, templateKey: { value: 'k1---SourceTemplateKey' } },
    }, records)).toBe('Will / Court');
  });
});
