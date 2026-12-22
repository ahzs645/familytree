import { describe, expect, it } from 'vitest';
import { noNameLabel } from '../personDisplayName.js';
import { nodeForPerson } from './virtualTreeBuilder.js';

describe('people of the virtual tree', () => {
  it('carry the id of their picture', () => {
    const person = { recordName: 'p1', fields: { firstName: { value: 'Ada' }, lastName: { value: 'Example' }, thumbnailFileIdentifier: { value: 'pic-1' } } };
    expect(nodeForPerson(person, 1, 'descendant')).toMatchObject({ id: 'p1', name: 'Ada Example', photo: 'pic-1', generation: 1 });
  });

  it('without a name read as they do everywhere else', () => {
    expect(nodeForPerson({ recordName: 'p2', fields: {} }, 0, 'root')).toMatchObject({ name: noNameLabel(), photo: null });
  });
});
