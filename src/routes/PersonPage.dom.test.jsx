// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { ActivePersonProvider } from '../contexts/ActivePersonContext.jsx';
import { DatabaseStatusProvider } from '../contexts/DatabaseStatusContext.jsx';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../contexts/ModalContext.jsx';
import { getLocalDatabase } from '../lib/LocalDatabase.js';
import { tree } from '../lib/kinship/testTree.js';
import { loadPersonProfile, sortTimeline } from '../lib/personProfile.js';
import NewPerson from './NewPerson.jsx';
import PersonEditor from './PersonEditor.jsx';

const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });
const text = (value) => ({ value, type: 'STRING' });
const db = () => getLocalDatabase();
const all = async (type) => (await db().query(type, { limit: 1000 })).records;

async function importTree() {
  const records = tree({
    people: { father: 'm', mother: 'f', me: 'm', sister: 'f', wife: 'f', son: 'm' },
    families: [['father', 'mother', ['me', 'sister']], ['me', 'wife', ['son']]],
  });
  records.push(
    { recordName: 'pe-death', recordType: 'PersonEvent', fields: { person: ref('me', 'Person'), conclusionType: ref('Death', 'ConclusionPersonEventType') } },
    { recordName: 'pe-birth', recordType: 'PersonEvent', fields: { person: ref('me', 'Person'), conclusionType: ref('Birth', 'ConclusionPersonEventType'), date: text('1950-02-03') } },
    { recordName: 'note-1', recordType: 'Note', fields: { person: ref('me', 'Person'), text: text('Kept bees.') } },
  );
  await db().importDataset({ records: Object.fromEntries(records.map((record) => [record.recordName, record])) });
}

let where;
function Where() { where = useLocation(); return null; }

function open(path) {
  render(
    <LocalizationProvider>
      <MemoryRouter initialEntries={[path]}>
        <DatabaseStatusProvider>
          <ModalProvider>
            <ActivePersonProvider>
              <Where />
              <Routes>
                <Route path="/person/new" element={<NewPerson />} />
                <Route path="/person/:id" element={<PersonEditor />} />
              </Routes>
            </ActivePersonProvider>
          </ModalProvider>
        </DatabaseStatusProvider>
      </MemoryRouter>
    </LocalizationProvider>,
  );
}

const personLink = (id) => screen.getAllByRole('link').find((link) => link.getAttribute('href') === `/person/${id}`);

beforeEach(async () => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  await importTree();
});
afterEach(cleanup);

describe('loadPersonProfile', () => {
  it('gathers the closest family and what is recorded', async () => {
    const profile = await loadPersonProfile('me');
    expect(profile.parents[0].father.recordName).toBe('father');
    expect(profile.siblings.map((person) => person.recordName)).toEqual(['sister']);
    expect(profile.unions[0].partner.recordName).toBe('wife');
    expect(profile.unions[0].children.map((person) => person.recordName)).toEqual(['son']);
    expect(profile.timeline.map((entry) => entry.id)).toEqual(['pe-birth', 'pe-death']);
    expect(profile.notes[0].text).toBe('Kept bees.');
    expect(await loadPersonProfile('nobody')).toBeNull();
  });

  it('says a private parent is hidden, not missing', async () => {
    const father = await db().getRecord('father');
    await db().saveRecord({ ...father, fields: { ...father.fields, isPrivate: { value: 1, type: 'INT64' } } });
    const [parents] = (await loadPersonProfile('me')).parents;
    expect(parents).toMatchObject({ father: null, fatherHidden: true, motherHidden: false });
  });

  it('puts undated birth first and burial last', () => {
    const entries = ['Burial', 'Residence', 'Birth', 'Death'].map((type) => ({ id: type, type, date: '' }));
    expect(sortTimeline(entries).map((entry) => entry.id)).toEqual(['Birth', 'Residence', 'Death', 'Burial']);
  });
});

describe('/person/:id', () => {
  it('reads as a profile whose relatives are links, and saves an edit', async () => {
    open('/person/me');
    await screen.findByRole('article');
    expect(personLink('father')).toBeTruthy();
    expect(screen.getByText('Kept bees.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('First Name'), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(screen.getByRole('article')).getByRole('heading', { level: 2 }).textContent).toContain('Renamed'));
    expect((await db().getRecord('me')).fields.firstName.value).toBe('Renamed');
  });

  it('opens the form from a link to one of its sections', async () => {
    open('/person/me?edit=facts');
    expect(await screen.findByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('says when the person does not exist', async () => {
    open('/person/nobody');
    expect(await screen.findByText('Person not found.')).toBeTruthy();
  });
});

describe('/person/new', () => {
  it('writes nothing until the form is sent, then links the relative', async () => {
    const before = (await all('Person')).length;
    open('/person/new?relation=daughter&anchor=me');
    const heading = await screen.findByText(/^Daughter of/);
    expect(heading).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Female' }).checked).toBe(true);
    expect((await all('Person')).length).toBe(before);

    fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Huda' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));
    await waitFor(() => expect(where.pathname).not.toBe('/person/new'));
    const id = decodeURIComponent(where.pathname.split('/').pop());
    expect((await db().getRecord(id)).fields.firstName.value).toBe('Huda');
    const { parents } = await loadPersonProfile(id);
    expect(parents[0].father.recordName).toBe('me');
    await screen.findByRole('article');
    expect(personLink('me')).toBeTruthy();
  });
});
