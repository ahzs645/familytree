import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_APP_PREFERENCES, getActiveExportDefaults, getActivePrivacyPolicy, getAppPreferences, patchAppPreferences, resetAppPreferences, saveAppPreferences,
} from './appPreferences.js';
import { confirmDelete } from './confirmDelete.js';
import { isPublicRecord, isShownRecord, isVisibleRecord } from './privacy.js';
import { getDefaultPageStyle, normalizePageStyle } from './presentationSettings.js';
import { formatEventDate } from '../utils/formatDate.js';
import { personSummary } from '../models/index.js';

const meta = vi.hoisted(() => new Map());
vi.mock('./data/AppDataClient.js', () => ({
  getAppDataClient: () => ({
    meta: {
      get: async (key) => structuredClone(meta.get(key)),
      set: async (key, value) => { meta.set(key, structuredClone(value)); },
    },
  }),
}));

const field = (value) => ({ value });
const person = (fields) => ({ recordName: 'p1', recordType: 'Person', fields });

beforeEach(async () => {
  meta.clear();
  await resetAppPreferences();
});

describe('saved settings', () => {
  it('keeps every change when several are made at once', async () => {
    await Promise.all([
      patchAppPreferences('general.compactLists', true),
      patchAppPreferences('formats.surnameCase', 'upper'),
      patchAppPreferences('pdf.margin', 72),
    ]);
    const saved = await getAppPreferences();
    expect(saved.general.compactLists).toBe(true);
    expect(saved.formats.surnameCase).toBe('upper');
    expect(saved.pdf.margin).toBe(72);
  });

  it('puts the default back when a stored value is not a choice', async () => {
    const saved = await saveAppPreferences({
      formats: { dateStyle: 'sideways', surnameCase: 'wobbly', vitalDisplay: 7 },
      appearance: { chartTheme: 'neon', reportBackground: 'plaid' },
      importDefaults: { gedcomMode: 'hope' },
    });
    expect(saved.formats).toEqual(DEFAULT_APP_PREFERENCES.formats);
    expect(saved.appearance.chartTheme).toBe('auto');
    expect(saved.appearance.reportBackground).toBe('none');
    expect(saved.importDefaults.gedcomMode).toBe('review');
  });
});

describe('each setting reaches the code it is for', () => {
  const mira = person({ firstName: field('Mira'), lastName: field('Halden'), cached_birthDate: field('1901-02-03') });

  it('name order and surname capitals', async () => {
    await patchAppPreferences('formats.surnameCase', 'upper');
    expect(personSummary(mira).fullName).toBe('Mira HALDEN');
  });

  it('date style', async () => {
    const before = formatEventDate('1901-02-03');
    await patchAppPreferences('formats.dateStyle', 'iso');
    expect(formatEventDate('1901-02-03')).toBe('1901-02-03');
    expect(before).not.toBe('1901-02-03');
  });

  it('page size, direction and margin of a new report, not of one that chose its own', async () => {
    await patchAppPreferences('pdf', { pageSize: 'a4', orientation: 'landscape', margin: 30 });
    expect(getDefaultPageStyle()).toMatchObject({ pageSize: 'a4', orientation: 'landscape', margin: 30 });
    expect(normalizePageStyle({ pageSize: 'legal' })).toMatchObject({ pageSize: 'legal', orientation: 'landscape' });
  });

  it('CSV separator', async () => {
    await patchAppPreferences('exportDefaults.csvSeparator', ';');
    expect(getActiveExportDefaults().csvSeparator).toBe(';');
  });

  it('asking before a delete', async () => {
    const modal = { confirm: vi.fn(async () => false) };
    expect(await confirmDelete(modal, 'Delete it?')).toBe(false);
    expect(modal.confirm).toHaveBeenCalledWith('Delete it?', { destructive: true });
    await patchAppPreferences('general.confirmDeletes', false);
    expect(await confirmDelete(modal, 'Delete it?')).toBe(true);
    expect(modal.confirm).toHaveBeenCalledTimes(1);
  });

  it('living people', async () => {
    const child = person({ cached_birthDate: field(String(new Date().getFullYear() - 5)) });
    expect(isVisibleRecord(child, getActivePrivacyPolicy())).toBe(true);
    await patchAppPreferences('privacy.hideLivingPersons', true);
    expect(isVisibleRecord(child, getActivePrivacyPolicy())).toBe(false);
  });

  it('private people: shown on this screen only, never in charts or files', async () => {
    const hidden = person({ isPrivate: field(true) });
    expect(isShownRecord(hidden)).toBe(false);
    await patchAppPreferences('general.showPrivateRecords', true);
    expect(isShownRecord(hidden)).toBe(true);
    expect(isPublicRecord(hidden)).toBe(false);
    expect(isVisibleRecord(hidden, getActivePrivacyPolicy())).toBe(false);
  });
});
