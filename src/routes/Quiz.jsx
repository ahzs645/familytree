/** Family quiz — questions made from the open tree. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleHelp, X } from 'lucide-react';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import {
  DEFAULT_QUIZ_SETTINGS,
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
  buildQuizQuestions,
  normalizeQuizSettings,
  readQuizStats,
  writeQuizStats,
} from '../lib/quizQuestions.js';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SegmentedButtons } from '../components/ui/SegmentedButtons.jsx';
import { Select } from '../components/ui/Select.jsx';

const LENGTHS = [5, 12, 20, 50];

export default function Quiz() {
  const { t, localization } = useTranslation();
  const [settings, setSettings] = useState(() => normalizeQuizSettings(DEFAULT_QUIZ_SETTINGS));
  // How many questions each category could ask. Null until counted.
  const [counts, setCounts] = useState(null);
  const [stats, setStats] = useState(() => readQuizStats());
  // The quiz being taken: { questions, answers }. Null on the start page.
  const [quiz, setQuiz] = useState(null);
  const [error, setError] = useState('');
  const num = (value) => formatInteger(value, localization);

  useEffect(() => {
    let current = true;
    buildQuizQuestions(getAppDataClient().records, { localization })
      .then((result) => { if (current) setCounts(result.counts); })
      .catch((failure) => {
        console.error(failure);
        if (current) setError(t('quiz.failed'));
      });
    return () => { current = false; };
  }, [localization, t]);

  const start = async () => {
    setError('');
    try {
      const { questions } = await buildQuizQuestions(getAppDataClient().records, { ...settings, localization });
      setQuiz({ questions, answers: [] });
    } catch (failure) {
      console.error(failure);
      setError(t('quiz.failed'));
    }
  };

  const onAnswer = (picked) => {
    const { questions, answers } = quiz;
    const question = questions[answers.length];
    const next = [...answers, { question, picked, correct: picked === question.correct }];
    setQuiz({ questions, answers: next });
    if (next.length === questions.length) setStats(writeQuizStats(next.filter((answer) => answer.correct).length, next.length));
  };

  const scoreText = (score, total) => t('quiz.score', { score: num(score), total: num(total) });
  let page;
  if (quiz && quiz.answers.length === quiz.questions.length) {
    page = (
      <Finished
        answers={quiz.answers}
        stats={stats}
        scoreText={scoreText}
        onAgain={() => setQuiz(null)}
        onMissed={(questions) => setQuiz({ questions, answers: [] })}
      />
    );
  } else if (quiz) {
    const at = quiz.answers.length;
    page = (
      <Question
        key={`${at}-${quiz.questions[at].id}`}
        question={quiz.questions[at]}
        progress={at / quiz.questions.length}
        position={t('quiz.position', { current: num(at + 1), total: num(quiz.questions.length) })}
        last={at === quiz.questions.length - 1}
        onAnswer={onAnswer}
      />
    );
  } else {
    page = <Start settings={settings} setSettings={setSettings} counts={counts} stats={stats} scoreText={scoreText} error={error} onStart={start} />;
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.quiz')}
        actions={quiz ? <Button size="md" onClick={() => setQuiz(null)}>{t('quiz.stop')}</Button> : null}
      />
      {page}
    </div>
  );
}

function Page({ children }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>
  );
}

function Start({ settings, setSettings, counts, stats, scoreText, error, onStart }) {
  const { t, localization } = useTranslation();
  const num = (value) => formatInteger(value, localization);
  const available = counts ? settings.categories.reduce((sum, id) => sum + counts[id], 0) : 0;
  const update = (patch) => setSettings((now) => normalizeQuizSettings({ ...now, ...patch }));

  if (counts && !Object.values(counts).some(Boolean)) {
    return <EmptyState icon={CircleHelp} title={t('quiz.emptyTitle')} description={t('quiz.emptyBody')} action={{ label: t('nav.persons'), to: '/persons' }} />;
  }
  return (
    <Page>
      <section className="rounded-xl bg-card p-4">
        <h2 className="text-base font-semibold">{t('quiz.about')}</h2>
        <div className="-mx-2 mt-2 grid sm:grid-cols-2">
          {QUIZ_CATEGORIES.map((id) => {
            const on = settings.categories.includes(id);
            const count = counts?.[id];
            const none = count === 0;
            return (
              <label key={id} className={cn('flex min-h-11 items-center gap-3 rounded-md px-2 text-sm', none ? 'text-muted-foreground' : 'cursor-pointer hover:bg-accent')}>
                <input
                  type="checkbox"
                  checked={on && !none}
                  // The last one stays on: a quiz about nothing cannot start.
                  disabled={none || (on && settings.categories.length === 1)}
                  onChange={() => update({ categories: on ? settings.categories.filter((item) => item !== id) : [...settings.categories, id] })}
                />
                <span className="flex-1">{t(`quiz.category.${id}`)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{count == null ? '' : num(count)}</span>
              </label>
            );
          })}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm">{t('quiz.length')}</span>
            <Select
              value={String(settings.questionCount)}
              onChange={(value) => update({ questionCount: Number(value) })}
              ariaLabel={t('quiz.length')}
              options={LENGTHS.map((count) => ({ value: String(count), label: t('quiz.questions', { count, formatted: num(count) }) }))}
            />
          </label>
          <div>
            <span className="mb-1 block text-sm">{t('quiz.difficulty.label')}</span>
            <SegmentedButtons
              value={settings.difficulty}
              onChange={(difficulty) => update({ difficulty })}
              ariaLabel={t('quiz.difficulty.label')}
              options={QUIZ_DIFFICULTIES.map((id) => ({ value: id, label: t(`quiz.difficulty.${id}`) }))}
              className="h-10"
            />
          </div>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{t(`quiz.difficulty.${settings.difficulty}Hint`)}</p>
        {error ? <p role="alert" className="mt-3 text-sm text-destructive-text">{error}</p> : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="primary" size="md" onClick={onStart} disabled={!available}>{t('quiz.start')}</Button>
          <span className="text-sm text-muted-foreground">
            {counts ? t('quiz.available', { count: available, formatted: num(available) }) : t('quiz.counting')}
          </span>
        </div>
      </section>
      {stats.lastTotal ? (
        <p className="mt-3 px-4 text-sm text-muted-foreground">
          {t('quiz.last', { score: scoreText(stats.lastScore, stats.lastTotal) })} · {t('quiz.best', { score: scoreText(stats.bestScore, stats.bestTotal) })}
        </p>
      ) : null}
    </Page>
  );
}

function Photo({ src }) {
  return src ? <img src={src} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : null;
}

function Question({ question, progress, position, last, onAnswer }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState(null);
  const nextRef = useRef(null);
  useEffect(() => { if (picked) nextRef.current?.focus(); }, [picked]);

  return (
    <Page>
      <div className="mb-2 flex justify-between gap-3 text-sm text-muted-foreground">
        <span>{t(`quiz.category.${question.category}`)}</span>
        <span className="tabular-nums">{position}</span>
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
      </div>
      <section className="rounded-xl bg-card p-4">
        <div className="flex items-center gap-3">
          <Photo src={question.subject?.thumbnail} />
          <h2 className="text-lg font-semibold" dir="auto">{question.prompt}</h2>
        </div>
        <div className="mt-4 space-y-2">
          {question.choices.map((choice) => {
            const right = picked && choice === question.correct;
            const wrong = picked === choice && !right;
            return (
              <button
                key={choice}
                type="button"
                disabled={Boolean(picked)}
                onClick={() => setPicked(choice)}
                className={cn(
                  'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm',
                  right ? 'bg-success/15 font-medium text-success-text' : wrong ? 'bg-destructive/15 text-destructive-text' : 'bg-secondary enabled:hover:bg-accent',
                )}
              >
                <Photo src={question.choiceMeta?.[choice]?.thumbnail} />
                <span className="min-w-0 flex-1 break-words"><bdi>{choice}</bdi></span>
                {right ? <Check size={18} aria-hidden="true" className="shrink-0" /> : null}
                {wrong ? <X size={18} aria-hidden="true" className="shrink-0" /> : null}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex min-h-10 flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm">
            {picked ? (picked === question.correct ? t('quiz.right') : t('quiz.wrong', { answer: question.correct })) : ''}
          </p>
          {picked ? (
            <Button ref={nextRef} variant="primary" size="md" onClick={() => onAnswer(picked)}>{t(last ? 'quiz.finish' : 'common.next')}</Button>
          ) : null}
        </div>
      </section>
    </Page>
  );
}

function Finished({ answers, stats, scoreText, onAgain, onMissed }) {
  const { t } = useTranslation();
  const missed = useMemo(() => answers.filter((answer) => !answer.correct), [answers]);
  return (
    <Page>
      <section className="rounded-xl bg-card p-4">
        <h2 className="text-base font-semibold">{t('quiz.result', { score: scoreText(answers.length - missed.length, answers.length) })}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('quiz.best', { score: scoreText(stats.bestScore, stats.bestTotal) })}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" size="md" onClick={onAgain}>{t('quiz.again')}</Button>
          {missed.length ? <Button size="md" onClick={() => onMissed(missed.map((answer) => answer.question))}>{t('quiz.missed')}</Button> : null}
        </div>
      </section>
      <ul className="mt-4 divide-y divide-border rounded-xl bg-card px-4">
        {answers.map(({ question, picked, correct }) => (
          <li key={question.id} className="flex gap-3 py-3 text-sm">
            {correct
              ? <Check size={18} aria-label={t('quiz.right')} className="shrink-0 text-success-text" />
              : <X size={18} aria-label={t('quiz.wrongShort')} className="shrink-0 text-destructive-text" />}
            <div className="min-w-0">
              <p className="font-medium" dir="auto">{question.prompt}</p>
              <p className="text-muted-foreground"><bdi>{question.correct}</bdi></p>
              {correct ? null : <p className="text-muted-foreground">{t('quiz.yourAnswer', { answer: picked })}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Page>
  );
}
