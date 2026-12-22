import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import {
  addSiteTheme,
  getWebsiteOptions,
  moveSiteTheme,
  normalizeContentSections,
  normalizeSiteThemes,
  normalizeWebsiteOptions,
  resolveSiteTheme,
  saveWebsiteOptions,
  setDefaultSiteTheme,
  updateSiteTheme,
} from './websiteOptions.js';
import {
  isUploadMode,
  validatePublishTarget,
} from './publishTargets.js';

describe('website options', () => {
  it('normalizes theme lists while preserving custom order', () => {
    const themes = normalizeSiteThemes([
      { id: 'custom', label: 'Custom', colors: { background: '#111111' } },
      { id: 'archive', label: 'Archive Custom', colors: { card: '#eeeeee' } },
    ]);

    expect(themes.map((theme) => theme.id).slice(0, 2)).toEqual(['custom', 'archive']);
    expect(themes.find((theme) => theme.id === 'custom')).toMatchObject({
      label: 'Custom',
      colors: { background: '#111111' },
    });
    expect(themes.find((theme) => theme.id === 'archive')).toMatchObject({
      label: 'Archive Custom',
      colors: { card: '#eeeeee' },
    });
  });

  it('falls back to the first available theme and normalizes content controls', () => {
    const options = normalizeWebsiteOptions({
      theme: 'missing',
      siteThemes: [{ id: 'family', label: 'Family', colors: { text: '#123456' } }],
      contentSections: { media: false, relatedSources: false },
      accentColor: 'not-a-color',
    });

    expect(options.theme).toBe('family');
    expect(options.accentColor).toBe('#2563eb');
    expect(options.contentSections.media).toBe(false);
    expect(options.contentSections.relatedSources).toBe(false);
    expect(options.contentSections.people).toBe(true);
    expect(resolveSiteTheme(options)).toMatchObject({ id: 'family' });
  });

  it('adds, edits, and reorders site themes', () => {
    const withCustom = addSiteTheme(undefined, { label: 'Family Album', colors: { background: '#101010' } });
    const custom = withCustom.find((theme) => theme.label === 'Family Album');
    expect(custom).toMatchObject({ id: 'family-album', colors: { background: '#101010' } });

    const edited = updateSiteTheme(withCustom, custom.id, { label: 'Album', colors: { text: '#fafafa' } });
    expect(edited.find((theme) => theme.id === custom.id)).toMatchObject({
      label: 'Album',
      colors: { background: '#101010', text: '#fafafa' },
    });

    const moved = moveSiteTheme(edited, custom.id, 'up');
    expect(moved.findIndex((theme) => theme.id === custom.id)).toBeLessThan(
      edited.findIndex((theme) => theme.id === custom.id),
    );

    const defaulted = setDefaultSiteTheme(edited, custom.id);
    expect(defaulted[0].id).toBe(custom.id);
  });

  it('fills missing content section switches from defaults', () => {
    expect(normalizeContentSections({ people: false })).toMatchObject({
      people: false,
      families: true,
      relatedMedia: true,
      author: true,
    });
  });

  it('normalizes static publishing URL and search indexing options', () => {
    const options = normalizeWebsiteOptions({
      baseUrl: 'https://example.com/family/?draft=1#top',
      allowSearchIndexing: true,
    });

    expect(options.baseUrl).toBe('https://example.com/family');
    expect(options.allowSearchIndexing).toBe(true);
    expect(normalizeWebsiteOptions({ baseUrl: 'javascript:alert(1)' }).baseUrl).toBe('');
    expect(normalizeWebsiteOptions({ allowSearchIndexing: 'true' }).allowSearchIndexing).toBe(false);
  });
});

describe('living people', () => {
  it('names them only, unless a saved website says otherwise', async () => {
    expect(await getWebsiteOptions()).toMatchObject({ hideLiving: true, hideLivingDetailsOnly: true, undatedPersons: 'living', livingReviewed: true });
    // Saved before this was asked: the choice stays, and the page brings it up once.
    await getAppDataClient().meta.set('websiteExportOptions', { hideLiving: false, siteTitle: 'Old' });
    const old = await getWebsiteOptions();
    expect(old).toMatchObject({ hideLiving: false, livingReviewed: false });
    await saveWebsiteOptions({ ...old, tagline: 'x' });
    expect((await getWebsiteOptions()).livingReviewed).toBe(false);
  });
  it('drops choices it does not know', () => {
    expect(normalizeWebsiteOptions({ undatedPersons: 'x', livingDetails: { dates: 'yes', media: true, other: true } })).toMatchObject({
      undatedPersons: 'living', livingDetails: { dates: false, media: true, events: false },
    });
  });
});

describe('where a website goes', () => {
  it('names what is missing, and knows a browser cannot upload by FTP', () => {
    expect(validatePublishTarget({ mode: 'download' })).toMatchObject({ canPublish: true, errors: [] });
    expect(validatePublishTarget({ mode: 'sftp', host: 'example.com' })).toMatchObject({ canPublish: false, errors: ['missing'] });
    expect(validatePublishTarget({ mode: 'webhook', webhookUrl: 'example.com' })).toMatchObject({ canPublish: false, errors: ['badAddress'] });
    expect(isUploadMode('ftp') && isUploadMode('sftp')).toBe(true);
    expect(isUploadMode('download')).toBe(false);
  });
});
