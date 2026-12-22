/**
 * The sentences of the written reports, put together per language.
 *
 * A builder says what happened ({ id: 'born', name, gender, date, place });
 * the words come from reports.say.*. Arabic and Vietnamese change with the
 * person's gender, and English says he, she or the name, so each sentence has
 * an `m`, an `f` and a `u` form.
 */
import { Gender } from '../../models/constants.js';
import { gregorianDateText } from '../genealogyDate.js';
import { parseEventDate } from '../../utils/formatDate.js';
import { formatInteger, formatList } from '../i18n.js';

export function writeSentence(say, tools) {
  const { t, localization, date, detail, type } = tools;
  const locale = localization || undefined;
  const form = say.gender === Gender.Male ? 'm' : say.gender === Gender.Female ? 'f' : 'u';
  const write = (id, params = {}) => t(`reports.say.${id}.${form}`, { name: say.name, ...params });
  const when = whenText(say.date, t, date);
  const where = say.place ? t('reports.say.where', { place: say.place }) : '';
  const names = say.names?.length ? formatList(say.names, locale) : '';

  switch (say.id) {
    case 'born':
    case 'christened':
    case 'buried':
      return write(say.id, { when, where });
    case 'died': {
      const age = yearsBetween(say.birth, say.date);
      return write(age == null ? 'died' : 'diedAged', { when, where, age: age == null ? '' : formatInteger(age, locale) });
    }
    case 'educated':
      return write('educated', { where, detail: say.detail ? ` (${detail(say.detail)})` : '' });
    case 'lived':
      return say.place ? write('lived', { when, where }) : write('livedUnknown', { when });
    case 'worked':
      return say.detail ? write('worked', { when, work: detail(say.detail) }) : write('workedUnknown', { when });
    case 'married':
      return write('married', { partner: type(say.partner), when });
    case 'childOf':
      return write('childOf', { parents: names });
    case 'siblings':
      return write('siblings', { names });
    case 'children':
      return t('reports.say.children', { names });
    case 'cause':
      return t('reports.say.cause', { cause: say.cause });
    case 'deathAgency':
      return t('reports.say.deathAgency', { agency: say.agency });
    case 'life': {
      const dates = [
        say.birth ? t('reports.say.bornShort', { date: date(say.birth) }) : '',
        say.death ? t('reports.say.diedShort', { date: date(say.death) }) : '',
      ].filter(Boolean);
      const name = type(say.name);
      const line = dates.length ? `${name} (${formatList(dates, locale, 'unit')})` : name;
      return say.relation ? `${type(say.relation)}: ${line}` : line;
    }
    case 'record': {
      const parts = [
        say.agency ? t('reports.say.recordedBy', { agency: say.agency }) : '',
        say.cause ? t('reports.say.recordCause', { cause: say.cause }) : '',
      ].filter(Boolean);
      return `${type(say.type)}: ${parts.join(' · ')}`;
    }
    default:
      return '';
  }
}

/** "on 4 June 1930", or "in 1930" when only the year or month is known. */
function whenText(raw, t, date) {
  if (!raw) return '';
  const parts = parseEventDate(gregorianDateText(raw));
  return t(parts?.day ? 'reports.say.onDate' : 'reports.say.inDate', { date: date(raw) });
}

function yearsBetween(from, to) {
  const a = parseEventDate(gregorianDateText(from || ''));
  const b = parseEventDate(gregorianDateText(to || ''));
  if (a?.year == null || b?.year == null) return null;
  const beforeBirthday = a.month && b.month
    && (b.month < a.month || (b.month === a.month && a.day && b.day && b.day < a.day));
  const years = b.year - a.year - (beforeBirthday ? 1 : 0);
  return years < 0 ? null : years;
}
