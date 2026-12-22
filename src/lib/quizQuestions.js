import { formatInteger, getCurrentLocalization } from './i18n.js';
import { isNoName } from './noName.js';
import { refToRecordName } from './recordRef.js';
import { readConclusionType } from './schema.js';
import { translate } from './translate.js';
import { formatEventDate, parseEventDate } from '../utils/formatDate.js';
import { personSummary, placeSummary } from '../models/index.js';

const QUIZ_STORAGE_KEY = 'cloudtreeweb.familyQuiz.stats';
/** Named by `quiz.category.<id>` in the locales. */
export const QUIZ_CATEGORIES = Object.freeze(['birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'age', 'parents', 'marriage', 'children']);
export const QUIZ_DIFFICULTIES = Object.freeze(['easy', 'normal', 'hard']);

export const DEFAULT_QUIZ_SETTINGS = Object.freeze({
  questionCount: 12,
  difficulty: 'normal',
  categories: QUIZ_CATEGORIES,
});

const CHOICE_COUNT = 4;

function defaultRandom() {
  return Math.random();
}

export function normalizeQuizSettings(settings = {}) {
  const categories = Array.isArray(settings.categories)
    ? settings.categories.filter((category) => QUIZ_CATEGORIES.includes(category))
    : DEFAULT_QUIZ_SETTINGS.categories;
  const difficulty = QUIZ_DIFFICULTIES.includes(settings.difficulty)
    ? settings.difficulty
    : DEFAULT_QUIZ_SETTINGS.difficulty;
  const questionCount = Math.max(3, Math.min(50, Number(settings.questionCount) || DEFAULT_QUIZ_SETTINGS.questionCount));
  return {
    questionCount,
    difficulty,
    categories: categories.length ? categories : DEFAULT_QUIZ_SETTINGS.categories,
  };
}

export function shuffle(arr, random = defaultRandom) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fieldValue(record, ...names) {
  for (const name of names) {
    const value = record?.fields?.[name]?.value;
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  return '';
}

export function yearFrom(value) {
  return parseEventDate(value)?.year ? String(parseEventDate(value).year) : '';
}

export function quizDateAnswer(value, difficulty = 'normal', localization = undefined) {
  if (!value) return '';
  if (difficulty === 'easy') return yearFrom(value) || String(value);
  return formatEventDate(value, localization);
}

function normalizeAnswer(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function uniqueValues(values) {
  const seen = new Set();
  const out = [];
  for (const value of values.map(normalizeAnswer).filter(Boolean)) {
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function ageAtDeath(person) {
  const birthYear = Number(yearFrom(fieldValue(person, 'cached_birthDate', 'birthDate')));
  const deathYear = Number(yearFrom(fieldValue(person, 'cached_deathDate', 'deathDate')));
  if (!birthYear || !deathYear || deathYear < birthYear) return null;
  return deathYear - birthYear;
}

/** Wrong answers for `correct`, or null when there are too few for a question. */
function wrongAnswers(correct, pool) {
  if (!correct) return null;
  const key = normalizeAnswer(correct).toLocaleLowerCase();
  const others = pool.filter((value) => value.toLocaleLowerCase() !== key);
  return others.length >= CHOICE_COUNT - 1 ? others : null;
}

/**
 * Everything that could be asked about these records, as
 * `{ id, category, prompt, correct, wrong, subject, choiceMeta? }`. Choosing and
 * shuffling answers is left for the few that are asked.
 */
function collectCandidates({ persons = [], families = [], childRelations = [], places = [], events = [] }, { difficulty, localization }) {
  const t = (key, params) => translate(`quiz.${key}`, params, { localization });
  const counted = (key, count) => t(key, { count, formatted: formatInteger(count, localization) });
  const placeById = new Map(places.map((place) => [place.recordName, place]));
  const placeText = (ref) => {
    const summary = placeSummary(placeById.get(refToRecordName(ref)));
    return summary?.displayName || summary?.name || '';
  };
  const eventPlace = new Map();
  for (const event of events) {
    const key = `${refToRecordName(event.fields?.person?.value)}:${readConclusionType(event)}`;
    const text = placeText(event.fields?.assignedPlace?.value || event.fields?.place?.value);
    if (text && !eventPlace.has(key)) eventPlace.set(key, text);
  }
  const date = (record, ...names) => quizDateAnswer(fieldValue(record, ...names), difficulty, localization);

  // A question about somebody without a name has no answer worth knowing.
  const people = persons.map((person) => {
    const summary = personSummary(person);
    return {
      id: person.recordName,
      name: summary?.fullName || '',
      thumbnail: summary?.thumbnail || '',
      gender: Number(person.fields?.gender?.value ?? summary?.gender),
      birthDate: date(person, 'cached_birthDate', 'birthDate'),
      deathDate: date(person, 'cached_deathDate', 'deathDate'),
      birthPlace: placeText(person.fields?.birthPlace?.value) || eventPlace.get(`${person.recordName}:Birth`) || '',
      deathPlace: placeText(person.fields?.deathPlace?.value) || eventPlace.get(`${person.recordName}:Death`) || '',
      age: ageAtDeath(person),
    };
  }).filter((person) => !isNoName(person.name));
  const personById = new Map(people.map((person) => [person.id, person]));
  const familyById = new Map(families.map((family) => [family.recordName, family]));
  const familyOf = new Map();
  const childCount = new Map();
  for (const relation of childRelations) {
    const child = refToRecordName(relation.fields?.child?.value);
    const family = refToRecordName(relation.fields?.family?.value);
    if (!child || !family) continue;
    familyOf.set(child, family);
    childCount.set(family, (childCount.get(family) || 0) + 1);
  }

  const pool = (field) => uniqueValues(people.map((person) => person[field]));
  const pools = { birthDate: pool('birthDate'), birthPlace: pool('birthPlace'), deathDate: pool('deathDate'), deathPlace: pool('deathPlace') };
  const ages = [...new Set(people.map((person) => person.age).filter((age) => age != null))];
  const names = [0, 1].map((gender) => uniqueValues(people.filter((person) => person.gender === gender).map((person) => person.name)));
  const marriageDates = uniqueValues(families.map((family) => date(family, 'cached_marriageDate', 'marriageDate')));
  const childCounts = uniqueValues(families.map((family) => counted('childCount', childCount.get(family.recordName) || 0)));
  const choiceMeta = Object.fromEntries(people.map((person) => [person.name, { thumbnail: person.thumbnail }]));

  const candidates = [];
  const add = (candidate, correct, wrongPool) => {
    const wrong = wrongAnswers(correct, wrongPool);
    if (wrong) candidates.push({ ...candidate, correct: normalizeAnswer(correct), wrong });
  };

  for (const person of people) {
    const subject = { name: person.name, thumbnail: person.thumbnail };
    for (const category of ['birthDate', 'birthPlace', 'deathDate', 'deathPlace']) {
      add({ id: `${category}-${person.id}`, category, prompt: t(`ask.${category}`, { name: person.name }), subject }, person[category], pools[category]);
    }
    if (person.age != null) {
      const spread = difficulty === 'hard' ? 10 : 25;
      const others = ages.filter((age) => age !== person.age);
      const close = others.filter((age) => Math.abs(age - person.age) <= spread);
      add(
        { id: `age-${person.id}`, category: 'age', prompt: t('ask.age', { name: person.name }), subject },
        counted('years', person.age),
        (close.length >= CHOICE_COUNT - 1 ? close : others).map((age) => counted('years', age)),
      );
    }
    const family = familyById.get(familyOf.get(person.id));
    for (const [gender, field, question] of [[0, 'man', 'father'], [1, 'woman', 'mother']]) {
      const parent = personById.get(refToRecordName(family?.fields?.[field]?.value));
      if (parent) add({ id: `${question}-${person.id}`, category: 'parents', prompt: t(`ask.${question}`, { name: person.name }), subject, choiceMeta }, parent.name, names[gender]);
    }
  }
  for (const family of families) {
    const man = personById.get(refToRecordName(family.fields?.man?.value));
    const woman = personById.get(refToRecordName(family.fields?.woman?.value));
    if (!man || !woman) continue;
    const couple = { man: man.name, woman: woman.name };
    add({ id: `marriage-${family.recordName}`, category: 'marriage', prompt: t('ask.marriage', couple) }, date(family, 'cached_marriageDate', 'marriageDate'), marriageDates);
    add({ id: `children-${family.recordName}`, category: 'children', prompt: t('ask.children', couple) }, counted('childCount', childCount.get(family.recordName) || 0), childCounts);
  }
  return candidates;
}

function askQuestion({ wrong, ...candidate }, { difficulty, random }) {
  const shuffled = shuffle(wrong, random);
  // Fewer different wrong answers come up again and again on "easy".
  const others = uniqueValues(difficulty === 'easy' ? shuffled.slice(0, 6) : shuffled).slice(0, CHOICE_COUNT - 1);
  return { ...candidate, choices: shuffle([candidate.correct, ...others], random) };
}

/**
 * `counts` is how many questions each category could ask, whatever the number
 * of questions in one quiz; `available` is their sum over the chosen ones.
 */
export function buildQuizQuestionsFromRecords(records, options = {}) {
  const settings = normalizeQuizSettings(options);
  const random = options.random || defaultRandom;
  const localization = options.localization || getCurrentLocalization();
  const candidates = collectCandidates(records, { ...settings, localization });
  const counts = Object.fromEntries(QUIZ_CATEGORIES.map((category) => [category, 0]));
  for (const candidate of candidates) counts[candidate.category] += 1;
  const chosen = candidates.filter((candidate) => settings.categories.includes(candidate.category));
  const questions = shuffle(chosen, random).slice(0, settings.questionCount)
    .map((candidate) => askQuestion(candidate, { ...settings, random }));
  return { questions, counts, available: chosen.length };
}

async function loadQuizData(db) {
  const [personResult, familyResult, childRelResult, placeResult, eventResult] = await Promise.all([
    db.query('Person', { limit: 100000 }),
    db.query('Family', { limit: 100000 }),
    db.query('ChildRelation', { limit: 100000 }),
    db.query('Place', { limit: 100000 }),
    db.query('PersonEvent', { limit: 100000 }),
  ]);
  return {
    persons: personResult.records,
    families: familyResult.records,
    childRelations: childRelResult.records,
    places: placeResult.records,
    events: eventResult.records,
  };
}

export async function buildQuizQuestions(db, settings = DEFAULT_QUIZ_SETTINGS) {
  return buildQuizQuestionsFromRecords(await loadQuizData(db), settings);
}

export function readQuizStats(storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage.getItem(QUIZ_STORAGE_KEY)) || { bestScore: 0, bestTotal: 0, lastScore: 0, lastTotal: 0 };
  } catch {
    return { bestScore: 0, bestTotal: 0, lastScore: 0, lastTotal: 0 };
  }
}

export function writeQuizStats(score, total, storage = globalThis.localStorage) {
  const prev = readQuizStats(storage);
  const bestPct = prev.bestTotal ? prev.bestScore / prev.bestTotal : -1;
  const nextPct = total ? score / total : 0;
  const next = {
    lastScore: score,
    lastTotal: total,
    bestScore: nextPct >= bestPct ? score : prev.bestScore,
    bestTotal: nextPct >= bestPct ? total : prev.bestTotal,
  };
  storage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(next));
  return next;
}
