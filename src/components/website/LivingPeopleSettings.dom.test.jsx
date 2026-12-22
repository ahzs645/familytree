// @vitest-environment jsdom
import React, { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { normalizeWebsiteOptions } from '../../lib/websiteOptions.js';

vi.mock('../../lib/data/useRecords.js', () => ({ useRecords: () => ({ records: [], loading: false }) }));
vi.mock('../../contexts/LocalizationContext.jsx', async () => {
  const { translate } = await import('../../lib/translate.js');
  const localization = { locale: 'en' };
  return { useTranslation: () => ({ localization, t: (key, params = {}) => translate(key, params, { localization }) }) };
});
const { LivingPeopleSettings } = await import('./LivingPeopleSettings.jsx');
afterEach(cleanup);

const people = [['Aged', '1850'], ['Newborn', String(new Date().getFullYear())], ['Undated', '']]
  .map(([name, birth]) => ({ recordName: name, recordType: 'Person', fields: { cached_birthDate: { value: birth } } }));
const Checks = ({ title, names, label, checked, onChange }) => (
  <fieldset><legend>{title}</legend>{names.map((name) => <label key={name}><input type="checkbox" checked={checked(name)} onChange={(event) => onChange(name, event.target.checked)} />{label(name)}</label>)}</fieldset>
);

let current;
function Page({ saved }) {
  const [options, setOptions] = useState(() => normalizeWebsiteOptions(saved));
  current = options;
  return (
    <LivingPeopleSettings
      options={options}
      persons={people.map((person) => ({ recordName: person.recordName, fullName: person.recordName }))}
      personRecords={people}
      onChange={(patch) => setOptions({ ...options, ...patch })}
      Checks={Checks}
    />
  );
}
const show = (saved = {}) => render(<MemoryRouter><Page saved={saved} /></MemoryRouter>);

it('counts and lists who is taken to be living', () => {
  show();
  expect(screen.getByRole('status').textContent).toBe('2 of 3 people count as living.');
  fireEvent.click(screen.getByRole('button', { name: 'See who' }));
  expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Newborn', 'Undated']);
});

it('adds a detail to the names', () => {
  show();
  fireEvent.click(screen.getByLabelText('Pictures and files'));
  expect(current.livingDetails).toMatchObject({ media: true, dates: false });
});

it('asks once about a website set up to show everything', () => {
  show({ hideLiving: false, livingReviewed: false });
  fireEvent.click(screen.getByRole('button', { name: 'Keep showing everything' }));
  expect(screen.queryByRole('note')).toBeNull();
  expect(current.hideLiving).toBe(false);
  cleanup();
  show({ hideLiving: false, livingReviewed: false });
  fireEvent.click(screen.getByRole('button', { name: 'Show only names' }));
  expect(current).toMatchObject({ hideLiving: true, hideLivingDetailsOnly: true, livingReviewed: true });
});
