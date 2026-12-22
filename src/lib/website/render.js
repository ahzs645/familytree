/**
 * HTML and CSS rendering for the static website export.
 *
 * Each function takes the publish model (built by buildModel.js) and a
 * "fromFolder" hint that controls relative-link resolution. SITE_SECTIONS
 * lists the renderable index pages and the per-record renderer that
 * produces a card on the corresponding listing page.
 */
import { readField, readRef } from '../schema.js';
import { isPrivateRecord } from '../privacy.js';
import { getAuthorInfo } from '../authorInfo.js';
import { formatInteger } from '../i18n.js';
import { fontStackFor, resolveSiteTheme } from '../websiteOptions.js';
import {
  lifeSpanLabel,
  personSummary,
  placeSummary,
  sourceSummary,
} from '../../models/index.js';
import { attr, bdi, esc, mailtoUrl, safeUrl } from './utilities.js';
import { countText, siteDate, siteEventType, siteMediaKind, siteText } from './siteText.js';
import {
  familyLabel,
  mediaLabel,
  personGroupLabel,
  placeLabel,
  savedChartLabel,
  sourceLabel,
  storyLabel,
  targetLabel,
} from './labels.js';

// [folder and content section, websitePages key of its name, model key, card].
export const SITE_SECTIONS = [
  ['people', 'people', 'persons', personIndexItem],
  ['families', 'families', 'families', familyIndexItem],
  ['places', 'places', 'places', placeIndexItem],
  ['sources', 'sources', 'sources', sourceIndexItem],
  ['media', 'media', 'media', mediaIndexItem],
  ['stories', 'stories', 'stories', storyIndexItem],
  ['personGroups', 'personGroups', 'personGroups', personGroupIndexItem],
  ['savedCharts', 'savedCharts', 'savedCharts', savedChartIndexItem],
];

function hrefTo(recordName, model, fromFolder = '') {
  const path = model.pathById.get(recordName);
  if (!path) return null;
  return `${relativeRoot(fromFolder)}${path}`;
}

function linkTo(recordName, label, model, fromFolder = '') {
  const href = hrefTo(recordName, model, fromFolder);
  return href ? `<a href="${attr(href)}">${bdi(label || recordName)}</a>` : bdi(label || recordName);
}

function homeHref(path, fromFolder = '') {
  return `${relativeRoot(fromFolder)}${path}`;
}

export function pageWrap(title, body, options, fromFolder = '', author = null, pagePath = '') {
  const cssHref = homeHref('assets/site.css', fromFolder);
  const includeAuthor = options.contentSections.author;
  const metaAuthor = includeAuthor && author?.authorName ? `<meta name="author" content="${attr(author.authorName)}">` : '';
  const metaCopyright = includeAuthor && author?.copyright ? `<meta name="copyright" content="${attr(author.copyright)}">` : '';
  const robotsMeta = `<meta name="robots" content="${attr(options.allowSearchIndexing ? 'index, follow' : 'noindex, nofollow')}">`;
  const canonical = canonicalUrl(options, pagePath) ? `<link rel="canonical" href="${attr(canonicalUrl(options, pagePath))}">` : '';
  const t = siteText(options);
  const theme = resolveSiteTheme(options);
  const layoutClass = theme.sectionPlacement === 'sidebar' ? ' layout-sidebar' : '';
  const navLinks = SITE_SECTIONS
    .filter(([key]) => options.contentSections[key])
    .map(([folder, name]) => `<a href="${attr(homeHref(`${folder}/index.html`, fromFolder))}">${esc(t(name))}</a>`)
    .join('');
  const privacyLink = `<a href="${attr(homeHref('privacy.html', fromFolder))}">${esc(t('privacy'))}</a>`;
  const imprintLink = includeAuthor ? `<a href="${attr(homeHref('imprint.html', fromFolder))}">${esc(t('imprint'))}</a>` : '';
  const statisticsLink = options.includeStatisticsPage !== false ? `<a href="${attr(homeHref('statistics.html', fromFolder))}">${esc(t('statistics'))}</a>` : '';
  const faviconLink = options.faviconDataUrl ? `<link rel="icon" href="${attr(homeHref('favicon.png', fromFolder))}">` : '';
  return `<!doctype html>
<html lang="${attr(options.locale)}" dir="${attr(options.direction)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} - ${esc(options.siteTitle)}</title>
  ${robotsMeta}
  ${metaAuthor}
  ${metaCopyright}
  ${canonical}
  ${faviconLink}
  <link rel="stylesheet" href="${attr(cssHref)}">
</head>
<body class="theme-${attr(options.theme)}${layoutClass}">
  <header class="site-header">
    <div>
      <a class="brand" href="${attr(homeHref('index.html', fromFolder))}">${bdi(options.siteTitle)}</a>
      ${options.tagline ? `<p>${bdi(options.tagline)}</p>` : ''}
    </div>
    <nav>
      ${navLinks}
      ${statisticsLink}
      ${privacyLink}
      ${imprintLink}
    </nav>
  </header>
  <main class="container">${body}</main>
  <footer>${includeAuthor ? authorFooterHTML(author, options) : ''}${esc(t('madeWith'))}</footer>
</body>
</html>`;
}

/** A sentence with a piece of HTML in it: the words escaped, the piece as it is. */
function filled(options, key, param, html) {
  return esc(siteText(options)(key, { [param]: '\u0000' })).replace('\u0000', () => html);
}

function relativeRoot(fromFolder = '') {
  const depth = String(fromFolder || '').split('/').filter(Boolean).length;
  return depth ? '../'.repeat(depth) : '';
}

function canonicalUrl(options, pagePath = '') {
  if (!options.baseUrl) return '';
  const path = String(pagePath || 'index.html').replace(/^\/+/, '');
  return `${options.baseUrl}/${path}`;
}

function authorFooterHTML(author, options) {
  if (!author) return '';
  const parts = [];
  if (author.authorName) parts.push(filled(options, 'by', 'name', bdi(author.authorName)));
  if (author.organization) parts.push(bdi(author.organization));
  const emailHref = mailtoUrl(author.email);
  const websiteHref = safeUrl(author.website);
  if (emailHref) parts.push(`<a href="${attr(emailHref)}">${bdi(author.email)}</a>`);
  if (websiteHref) parts.push(`<a href="${attr(websiteHref)}">${bdi(author.website)}</a>`);
  if (author.copyright) parts.push(bdi(author.copyright));
  if (!parts.length) return '';
  return `<div class="author-credit">${parts.join(' · ')}</div>`;
}

export async function safeGetAuthorInfo() {
  try {
    return await getAuthorInfo();
  } catch {
    return null;
  }
}

export function createCSS(options) {
  const theme = resolveSiteTheme(options);
  const bg = theme.colors.background;
  const card = theme.colors.card;
  const fg = theme.colors.text;
  const muted = theme.colors.muted;
  const border = theme.colors.border;
  const link = theme.colors.link || options.accentColor;
  const linkActive = theme.colors.linkActive || link;
  const fontStack = fontStackFor(theme.font);
  const textAlign = theme.textAlign || 'start';
  const blur = Number(theme.blur) || 0;
  // Optional decorative images embedded as data URLs.
  const bodyBg = theme.backgroundImage
    ? `background:var(--bg) url("${theme.backgroundImage}") center/cover fixed no-repeat`
    : 'background:var(--bg)';
  const headerBg = theme.headerImage
    ? `background:var(--card) url("${theme.headerImage}") center/cover no-repeat`
    : 'background:var(--card)';
  const blurRule = blur > 0
    ? `.card,.entity-link,.stat{backdrop-filter:blur(${blur}px)}`
    : '';
  // Gender tint colors people/family member cards by sex when enabled.
  const genderTintRule = theme.genderTint
    ? `.gender-male{background:var(--male-tint)}.gender-female{background:var(--female-tint)}`
    : '';
  return `:root{--bg:${bg};--card:${card};--fg:${fg};--muted:${muted};--border:${border};--accent:${options.accentColor};--link:${link};--link-active:${linkActive};--male-tint:${theme.colors.maleTint};--female-tint:${theme.colors.femaleTint}}
*{box-sizing:border-box}
body{margin:0;${bodyBg};color:var(--fg);font-family:${fontStack};line-height:1.55;text-align:${textAlign}}
a{color:var(--link);text-decoration:none}
a:hover{text-decoration:underline}
a:active{color:var(--link-active)}
${blurRule}
${genderTintRule}
.layout-sidebar .container{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:24px;align-items:start}
@media (max-width:860px){.layout-sidebar .container{grid-template-columns:1fr}}
.site-header{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:22px 28px;border-bottom:1px solid var(--border);${headerBg};position:sticky;top:0}
.brand{font-size:20px;font-weight:750;color:var(--fg)}
.site-header p{margin:2px 0 0;color:var(--muted);font-size:13px}
nav{display:flex;gap:12px;flex-wrap:wrap;font-size:13px;font-weight:650}
.container{max-width:1020px;margin:0 auto;padding:30px 24px 56px}
h1{font-size:32px;line-height:1.15;margin:0 0 8px}
h2{font-size:21px;margin:28px 0 10px;padding-bottom:5px;border-bottom:1px solid var(--border)}
h3{font-size:16px;margin:18px 0 8px}
p{margin:8px 0}
.muted{color:var(--muted);font-size:14px}
.badge{display:inline-flex;align-items:center;border:1px solid var(--border);border-radius:999px;padding:2px 8px;font-size:12px;color:var(--muted);gap:6px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:16px;margin:12px 0}
.card h3{margin-top:0}
.entity-link{display:block;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:13px 14px}
.entity-link strong{display:block;color:var(--fg)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:22px 0}
.stat{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:16px}
.stat strong{display:block;font-size:24px}
table{width:100%;border-collapse:collapse;font-size:14px;background:var(--card);border:1px solid var(--border)}
th,td{padding:8px 10px;text-align:start;border-bottom:1px solid var(--border);vertical-align:top}
th{color:var(--muted);font-size:12px}
ul{padding-inline-start:22px}
bdi{unicode-bidi:isolate}
.media-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
.media-card img,.media-preview{max-width:100%;border-radius:7px;border:1px solid var(--border);background:#fff}
.thumb{width:100%;aspect-ratio:4/3;object-fit:cover;margin-bottom:8px}
.private{border-color:#f59e0b}
.start-person{border-width:2px;border-color:var(--accent);padding:18px}
.start-person strong{font-size:18px}
.chart-frame{overflow:auto}
footer{border-top:1px solid var(--border);padding:18px;color:var(--muted);font-size:12px;text-align:center}
.author-credit{margin-bottom:6px;color:var(--fg);opacity:.85}
@media (max-width:720px){.site-header{align-items:flex-start;flex-direction:column;position:static}.container{padding:22px 16px 44px}h1{font-size:26px}}`;
}

export function homePage(model, options) {
  const t = siteText(options);
  const stats = [
    options.contentSections.people && stat('people', model.persons.length, options),
    options.contentSections.families && stat('families', model.families.length, options),
    options.contentSections.places && stat('places', model.places.length, options),
    options.contentSections.sources && stat('sources', model.sources.length, options),
    options.contentSections.media && stat('media', model.media.length, options),
    options.contentSections.stories && stat('stories', model.stories.length, options),
  ].filter(Boolean).join('');
  const peoplePreview = options.contentSections.people
    ? `<section>
    <h2>${esc(t('people'))}</h2>
    <div class="grid">${model.persons.slice(0, 24).map((person) => personIndexItem(person, model, '')).join('')}</div>
    ${model.persons.length > 24 ? `<p class="muted"><a href="people/index.html">${esc(t('allPeople'))}</a></p>` : ''}
  </section>`
    : '';
  return `<section>
    <h1>${bdi(options.siteTitle)}</h1>
    ${options.tagline ? `<p class="muted">${bdi(options.tagline)}</p>` : ''}
    <div class="stats">${stats}</div>
  </section>
  ${introductionSection(options)}
  ${startPersonSection(model, options)}
  ${options.contentSections.author ? authorHomeSection(model.author, options) : ''}
  ${bookmarksSection(model, options)}
  ${peoplePreview}`;
}

// Homepage Introduction (#homepage): free-form rich text/paragraphs. Plain
// text is escaped and split on blank lines into paragraphs; basic inline HTML
// is intentionally not trusted to keep the static export safe.
function introductionSection(options) {
  const text = String(options.introduction || '').trim();
  if (!text) return '';
  const paragraphs = text
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${esc(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<section>
    <h2>${esc(siteText(options)('introduction'))}</h2>
    <div class="card">${paragraphs}</div>
  </section>`;
}

// Homepage Start Person card (#homepage): a prominent entry-point linking into
// the tree, when a published start person is configured.
function startPersonSection(model, options) {
  const person = model.startPerson;
  if (!person || !options.contentSections.people) return '';
  const summary = personSummary(person);
  const href = hrefTo(person.recordName, model, '');
  if (!href) return '';
  return `<section>
    <h2>${esc(siteText(options)('startHere'))}</h2>
    <a class="entity-link start-person" href="${attr(href)}">
      <strong>${bdi(summary?.fullName || person.recordName)}</strong>
      <span class="muted">${esc(lifeSpanLabel(summary) || siteText(options)('begin'))}</span>
    </a>
  </section>`;
}

// Homepage bookmarked entities (#homepage): people flagged as bookmarked.
function bookmarksSection(model, options) {
  if (!options.includeBookmarks || !options.contentSections.people) return '';
  const bookmarked = model.bookmarkedPersons || [];
  if (!bookmarked.length) return '';
  return `<section>
    <h2>${esc(siteText(options)('bookmarks'))}</h2>
    <div class="grid">${bookmarked.slice(0, 24).map((person) => personIndexItem(person, model, '')).join('')}</div>
  </section>`;
}

function authorHomeSection(author, options) {
  if (!author) return '';
  const hasAny =
    author.authorName || author.organization || author.email || author.phone ||
    author.website || author.address1 || author.city || author.copyright || author.notes;
  if (!hasAny) return '';
  const lines = [];
  if (author.authorName) lines.push(`<strong>${bdi(author.authorName)}</strong>`);
  if (author.organization) lines.push(bdi(author.organization));
  const addr = [author.address1, author.address2, [author.city, author.region, author.postalCode].filter(Boolean).join(' '), author.country]
    .filter(Boolean);
  if (addr.length) lines.push(addr.map((part) => bdi(part)).join('<br>'));
  if (author.phone) lines.push(bdi(author.phone));
  const emailHref = mailtoUrl(author.email);
  const websiteHref = safeUrl(author.website);
  if (emailHref) lines.push(`<a href="${attr(emailHref)}">${bdi(author.email)}</a>`);
  if (websiteHref) lines.push(`<a href="${attr(websiteHref)}">${bdi(author.website)}</a>`);
  if (author.notes) lines.push(`<p>${bdi(author.notes)}</p>`);
  if (author.copyright) lines.push(`<p class="muted">${bdi(author.copyright)}</p>`);
  return `<section>
    <h2>${esc(siteText(options)('about'))}</h2>
    <div class="card">${lines.map((line) => line.startsWith('<p') ? line : `<p>${line}</p>`).join('')}</div>
  </section>`;
}

function stat(label, value, options) {
  return `<div class="stat"><strong>${formatInteger(value, options)}</strong><span class="muted">${esc(siteText(options)(label))}</span></div>`;
}

export function entityIndexPage(name, records, renderItem, model, fromFolder) {
  const t = siteText(model.options);
  const deeperIndexes = name === 'people' && model.personSurnameGroups?.length
    ? `<p class="muted"><a href="${attr(homeHref('people/surnames/index.html', fromFolder))}">${esc(t('bySurname'))}</a></p>`
    : '';
  return `<h1>${esc(t(name))}</h1>
    <p class="muted">${formatInteger(records.length, model.options)}</p>
    ${deeperIndexes}
    <div class="grid">${records.map((record) => renderItem(record, model, fromFolder)).join('')}</div>`;
}

export function personSurnameIndexPage(model, fromFolder = 'people/surnames') {
  return `<h1>${esc(siteText(model.options)('bySurname'))}</h1>
    <p class="muted">${esc(countText(model.options, 'surnameCount', model.personSurnameGroups.length))}</p>
    <div class="grid">${model.personSurnameGroups.map((group) => (
      `<a class="entity-link" href="${attr(`${group.slug}.html`)}">
        <strong>${bdi(group.surname || siteText(model.options)('noSurname'))}</strong>
        <span class="muted">${esc(countText(model.options, 'peopleCount', group.records.length))}</span>
      </a>`
    )).join('')}</div>
    <p class="muted"><a href="${attr(homeHref('people/index.html', fromFolder))}">${esc(siteText(model.options)('allPeople'))}</a></p>`;
}

export function personSurnamePage(group, model, fromFolder = 'people/surnames') {
  return `<h1>${bdi(group.surname || siteText(model.options)('noSurname'))}</h1>
    <p class="muted">${esc(countText(model.options, 'peopleCount', group.records.length))}</p>
    <div class="grid">${group.records.map((person) => personIndexItem(person, model, fromFolder)).join('')}</div>
    <p class="muted"><a href="${attr(homeHref('people/surnames/index.html', fromFolder))}">${esc(siteText(model.options)('allSurnames'))}</a></p>`;
}

export function imprintPage(model, options, author) {
  // Mac reference: WebSiteExport imprint/legal page. Renders the tree-level
  // author/contact metadata captured in Author Information.
  const t = siteText(options);
  const a = author || model.author || {};
  const addressLine = [a.address1, a.address2, [a.postalCode, a.city].filter(Boolean).join(' '), a.region, a.country]
    .filter(Boolean).join(', ');
  const rows = [];
  if (a.authorName) rows.push([t('author'), bdi(a.authorName)]);
  if (a.organization) rows.push([t('organization'), bdi(a.organization)]);
  if (addressLine) rows.push([t('address'), bdi(addressLine)]);
  if (a.email) { const href = mailtoUrl(a.email); rows.push([t('email'), href ? `<a href="${attr(href)}">${bdi(a.email)}</a>` : bdi(a.email)]); }
  if (a.phone) rows.push([t('phone'), bdi(a.phone)]);
  if (a.website) { const href = safeUrl(a.website); rows.push([t('website'), href ? `<a href="${attr(href)}">${bdi(a.website)}</a>` : bdi(a.website)]); }
  if (a.copyright) rows.push([t('copyright'), bdi(a.copyright)]);
  const body = rows.length
    ? `<table><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table>`
    : `<p class="muted">${esc(t('noAuthor'))}</p>`;
  return `<article>
    <h1>${esc(t('imprint'))}</h1>
    <p>${esc(t('imprintIntro'))}</p>
    <div class="card">${body}</div>
    ${a.notes ? `<div class="card"><p>${bdi(a.notes)}</p></div>` : ''}
  </article>`;
}

export function privacyPage(model, options) {
  const t = siteText(options);
  const privatePolicy = t(options.includePrivate ? 'privateIncluded' : 'privateLeftOut');
  const livingPolicy = options.hideLiving
    ? (options.hideLivingDetailsOnly
      ? t(Object.values(options.livingDetails).some(Boolean) ? 'livingSomeDetails' : 'livingWithoutDetails')
      : t('livingLeftOut'))
    : t('livingIncluded');
  const searchPolicy = t(options.allowSearchIndexing ? 'searchAllowed' : 'searchDiscouraged');
  const assetsPolicy = t(options.includeAssets ? 'filesIncluded' : 'filesLeftOut');
  return `<article>
    <h1>${esc(t('privacy'))}</h1>
    <p>${esc(t('privacyIntro'))}</p>
    <div class="card">
      <p>${esc(privatePolicy)}</p>
      <p>${esc(livingPolicy)}</p>
      <p>${esc(searchPolicy)}</p>
      <p>${esc(assetsPolicy)}</p>
    </div>
    <h2>${esc(siteText(options)('included'))}</h2>
    <div class="stats">
      ${options.contentSections.people ? stat('people', model.persons.length, options) : ''}
      ${options.contentSections.families ? stat('families', model.families.length, options) : ''}
      ${options.contentSections.places ? stat('places', model.places.length, options) : ''}
      ${options.contentSections.sources ? stat('sources', model.sources.length, options) : ''}
      ${options.contentSections.media ? stat('media', model.media.length, options) : ''}
      ${options.contentSections.stories ? stat('stories', model.stories.length, options) : ''}
    </div>
  </article>`;
}

export function robotsTxt(options) {
  if (!options.allowSearchIndexing) return 'User-agent: *\nDisallow: /\n';
  const sitemap = options.baseUrl ? `\nSitemap: ${options.baseUrl}/sitemap.xml\n` : '';
  return `User-agent: *\nAllow: /\n${sitemap}`;
}

export function sitemapXml(paths, options) {
  if (!options.baseUrl) return '';
  const urls = paths.map((path) => (
    `  <url><loc>${esc(`${options.baseUrl}/${String(path).replace(/^\/+/, '')}`)}</loc></url>`
  )).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function personIndexItem(person, model, fromFolder) {
  const summary = personSummary(person);
  return `<a class="entity-link${isPrivateRecord(person) ? ' private' : ''}" href="${attr(hrefTo(person.recordName, model, fromFolder))}">
    <strong>${bdi(summary?.fullName || person.recordName)}</strong>
    <span class="muted">${esc(lifeSpanLabel(summary) || siteText(model.options)('noDates'))}</span>
  </a>`;
}

function familyIndexItem(family, model, fromFolder) {
  return `<a class="entity-link${isPrivateRecord(family) ? ' private' : ''}" href="${attr(hrefTo(family.recordName, model, fromFolder))}">
    <strong>${bdi(familyLabel(family, model) || family.recordName)}</strong>
    <span class="muted">${esc(siteDate(model.options, readField(family, ['cached_marriageDate', 'marriageDate'], '')))}</span>
  </a>`;
}

function placeIndexItem(place, model, fromFolder) {
  const summary = placeSummary(place);
  return `<a class="entity-link${isPrivateRecord(place) ? ' private' : ''}" href="${attr(hrefTo(place.recordName, model, fromFolder))}">
    <strong>${bdi(summary?.displayName || summary?.name || place.recordName)}</strong>
    <span class="muted">${esc(siteText(model.options)('place'))}</span>
  </a>`;
}

function sourceIndexItem(source, model, fromFolder) {
  const summary = sourceSummary(source);
  return `<a class="entity-link${isPrivateRecord(source) ? ' private' : ''}" href="${attr(hrefTo(source.recordName, model, fromFolder))}">
    <strong>${bdi(summary?.title || source.recordName)}</strong>
    <span class="muted">${esc(siteDate(model.options, summary?.date) || siteText(model.options)('source'))}</span>
  </a>`;
}

function mediaIndexItem(media, model, fromFolder) {
  return `<a class="entity-link${isPrivateRecord(media) ? ' private' : ''}" href="${attr(hrefTo(media.recordName, model, fromFolder))}">
    <strong>${esc(mediaLabel(media))}</strong>
    <span class="muted">${esc(siteMediaKind(model.options, media))}</span>
  </a>`;
}

function storyIndexItem(story, model, fromFolder) {
  return `<a class="entity-link${isPrivateRecord(story) ? ' private' : ''}" href="${attr(hrefTo(story.recordName, model, fromFolder))}">
    <strong>${esc(storyLabel(story))}</strong>
    <span class="muted">${esc(siteDate(model.options, readField(story, ['date'], '')) || readField(story, ['author'], '') || siteText(model.options)('story'))}</span>
  </a>`;
}

function personGroupIndexItem(group, model, fromFolder) {
  const members = model.groupMembersByGroup?.get(group.recordName) || [];
  return `<a class="entity-link${isPrivateRecord(group) ? ' private' : ''}" href="${attr(hrefTo(group.recordName, model, fromFolder))}">
    <strong>${bdi(personGroupLabel(group))}</strong>
    <span class="muted">${esc(countText(model.options, 'memberCount', members.length))}</span>
  </a>`;
}

function savedChartIndexItem(chart, model, fromFolder) {
  return `<a class="entity-link${isPrivateRecord(chart) ? ' private' : ''}" href="${attr(hrefTo(chart.recordName, model, fromFolder))}">
    <strong>${bdi(savedChartLabel(chart))}</strong>
    <span class="muted">${esc(siteText(model.options)('chart'))}</span>
  </a>`;
}

export function personGroupPage(group, model) {
  const members = model.groupMembersByGroup?.get(group.recordName) || [];
  const description = readField(group, ['description', 'userDescription', 'notes'], '');
  return `<article>
    <h1>${bdi(personGroupLabel(group))}</h1>
    <p class="muted">${esc(countText(model.options, 'memberCount', members.length))}</p>
    ${isPrivateRecord(group) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${description ? `<div class="card"><p>${bdi(description)}</p></div>` : ''}
    ${members.length
      ? `<h2>${esc(siteText(model.options)('members'))}</h2><div class="grid">${members.map((person) => personIndexItem(person, model, 'groups')).join('')}</div>`
      : `<p class="muted">${esc(siteText(model.options)('noMembers'))}</p>`}
  </article>`;
}

// Saved chart standalone page (#savedCharts). Renders the chart's stored SVG
// when present, otherwise falls back to an in-memory pedigree/hourglass built
// from the chart's root person — reusing the same renderers used per-person.
export function savedChartPage(chart, model) {
  const title = savedChartLabel(chart);
  const subtitle = readField(chart, ['subtitle', 'note', 'description'], '');
  const storedSvg = savedChartStoredSvg(chart);
  const rootId = readRef(chart.fields?.rootPerson) || readRef(chart.fields?.primaryPerson) || readRef(chart.fields?.person);
  const chartType = String(readField(chart, ['chartType', 'type'], '')).toLowerCase();
  let chartBody = '';
  if (storedSvg) {
    chartBody = `<div class="card chart-frame">${storedSvg}</div>`;
  } else if (rootId && model.personById.has(rootId)) {
    const wantDescendant = chartType.includes('descend') || chartType.includes('hourglass');
    const pedigree = !wantDescendant ? pedigreeChartSvg(rootId, model, 4) : '';
    const descendants = wantDescendant || !pedigree ? descendantOutline(rootId, model, 3, new Set()) : '';
    const rootSummary = personSummary(model.personById.get(rootId));
    chartBody = `<p class="muted">${filled(model.options, 'chartOf', 'name', linkTo(rootId, rootSummary?.fullName, model, 'charts'))}</p>
      ${pedigree ? `<div class="card chart-frame"><h3 class="muted">${esc(siteText(model.options)('ancestors'))}</h3>${pedigree}</div>` : ''}
      ${descendants ? `<div class="card"><h3 class="muted">${esc(siteText(model.options)('descendants'))}</h3>${descendants}</div>` : ''}`;
  }
  return `<article>
    <h1>${bdi(title)}</h1>
    ${subtitle ? `<p class="muted">${bdi(subtitle)}</p>` : ''}
    ${isPrivateRecord(chart) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${chartBody || `<p class="muted">${esc(siteText(model.options)('noChart'))}</p>`}
  </article>`;
}

// Extracts an inline <svg> from common SavedChart payload fields, if present.
function savedChartStoredSvg(chart) {
  const candidate = readField(chart, ['svg', 'previewSVG', 'previewSvg', 'renderedSVG', 'image'], '');
  const raw = String(candidate || '').trim();
  if (!raw) return '';
  const match = raw.match(/<svg[\s\S]*<\/svg>/i);
  return match ? match[0] : '';
}

export function personPage(person, model) {
  const summary = personSummary(person);
  const parentFamilyId = model.parentFamilyByChild.get(person.recordName);
  const parents = parentFamilyId ? [
    readRef(model.familyById.get(parentFamilyId)?.fields?.man),
    readRef(model.familyById.get(parentFamilyId)?.fields?.woman),
  ].filter(Boolean).map((id) => model.personById.get(id)).filter(Boolean) : [];
  const families = (model.familiesByPerson.get(person.recordName) || []).map((id) => model.familyById.get(id)).filter(Boolean);
  const events = model.personEventsByPerson.get(person.recordName) || [];
  return `<article>
    <h1>${esc(summary?.fullName || person.recordName)}</h1>
    <p class="muted">${esc(lifeSpanLabel(summary) || siteText(model.options)('noDates'))}</p>
    ${isPrivateRecord(person) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${parents.length ? `<h2>${esc(siteText(model.options)('parents'))}</h2><div class="card">${parents.map((parent) => {
      const parentSummary = personSummary(parent);
      return `<p>${linkTo(parent.recordName, parentSummary?.fullName, model, 'people')} <span class="muted">${esc(lifeSpanLabel(parentSummary) || '')}</span></p>`;
    }).join('')}</div>` : ''}
    ${families.length ? `<h2>${esc(siteText(model.options)('families'))}</h2>${families.map((family) => familyCard(family, person.recordName, model, 'people')).join('')}` : ''}
    ${events.length ? `<h2>${esc(siteText(model.options)('events'))}</h2>${eventsTable(events, model, 'people')}` : ''}
    ${model.options.contentSections.charts ? chartsSection(person, model) : ''}
    ${model.options.contentSections.dna ? dnaSection(person.recordName, model) : ''}
    ${model.options.contentSections.personGroups ? personGroupsSection(person.recordName, model) : ''}
    ${relatedSections(person.recordName, model, 'people')}
  </article>`;
}

function personGroupsSection(recordName, model) {
  const groups = model.groupsByPerson?.get(recordName) || [];
  if (!groups.length) return '';
  return `<h2>${esc(siteText(model.options)('personGroups'))}</h2><div class="card"><ul>${groups.map((group) => (
    `<li>${linkTo(group.recordName, personGroupLabel(group), model, 'people')}</li>`
  )).join('')}</ul></div>`;
}

// Ancestor pedigree (#59) + descendant hourglass (#60) rendered inline per
// person — a self-contained SVG box chart for ancestors and a nested outline
// for descendants, both driven by the in-memory family graph.
function chartsSection(person, model) {
  const pedigree = pedigreeChartSvg(person.recordName, model, 3);
  const descendants = descendantOutline(person.recordName, model, 2, new Set());
  if (!pedigree && !descendants) return '';
  return `<h2>${esc(siteText(model.options)('savedCharts'))}</h2>
    ${pedigree ? `<div class="card"><h3 class="muted">${esc(siteText(model.options)('ancestors'))}</h3>${pedigree}</div>` : ''}
    ${descendants ? `<div class="card"><h3 class="muted">${esc(siteText(model.options)('descendants'))}</h3>${descendants}</div>` : ''}`;
}

function ancestorTreeNode(personRecordName, model, depth) {
  const person = personRecordName ? model.personById.get(personRecordName) : null;
  if (!person) return null;
  const node = { person, father: null, mother: null };
  if (depth > 0) {
    const familyId = model.parentFamilyByChild.get(personRecordName);
    const family = familyId ? model.familyById.get(familyId) : null;
    if (family) {
      node.father = ancestorTreeNode(readRef(family.fields?.man), model, depth - 1);
      node.mother = ancestorTreeNode(readRef(family.fields?.woman), model, depth - 1);
    }
  }
  return node;
}

function pedigreeChartSvg(personRecordName, model, generations) {
  const root = ancestorTreeNode(personRecordName, model, generations);
  if (!root || (!root.father && !root.mother)) return '';
  const rowGap = 30;
  const colGap = 168;
  let cursor = 0;
  let maxGen = 0;
  const nodes = [];
  const place = (node, gen) => {
    if (!node) return;
    node.gen = gen;
    maxGen = Math.max(maxGen, gen);
    nodes.push(node);
    const kids = [node.father, node.mother].filter(Boolean);
    if (kids.length === 0) {
      node.y = cursor * rowGap + rowGap / 2;
      cursor += 1;
      return;
    }
    kids.forEach((kid) => place(kid, gen + 1));
    node.y = kids.reduce((sum, kid) => sum + kid.y, 0) / kids.length;
  };
  place(root, 0);
  const boxW = 150;
  const boxH = 22;
  const width = (maxGen + 1) * colGap;
  const height = Math.max(cursor * rowGap, rowGap);
  const parts = [];
  for (const node of nodes) {
    const x = node.gen * colGap;
    for (const kid of [node.father, node.mother].filter(Boolean)) {
      const kx = kid.gen * colGap;
      parts.push(`<path d="M${(x + boxW).toFixed(1)},${node.y.toFixed(1)} C${(x + boxW + 24).toFixed(1)},${node.y.toFixed(1)} ${(kx - 24).toFixed(1)},${kid.y.toFixed(1)} ${kx.toFixed(1)},${kid.y.toFixed(1)}" fill="none" stroke="#9aa7b5" stroke-width="1"/>`);
    }
  }
  for (const node of nodes) {
    const x = node.gen * colGap;
    const summary = personSummary(node.person);
    const name = esc(summary?.fullName || node.person.recordName);
    const span = esc(lifeSpanLabel(summary) || '');
    parts.push(`<rect x="${x.toFixed(1)}" y="${(node.y - boxH / 2).toFixed(1)}" width="${boxW}" height="${boxH}" rx="4" fill="#ffffff" stroke="#c4cdd6"/>`);
    parts.push(`<text x="${(x + 6).toFixed(1)}" y="${(node.y - 1).toFixed(1)}" font-family="system-ui, sans-serif" font-size="9" fill="#1f2933">${name}</text>`);
    if (span) parts.push(`<text x="${(x + 6).toFixed(1)}" y="${(node.y + 8).toFixed(1)}" font-family="system-ui, sans-serif" font-size="7.5" fill="#74808c">${span}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width)}" height="${Math.ceil(height)}" viewBox="0 0 ${Math.ceil(width)} ${Math.ceil(height)}" style="max-width:100%;height:auto">${parts.join('')}</svg>`;
}

function descendantOutline(personRecordName, model, depth, seen) {
  if (depth < 0 || seen.has(personRecordName)) return '';
  seen.add(personRecordName);
  const familyIds = model.familiesByPerson.get(personRecordName) || [];
  const childIds = [];
  for (const familyId of familyIds) {
    for (const childId of model.childrenByFamily.get(familyId) || []) {
      if (!childIds.includes(childId)) childIds.push(childId);
    }
  }
  if (!childIds.length) return '';
  const items = childIds.map((childId) => {
    const child = model.personById.get(childId);
    if (!child) return '';
    const summary = personSummary(child);
    const label = `${linkTo(childId, summary?.fullName || childId, model, 'people')} <span class="muted">${esc(lifeSpanLabel(summary) || '')}</span>`;
    return `<li>${label}${descendantOutline(childId, model, depth - 1, seen)}</li>`;
  }).filter(Boolean).join('');
  return items ? `<ul>${items}</ul>` : '';
}

function dnaSection(personRecordName, model) {
  const results = model.dnaResultsByPerson?.get(personRecordName) || [];
  if (!results.length) return '';
  const t = siteText(model.options);
  const cell = (record, field) => esc(readField(record, [field], ''));
  const rows = results.map((record) => `<tr>
    <td>${esc(readField(record, ['testName', 'lab', 'kitNumber'], siteText(model.options)('dnaTest')))}</td>
    <td>${cell(record, 'testType')}</td>
    <td>${cell(record, 'lab')}</td>
    <td>${esc(siteDate(model.options, readField(record, ['date'], '')))}</td>
    <td>${cell(record, 'haplogroup')}</td>
  </tr>`).join('');
  return `<h2>${esc(siteText(model.options)('dnaTests'))}</h2><table><thead><tr><th>${esc(t('test'))}</th><th>${esc(t('type'))}</th><th>${esc(t('lab'))}</th><th>${esc(t('date'))}</th><th>${esc(t('haplogroup'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function familyPage(family, model) {
  const partners = [readRef(family.fields?.man), readRef(family.fields?.woman)]
    .filter(Boolean)
    .map((id) => model.personById.get(id))
    .filter(Boolean);
  const children = (model.childrenByFamily.get(family.recordName) || []).map((id) => model.personById.get(id)).filter(Boolean);
  const events = model.familyEventsByFamily.get(family.recordName) || [];
  return `<article>
    <h1>${esc(familyLabel(family, model) || family.recordName)}</h1>
    ${isPrivateRecord(family) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    <h2>${esc(siteText(model.options)('partners'))}</h2>
    <div class="card">${partners.length ? partners.map((person) => {
      const summary = personSummary(person);
      return `<p>${linkTo(person.recordName, summary?.fullName, model, 'families')} <span class="muted">${esc(lifeSpanLabel(summary) || '')}</span></p>`;
    }).join('') : `<p class="muted">${esc(siteText(model.options)('noPartners'))}</p>`}</div>
    ${children.length ? `<h2>${esc(siteText(model.options)('children'))}</h2><div class="card"><ul>${children.map((child) => {
      const summary = personSummary(child);
      return `<li>${linkTo(child.recordName, summary?.fullName, model, 'families')} <span class="muted">${esc(lifeSpanLabel(summary) || '')}</span></li>`;
    }).join('')}</ul></div>` : ''}
    ${events.length ? `<h2>${esc(siteText(model.options)('events'))}</h2>${eventsTable(events, model, 'families')}` : ''}
    ${relatedSections(family.recordName, model, 'families')}
  </article>`;
}

function familyCard(family, currentPersonId, model, fromFolder) {
  const partnerId = [readRef(family.fields?.man), readRef(family.fields?.woman)].find((id) => id && id !== currentPersonId);
  const partner = partnerId ? model.personById.get(partnerId) : null;
  const kids = (model.childrenByFamily.get(family.recordName) || []).map((id) => model.personById.get(id)).filter(Boolean);
  return `<div class="card">
    <h3>${linkTo(family.recordName, familyLabel(family, model) || siteText(model.options)('family'), model, fromFolder)}</h3>
    <p>${partner ? filled(model.options, 'partner', 'name', linkTo(partner.recordName, personSummary(partner)?.fullName, model, fromFolder)) : `<span class="muted">${esc(siteText(model.options)('noPartners'))}</span>`}</p>
    ${kids.length ? `<p><strong>${esc(siteText(model.options)('children'))}</strong></p><ul>${kids.map((child) => {
      const summary = personSummary(child);
      return `<li>${linkTo(child.recordName, summary?.fullName, model, fromFolder)} <span class="muted">${esc(lifeSpanLabel(summary) || '')}</span></li>`;
    }).join('')}</ul>` : `<p class="muted">${esc(siteText(model.options)('noChildren'))}</p>`}
  </div>`;
}

export function placePage(place, model) {
  const summary = placeSummary(place);
  const events = [...model.personEvents, ...model.familyEvents].filter((event) => eventPlaceId(event) === place.recordName);
  return `<article>
    <h1>${esc(summary?.displayName || summary?.name || place.recordName)}</h1>
    ${summary?.geonameID ? `<p class="muted">${esc(siteText(model.options)('geoname', { id: summary.geonameID }))}</p>` : ''}
    ${isPrivateRecord(place) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${events.length ? `<h2>${esc(siteText(model.options)('eventsHere'))}</h2>${eventsTable(events, model, 'places')}` : `<p class="muted">${esc(siteText(model.options)('noEvents'))}</p>`}
    ${relatedSections(place.recordName, model, 'places')}
  </article>`;
}

export function sourcePage(source, model) {
  const summary = sourceSummary(source);
  const relations = model.sourceRelationsBySource.get(source.recordName) || [];
  return `<article>
    <h1>${esc(summary?.title || source.recordName)}</h1>
    ${summary?.date ? `<p class="muted">${esc(siteDate(model.options, summary.date))}</p>` : ''}
    ${isPrivateRecord(source) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${summary?.text ? `<h2>${esc(siteText(model.options)('sourceText'))}</h2><div class="card"><p>${esc(summary.text)}</p></div>` : ''}
    ${relations.length ? `<h2>${esc(siteText(model.options)('usedBy'))}</h2><div class="card"><ul>${relations.map((rel) => {
      const targetId = readRef(rel.fields?.target);
      return `<li>${linkTo(targetId, targetLabel(targetId, model), model, 'sources')}${citationDetail(rel, model)}</li>`;
    }).join('')}</ul></div>` : `<p class="muted">${esc(siteText(model.options)('noUses'))}</p>`}
    ${model.options.contentSections.relatedMedia && model.options.contentSections.media ? relatedMedia(source.recordName, model, 'sources') : ''}
  </article>`;
}

export function mediaPage(media, model) {
  const relations = model.mediaRelationsByMedia.get(media.recordName) || [];
  const assetHtml = mediaAssetHtml(media, model, 'media', 'media-preview');
  return `<article>
    <h1>${esc(mediaLabel(media))}</h1>
    <p class="muted">${esc(siteMediaKind(model.options, media))}</p>
    ${isPrivateRecord(media) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${assetHtml || mediaUrlHtml(media) || `<p class="muted">${esc(siteText(model.options)('noFile'))}</p>`}
    ${readField(media, ['description', 'userDescription', 'text'], '') ? `<h2>${esc(siteText(model.options)('description'))}</h2><div class="card"><p>${esc(readField(media, ['description', 'userDescription', 'text'], ''))}</p></div>` : ''}
    ${relations.length ? `<h2>${esc(siteText(model.options)('related'))}</h2><div class="card"><ul>${relations.map((rel) => {
      const targetId = readRef(rel.fields?.target);
      return `<li>${linkTo(targetId, targetLabel(targetId, model), model, 'media')}</li>`;
    }).join('')}</ul></div>` : ''}
    ${model.options.contentSections.relatedSources && model.options.contentSections.sources ? relatedSources(media.recordName, model, 'media') : ''}
  </article>`;
}

export function storyPage(story, model) {
  const sections = model.storySectionsByStory.get(story.recordName) || [];
  const relations = model.storyRelationsByStory.get(story.recordName) || [];
  return `<article>
    <h1>${esc(storyLabel(story))}</h1>
    ${readField(story, ['subtitle'], '') ? `<p class="muted">${esc(readField(story, ['subtitle'], ''))}</p>` : ''}
    ${isPrivateRecord(story) ? `<span class="badge">${esc(siteText(model.options)('private'))}</span>` : ''}
    ${readField(story, ['text', 'description', 'userDescription'], '') ? `<div class="card"><p>${esc(readField(story, ['text', 'description', 'userDescription'], ''))}</p></div>` : ''}
    ${sections.length ? sections.sort((a, b) => Number(readField(a, ['order'], 0)) - Number(readField(b, ['order'], 0))).map((section) => {
      const sectionRelations = model.storySectionRelationsBySection?.get(section.recordName) || [];
      const sources = sectionRelations.map((relation) => model.sourceById.get(readRef(relation.fields?.target))).filter(Boolean);
      const attachedMedia = sectionRelations.map((relation) => model.mediaById.get(readRef(relation.fields?.target))).filter(Boolean);
      return `<section><h2>${esc(readField(section, ['title', 'name'], ''))}</h2><div class="card"><p>${esc(readField(section, ['text', 'description'], ''))}</p>${attachedMedia.map((media) => mediaAssetHtml(media, model, 'stories', 'media-preview') || mediaUrlHtml(media)).join('')}${sources.length ? `<h3>${esc(siteText(model.options)('sources'))}</h3><ul>${sources.map((source) => `<li>${linkTo(source.recordName, sourceLabel(source), model, 'stories')}</li>`).join('')}</ul>` : ''}</div></section>`;
    }).join('') : ''}
    ${relations.length ? `<h2>${esc(siteText(model.options)('related'))}</h2><div class="card"><ul>${relations.map((rel) => {
      const targetId = readRef(rel.fields?.target);
      return `<li>${linkTo(targetId, targetLabel(targetId, model), model, 'stories')}</li>`;
    }).join('')}</ul></div>` : ''}
  </article>`;
}

function eventsTable(events, model, fromFolder) {
  const t = siteText(model.options);
  return `<table><thead><tr><th>${esc(t('type'))}</th><th>${esc(t('date'))}</th><th>${esc(t('time'))}</th><th>${esc(t('place'))}</th><th>${esc(t('address'))}</th><th>${esc(t('authority'))}</th><th>${esc(t('cause'))}</th><th>${esc(t('description'))}</th><th>${esc(t('sources'))}</th></tr></thead><tbody>${events.map((event) => {
    const placeId = eventPlaceId(event);
    const place = placeId ? model.placeById.get(placeId) : null;
    const placeText = place
      ? linkTo(place.recordName, placeLabel(place), model, fromFolder)
      : esc(readField(event, ['placeName', 'location'], ''));
    const sources = model.sourceRelationsByTarget.get(event.recordName) || [];
    return `<tr>
      <td>${esc(siteEventType(model.options, readField(event, ['conclusionType', 'eventType', 'type'], '')))}</td>
      <td>${esc(siteDate(model.options, readField(event, ['date'], '')))}</td>
      <td>${esc(readField(event, ['time'], ''))}</td>
      <td>${placeText}</td>
      <td>${esc(readField(event, ['address'], ''))}</td>
      <td>${esc(readField(event, ['agency', 'authority'], ''))}</td>
      <td>${esc(readField(event, ['cause'], ''))}</td>
      <td>${esc(readField(event, ['description', 'userDescription', 'text'], ''))}</td>
      <td>${sources.map((rel) => {
        const sourceId = readRef(rel.fields?.source);
        return linkTo(sourceId, sourceLabel(model.sourceById.get(sourceId)) || sourceId, model, fromFolder);
      }).join('<br>')}</td>
    </tr>`;
  }).join('')}</tbody></table>`;
}

function relatedSections(recordName, model, fromFolder) {
  return [
    model.options.contentSections.relatedStories && model.options.contentSections.stories ? relatedStories(recordName, model, fromFolder) : '',
    model.options.contentSections.relatedMedia && model.options.contentSections.media ? relatedMedia(recordName, model, fromFolder) : '',
    model.options.contentSections.relatedSources && model.options.contentSections.sources ? relatedSources(recordName, model, fromFolder) : '',
  ].filter(Boolean).join('');
}

function relatedStories(recordName, model, fromFolder) {
  const relations = model.storyRelationsByTarget.get(recordName) || [];
  if (!relations.length) return '';
  return `<h2>${esc(siteText(model.options)('stories'))}</h2><div class="card"><ul>${relations.map((rel) => {
    const storyId = readRef(rel.fields?.story);
    return `<li>${linkTo(storyId, storyLabel(model.storyById.get(storyId)) || storyId, model, fromFolder)}</li>`;
  }).join('')}</ul></div>`;
}

function relatedMedia(recordName, model, fromFolder) {
  const relations = model.mediaRelationsByTarget.get(recordName) || [];
  if (!relations.length) return '';
  return `<h2>${esc(siteText(model.options)('media'))}</h2><div class="media-grid">${relations.map((rel) => {
    const mediaId = readRef(rel.fields?.media);
    const media = model.mediaById.get(mediaId);
    if (!media) return '';
    return `<div class="card media-card">${mediaAssetHtml(media, model, fromFolder, 'thumb') || ''}<strong>${linkTo(mediaId, mediaLabel(media), model, fromFolder)}</strong><div class="muted">${esc(siteMediaKind(model.options, media))}</div></div>`;
  }).join('')}</div>`;
}

function relatedSources(recordName, model, fromFolder) {
  const relations = model.sourceRelationsByTarget.get(recordName) || [];
  if (!relations.length) return '';
  return `<h2>${esc(siteText(model.options)('sources'))}</h2><div class="card"><ul>${relations.map((rel) => {
    const sourceId = readRef(rel.fields?.source);
    return `<li>${linkTo(sourceId, sourceLabel(model.sourceById.get(sourceId)) || sourceId, model, fromFolder)}${citationDetail(rel, model)}</li>`;
  }).join('')}</ul></div>`;
}

function citationDetail(rel, model) {
  const page = readField(rel, ['page'], '');
  const text = readField(rel, ['citation', 'text'], '');
  const details = [page && siteText(model.options)('page', { page }), text].filter(Boolean).map(esc).join(' - ');
  return details ? ` <span class="muted">${details}</span>` : '';
}

function mediaAssetHtml(media, model, fromFolder, className) {
  const asset = (model.assetsByOwner.get(media.recordName) || []).find((item) => item.dataBase64);
  const path = asset ? model.assetPathById.get(asset.assetId) : null;
  if (!asset || !path) return '';
  const href = fromFolder ? `../${path}` : path;
  if (String(asset.mimeType || '').startsWith('image/')) {
    return `<img class="${attr(className)}" src="${attr(href)}" alt="${attr(mediaLabel(media))}">`;
  }
  return `<p><a href="${attr(href)}">${esc(siteText(model.options)('download', { name: asset.filename || siteText(model.options)('file') }))}</a></p>`;
}

function mediaUrlHtml(media) {
  const rawUrl = readField(media, ['url'], '');
  const url = safeUrl(rawUrl);
  return url ? `<p><a href="${attr(url)}">${esc(rawUrl)}</a></p>` : '';
}

function eventPlaceId(event) {
  return readRef(event.fields?.place) || readRef(event.fields?.assignedPlace);
}
