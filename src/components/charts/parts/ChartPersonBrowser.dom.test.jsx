// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChartPersonBrowser } from './ChartPersonBrowser.jsx';

vi.mock('../../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({
    t: (key, params = {}) => ({
      'charts.find': 'Find',
      'charts.groupBy': 'Group by',
      'charts.lastName': 'Last Name',
      'editor.person.field.firstName': 'First Name',
      'charts.birthYear': 'Birth Year',
      'charts.personCount': `${params.count || 0} persons`,
    })[key] || key,
    localization: { locale: 'en', direction: 'ltr' },
  }),
}));

afterEach(cleanup);

describe('ChartPersonBrowser', () => {
  it('opens the chosen person for inspection instead of implicitly rerooting', () => {
    const person = { recordName: 'person-1', fullName: 'Ada Example', birthDate: '1900' };
    const onPick = vi.fn();
    render(
      <ChartPersonBrowser
        persons={[person]}
        rootId="person-2"
        query=""
        onQueryChange={() => {}}
        group="lastName"
        onGroupChange={() => {}}
        onPick={onPick}
        onlyBookmarked={false}
        onOnlyBookmarkedChange={() => {}}
        onClose={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Ada Example/ }));
    expect(onPick).toHaveBeenCalledWith(person);
  });
});
