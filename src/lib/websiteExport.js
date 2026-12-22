/**
 * Static website export — top-level orchestrator.
 *
 * Pipeline (each stage is its own module under lib/website/):
 *   utilities.js — escaping helpers, option normalization, progress
 *                  reporting, cancellation
 *   snapshot.js  — loadSnapshot + validateSnapshot/validateSiteExport
 *   buildModel.js — snapshot → publish model
 *   labels.js    — record-type label helpers
 *   render.js    — CSS, page templates, index renderers
 *
 * buildSite() ties them together: load → validate → build model →
 * render every page into a JSZip → return the resulting blob plus
 * stats. downloadSite() is a small browser-side helper that turns the
 * blob into a save dialog.
 */
import JSZip from 'jszip';
import { formatInteger } from './i18n.js';
import { saveFile } from './saveFile.js';
import { loadCatalog } from './translate.js';
import { buildGedcom } from './gedcomExport.js';
import { runScope } from './smartScopes.js';
import { DEFAULT_SITE_OPTIONS, SITE_THEME_PRESETS } from './websiteOptions.js';
import { personSummary } from '../models/index.js';
import { bdi, checkCanceled, esc, normalizeOptions, progress } from './website/utilities.js';
import { appText, countText, siteText } from './website/siteText.js';
import { loadSnapshot, validateSnapshot, validateSiteExport } from './website/snapshot.js';
import { buildPublishModel } from './website/buildModel.js';
import {
  familyLabel,
  mediaLabel,
  personGroupLabel,
  placeLabel,
  savedChartLabel,
  sourceLabel,
  storyLabel,
} from './website/labels.js';
import {
  SITE_SECTIONS,
  createCSS,
  entityIndexPage,
  familyPage,
  homePage,
  imprintPage,
  mediaPage,
  pageWrap,
  personGroupPage,
  personPage,
  personSurnameIndexPage,
  personSurnamePage,
  placePage,
  privacyPage,
  robotsTxt,
  safeGetAuthorInfo,
  savedChartPage,
  sitemapXml,
  sourcePage,
  storyPage,
} from './website/render.js';
import { gregorianDateText } from './genealogyDate.js';

export { DEFAULT_SITE_OPTIONS, validateSiteExport };

export async function buildSite(options = {}) {
  const normalized = normalizeOptions(options);
  const { onProgress, signal } = options;
  // The pages are written in the site's language, the progress in the app's.
  await loadCatalog(normalized.locale);
  const t = siteText(normalized);
  const say = (key, params) => appText(`progress.${key}`, params);

  progress(onProgress, { phase: 'loading', completed: 0, total: 1, message: say('loading') });
  const snapshot = await loadSnapshot();
  const author = await safeGetAuthorInfo();
  checkCanceled(signal);

  const validation = validateSnapshot(snapshot, normalized);
  if (!validation.canExport) {
    throw problem(validation.errors.join(' '));
  }

  // "Persons to include" scope (#13): resolve the chosen smart filter to a
  // person-id set the model build can restrict to.
  if (normalized.exportPersonsMode === 'smartFilter' && normalized.exportScopeId) {
    // A filter that cannot be run stops the export: publishing everyone
    // instead would put people online who were meant to stay out.
    const result = await runScope(normalized.exportScopeId).catch(() => null);
    if (result?.entityType !== 'Person') throw problem(appText('problem.filterFailed'));
    normalized.exportPersonIds = new Set((result.records || []).map((record) => record.recordName));
  }
  checkCanceled(signal);

  const model = buildPublishModel(snapshot, normalized);
  model.author = author;
  const zip = new JSZip();
  const css = createCSS(normalized);
  zip.file('assets/site.css', css);
  zip.file('robots.txt', robotsTxt(normalized));

  // Downloadable GEDCOM of the published tree (private records always excluded;
  // living-person and smart filters are those of the site). Best-effort:
  // a GEDCOM failure must not abort the whole website export.
  let gedcomText = null;
  try {
    gedcomText = await buildGedcom({
      hideLiving: normalized.hideLiving,
      hideLivingDetailsOnly: normalized.hideLivingDetailsOnly,
      livingThresholdYears: normalized.livingThresholdYears,
      undatedPersons: normalized.undatedPersons,
      personIds: normalized.exportPersonIds,
    });
  } catch {
    gedcomText = null;
  }
  checkCanceled(signal);

  // Optional favicon (#89) bundled from a data URL.
  if (normalized.faviconDataUrl) {
    const b64 = String(normalized.faviconDataUrl).split(',')[1];
    if (b64) zip.file('favicon.png', b64, { base64: true });
  }

  const enabledSections = SITE_SECTIONS.filter(([key]) => normalized.contentSections[key]);
  const surnamePageCount = normalized.contentSections.people ? 1 + model.personSurnameGroups.length : 0;
  const imprintPageCount = normalized.contentSections.author ? 1 : 0;
  const statisticsPageCount = normalized.includeStatisticsPage ? 1 : 0;
  const totalPages = 2 + imprintPageCount + statisticsPageCount + surnamePageCount + enabledSections.reduce((total, [, , modelKey]) => total + 1 + model[modelKey].length, 0);
  let completed = 0;
  const pagePaths = [];
  const markPage = () => {
    completed += 1;
    progress(onProgress, { phase: 'pages', completed, total: totalPages, message: say('pages', { done: formatInteger(completed), total: formatInteger(totalPages) }) });
  };
  const writePage = (path, title, body, fromFolder = '') => {
    zip.file(path, pageWrap(title, body, normalized, fromFolder, author, path));
    pagePaths.push(path);
  };

  progress(onProgress, { phase: 'pages', completed, total: totalPages, message: say('pages', { done: formatInteger(0), total: formatInteger(totalPages) }) });
  const homeImageBlock = normalized.homeImageDataUrl
    ? `<p><img src="${esc(normalized.homeImageDataUrl)}" alt="" style="max-width:100%;border-radius:8px;border:1px solid var(--border)"></p>`
    : '';
  const downloadsBlock = gedcomText
    ? `<section><h2>${esc(t('downloads'))}</h2><p class="muted"><a href="tree.ged" download>${esc(t('downloadTree'))}</a></p></section>`
    : '';
  writePage('index.html', t('home'), homeImageBlock + homePage(model, normalized) + downloadsBlock, '');
  markPage();
  writePage('privacy.html', t('privacy'), privacyPage(model, normalized), '');
  markPage();
  if (normalized.includeStatisticsPage) {
    writePage('statistics.html', t('statistics'), statisticsPageHtml(model, normalized), '');
    markPage();
  }
  if (normalized.contentSections.author) {
    writePage('imprint.html', t('imprint'), imprintPage(model, normalized, author), '');
    markPage();
  }
  for (const [folder, name, modelKey, renderer] of enabledSections) {
    checkCanceled(signal);
    const records = model[modelKey];
    writePage(`${folder}/index.html`, t(name), entityIndexPage(name, records, renderer, model, folder), folder);
    markPage();
  }
  if (normalized.contentSections.people) {
    writePage('people/surnames/index.html', t('bySurname'), personSurnameIndexPage(model), 'people/surnames');
    markPage();
    for (const group of model.personSurnameGroups) {
      checkCanceled(signal);
      writePage(`people/surnames/${group.slug}.html`, group.surname || t('noSurname'), personSurnamePage(group, model), 'people/surnames');
      markPage();
    }
  }

  for (const person of normalized.contentSections.people ? model.persons : []) {
    checkCanceled(signal);
    const title = personSummary(person)?.fullName || person.recordName;
    writePage(model.pathById.get(person.recordName), title, personPage(person, model), 'people');
    markPage();
  }
  for (const family of normalized.contentSections.families ? model.families : []) {
    checkCanceled(signal);
    const title = familyLabel(family, model) || family.recordName;
    writePage(model.pathById.get(family.recordName), title, familyPage(family, model), 'families');
    markPage();
  }
  for (const place of normalized.contentSections.places ? model.places : []) {
    checkCanceled(signal);
    const title = placeLabel(place) || place.recordName;
    writePage(model.pathById.get(place.recordName), title, placePage(place, model), 'places');
    markPage();
  }
  for (const source of normalized.contentSections.sources ? model.sources : []) {
    checkCanceled(signal);
    const title = sourceLabel(source) || source.recordName;
    writePage(model.pathById.get(source.recordName), title, sourcePage(source, model), 'sources');
    markPage();
  }
  for (const media of normalized.contentSections.media ? model.media : []) {
    checkCanceled(signal);
    const title = mediaLabel(media) || media.recordName;
    writePage(model.pathById.get(media.recordName), title, mediaPage(media, model), 'media');
    markPage();
  }
  for (const story of normalized.contentSections.stories ? model.stories : []) {
    checkCanceled(signal);
    const title = storyLabel(story) || story.recordName;
    writePage(model.pathById.get(story.recordName), title, storyPage(story, model), 'stories');
    markPage();
  }
  for (const group of normalized.contentSections.personGroups ? model.personGroups : []) {
    checkCanceled(signal);
    const title = personGroupLabel(group) || group.recordName;
    writePage(model.pathById.get(group.recordName), title, personGroupPage(group, model), 'groups');
    markPage();
  }
  for (const chart of normalized.contentSections.savedCharts ? model.savedCharts : []) {
    checkCanceled(signal);
    const title = savedChartLabel(chart) || chart.recordName;
    writePage(model.pathById.get(chart.recordName), title, savedChartPage(chart, model), 'charts');
    markPage();
  }

  const sitemap = sitemapXml(pagePaths, normalized);
  if (sitemap) zip.file('sitemap.xml', sitemap);
  if (gedcomText) zip.file('tree.ged', gedcomText);

  let assetCount = 0;
  if (normalized.includeAssets) {
    const assets = model.assets.filter((asset) => asset.dataBase64 && model.mediaById.has(asset.ownerRecordName));
    progress(onProgress, { phase: 'assets', completed: 0, total: assets.length, message: say('files', { done: formatInteger(0), total: formatInteger(assets.length) }) });
    for (const asset of assets) {
      checkCanceled(signal);
      const path = model.assetPathById.get(asset.assetId);
      if (!path) continue;
      zip.file(path, asset.dataBase64, { base64: true });
      assetCount += 1;
      progress(onProgress, {
        phase: 'assets',
        completed: assetCount,
        total: assets.length,
        message: say('files', { done: formatInteger(assetCount), total: formatInteger(assets.length) }),
      });
    }
  }

  progress(onProgress, { phase: 'zip', completed: 0, total: 1, message: say('packing') });
  const blob = await zip.generateAsync({ type: 'blob' }, (metadata) => {
    progress(onProgress, {
      phase: 'zip',
      completed: Math.round(metadata.percent),
      total: 100,
      message: say('packing'),
    });
  });

  const stats = {
    persons: normalized.contentSections.people ? model.persons.length : 0,
    families: normalized.contentSections.families ? model.families.length : 0,
    places: normalized.contentSections.places ? model.places.length : 0,
    sources: normalized.contentSections.sources ? model.sources.length : 0,
    media: normalized.contentSections.media ? model.media.length : 0,
    stories: normalized.contentSections.stories ? model.stories.length : 0,
    personGroups: normalized.contentSections.personGroups ? model.personGroups.length : 0,
    savedCharts: normalized.contentSections.savedCharts ? model.savedCharts.length : 0,
    pages: totalPages,
    assets: assetCount,
  };
  progress(onProgress, { phase: 'complete', completed: totalPages, total: totalPages, message: say('done'), stats });
  return { blob, stats, validation, options: normalized };
}

/** An error whose text is written for the person, not for a log. */
function problem(message) {
  return Object.assign(new Error(message), { userMessage: message });
}

function yearFromValue(value) {
  const match = gregorianDateText(value).match(/-?\d{4}/);
  return match ? parseInt(match[0], 10) : null;
}

export function statisticsPageHtml(model, options) {
  const t = siteText(options);
  const num = (value) => esc(formatInteger(value, options));
  const persons = model.persons || [];
  const lifespans = [];
  for (const person of persons) {
    const by = yearFromValue(person.fields?.cached_birthDate?.value);
    const dy = yearFromValue(person.fields?.cached_deathDate?.value);
    if (by && dy && dy >= by) lifespans.push(dy - by);
  }
  const avgLifespan = lifespans.length ? Math.round(lifespans.reduce((a, b) => a + b, 0) / lifespans.length) : null;
  const withBirth = persons.filter((p) => p.fields?.cached_birthDate?.value).length;
  const counts = [
    [t('people'), persons.length],
    [t('families'), (model.families || []).length],
    [t('places'), (model.places || []).length],
    [t('sources'), (model.sources || []).length],
    [t('media'), (model.media || []).length],
    [t('stories'), (model.stories || []).length],
  ];
  const surnameRows = (model.personSurnameGroups || [])
    .map((g) => [g.surname || t('noSurname'), g.records.length])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  const statBlock = counts.map(([k, v]) => `<div class="stat"><strong>${num(v)}</strong>${esc(k)}</div>`).join('');
  return `<article>
    <h1>${esc(t('statistics'))}</h1>
    <div class="stats">${statBlock}</div>
    <h2>${esc(t('lives'))}</h2>
    <table><tbody>
      <tr><th>${esc(t('averageAge'))}</th><td>${avgLifespan == null ? '—' : esc(countText(options, 'years', avgLifespan))}</td></tr>
      <tr><th>${esc(t('withBirthDate'))}</th><td>${esc(t('someOf', { some: formatInteger(withBirth, options), all: formatInteger(persons.length, options) }))}</td></tr>
    </tbody></table>
    ${surnameRows.length ? `<h2>${esc(t('commonSurnames'))}</h2><table><thead><tr><th>${esc(t('surname'))}</th><th>${esc(t('people'))}</th></tr></thead><tbody>${surnameRows.map(([s, c]) => `<tr><td>${bdi(s)}</td><td>${num(c)}</td></tr>`).join('')}</tbody></table>` : ''}
  </article>`;
}

export async function downloadSite(options = {}) {
  const { blob, stats, validation } = await buildSite(options);
  await saveFile(blob, websiteFileName());
  return { stats, validation };
}

export function websiteFileName() {
  return `family-website-${new Date().toISOString().slice(0, 10)}.zip`;
}
