/**
 * The words on the pages of a published website. They follow the language
 * chosen for the site, which need not be the language of the app.
 */
import { catalogLabelsIn, normalizeConclusionTypeId, FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES } from '../catalogs.js';
import { formatInteger, getCurrentLocalization } from '../i18n.js';
import { translate } from '../translate.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { humanizeType } from '../../utils/humanizeType.js';

/** `options` are the normalized site options, which carry locale and calendar. */
export function siteText(options) {
  return (key, params = {}) => translate(`websitePages.${key}`, params, { localization: options });
}

export function countText(options, key, count) {
  return siteText(options)(key, { count, formatted: formatInteger(count, options) });
}

export function siteDate(options, raw) {
  return raw ? formatEventDate(raw, options) || String(raw) : '';
}

export function siteEventType(options, raw) {
  const id = normalizeConclusionTypeId(raw);
  return catalogLabelsIn(options.locale)[id]
    || [...PERSON_EVENT_TYPES, ...FAMILY_EVENT_TYPES].find((type) => type.id === id)?.label
    || humanizeType(raw)
    || siteText(options)('event');
}

const MEDIA_KINDS = {
  MediaPicture: 'picture', MediaPDF: 'document', MediaURL: 'link', MediaAudio: 'recording', MediaVideo: 'video',
};

export function siteMediaKind(options, media) {
  return siteText(options)(MEDIA_KINDS[media.recordType] || 'file');
}

/** Messages for the person making the website, in the language of the app. */
export function appText(key, params = {}) {
  const localization = getCurrentLocalization();
  const formatted = params.count == null ? {} : { formatted: formatInteger(params.count, localization) };
  return translate(`websites.${key}`, { ...formatted, ...params }, { localization });
}
