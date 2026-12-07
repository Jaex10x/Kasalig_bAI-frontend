import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DIFFICULTY_LABELS, LESSONS, SEVERITIES, TOPICS, competencyById } from '../../data/curriculum';
import { insightKey, missedIn } from '../../hooks/useGapInsights';
import { courseLabel } from '../../data/bsitCurriculum';
import { hasNotes } from '../../data/notes';
import { CHECK_PASS, CHECK_SIZE, MASTERY, PRACTICE_GOAL, gapSummary, gapTypeForScore, isOpenGap, severityFor } from '../../lib/engine';
import { courseTopicGroups } from '../../lib/courseScope';
import { formatDate, useStudentProgress } from '../../hooks/dashboardHooks';
import { EmptyState, GapTypeChip, LangToggle, SeverityChip } from '../../components/dashboard/DashWidgets';
import { BookIcon, CheckIcon, FlagIcon, LockIcon, PencilIcon, SearchIcon } from '../../components/dashboard/DashIcons';
import useOpenResource, { isUploaded, openHint, resourceMeta } from '../../hooks/useOpenResource';

/* ---------------------------------------------------------------------------
 * The personalized learning path. Each open gap is drawn as a centered,
 * top-to-bottom flow of three stages:
 *
 *   Gaps → Guide & Notes → Final Practice
 *
 * Final Practice holds the practice set and the mastery check that closes the
 * gap. Gaps are ordered so prerequisites come first.
 * ------------------------------------------------------------------------- */

/* --- One stage of the flow ------------------------------------------------ */

const STAGE_PILL = { done: 'Done', current: 'Next step', waiting: 'Up next' };

function Stage({ step, icon: Icon, title, state, reached, doneLabel = STAGE_PILL.done, status, children }) {
  return (
    <li className={`kd-flow-stage is-${state} ${reached ? 'is-reached' : ''}`}>
      <span className="kd-flow-badge" aria-hidden="true">
        <Icon size={24} />
        {state === 'done' && (
          <span className="kd-flow-check">
            <CheckIcon size={12} />
          </span>
        )}
      </span>
      <p className="kd-flow-step">Step {step}</p>
      <h3 className="kd-flow-title">{title}</h3>
      <span className={`kd-flow-pill is-${state}`}>{state === 'done' ? doneLabel : STAGE_PILL[state]}</span>
      {status && <p className="kd-flow-status">{status}</p>}
      {children}
    </li>
  );
}

/* --- One gap, drawn as a centered flow ------------------------------------ */

/* --- Step 1: what exactly the student got wrong ---------------------------- */

const MISSES_SHOWN = 3;

/**
 * The student's own gap, from the quiz that found it: where and when, the score, the skills
 * (competencies) they missed, and the questions they got wrong. Uses Kasalig AI's explanation
 * when the gap report has already fetched one.
 */
function GapStatement({ topic, attempt, pct, insight }) {
  if (!attempt) return <p className="kd-flow-status">You scored {pct}% on {topic.name}.</p>;

  const score = attempt.topics?.find((t) => t.id === topic.id);
  const missed = missedIn(attempt, topic.id);
  const skills = [...new Set(missed.map((m) => m.competencyId))].map(competencyById).filter(Boolean);
  const when = formatDate(attempt.takenAt, { day: 'numeric', month: 'short' });

  return (
    <div className="kd-flow-gap">
      <p className="kd-flow-gap-from">
        From <b>{attempt.title ?? 'your quiz'}</b>
        {when && ` · ${when}`}
      </p>
      <p className="kd-flow-gap-score">
        {score ? (
          <>
            <b>{score.correct}</b> of {score.total} right on {topic.name} ({pct}%)
          </>
        ) : (
          `${pct}% on ${topic.name}`
        )}
      </p>
      {insight?.explanation && <p className="kd-flow-gap-ai">{insight.explanation}</p>}

      {skills.length > 0 && (
        <div className="kd-flow-gap-block">
          <p className="kd-flow-gap-label">Skill{skills.length === 1 ? '' : 's'} you missed</p>
          <ul className="kd-flow-gap-skills">
            {skills.map((c) => (
              <li key={c.id}>{c.text}</li>
            ))}
          </ul>
        </div>
      )}

      {missed.length > 0 && (
        <div className="kd-flow-gap-block">
          <p className="kd-flow-gap-label">Questions you got wrong</p>
          <ul className="kd-gap-misses">
            {missed.slice(0, MISSES_SHOWN).map((m, i) => (
              <li key={`${m.questionId}-${i}`}>
                <p className="kd-gap-miss-q">{m.prompt}</p>
                <p className="kd-gap-miss-a">
                  <span className="is-wrong">You: {m.response || 'no answer'}</span>
                  <span className="is-right">Answer: {m.correctAnswer}</span>
                </p>
              </li>
            ))}
          </ul>
          {missed.length > MISSES_SHOWN && (
            <Link to={`/dashboard/results/${attempt.id}`} className="kd-flow-link kd-small">
              See all {missed.length} in the gap report
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function PathwayCard({ item, lang, student, attempt }) {
  const { topic, gap, practice, waitingOn } = item;
  const insight = attempt ? student.aiInsights?.[insightKey(attempt.id, lang)]?.topics?.[topic.id] : null;
  const lesson = LESSONS[topic.id]?.[lang] ?? LESSONS[topic.id]?.en;
  const checkStep = item.steps[2];
  const [lessonOpen, setLessonOpen] = useState(false);

  // Same rule as the gap report: the type follows the score, so older results read correctly.
  const type = gapTypeForScore(gap.type, item.pct);
  const severity = severityFor(item.pct, type);

  const done = {
    gaps: waitingOn.length === 0,
    guide: Boolean(practice.lessonRead),
    final: false, // passing the mastery check closes the gap, and it leaves the path
  };
  const current = ['gaps', 'guide', 'final'].find((k) => !done[k]);
  const stateOf = (k) => (done[k] ? 'done' : k === current ? 'current' : 'waiting');
  const hasPrereqs = (topic.prereqs ?? []).length > 0;
  const lessonId = `kd-lesson-${topic.id}`;
  const resources = clickableResources(item.resources);
  const { open, opening } = useOpenResource();

  return (
    <article className="kd-card kd-way-card" id={`gap-${topic.id}`}>
      <header className="kd-way-head">
        <h2 className="kd-lp-title">{topic.name}</h2>
        <div className="kd-chip-row">
          <GapTypeChip type={type} />
          <SeverityChip severity={severity} />
        </div>
        <p className="kd-lp-summary">{gapSummary(type, topic.name, waitingOn.map((t) => t.name))}</p>
      </header>

      <ol className="kd-flow" aria-label={`Learning path for ${topic.name}`}>
        <Stage step={1} icon={SearchIcon} title="Gaps" state={stateOf('gaps')} doneLabel="Found">
          <GapStatement topic={topic} attempt={attempt} pct={item.pct} insight={insight} />
          <p className="kd-flow-status">
            {waitingOn.length ? (
              <>
                Close{' '}
                {waitingOn.map((t, i) => (
                  <span key={t.id}>
                    {i > 0 && ' and '}
                    <a href={`#gap-${t.id}`} className="kd-flow-link">{t.name}</a>
                  </span>
                ))}{' '}
                first. It comes before this topic.
              </>
            ) : hasPrereqs ? (
              'Your prerequisites are solid.'
            ) : (
              'No prerequisites needed.'
            )}
          </p>
        </Stage>

        <Stage
          step={2}
          icon={BookIcon}
          title="Guide & Notes"
          state={stateOf('guide')}
          reached={done.gaps}
          status={practice.lessonRead ? 'Lesson read. Open the study guide any time.' : 'Read the 2-min lesson, then your study guide.'}
        >
          <div className="kd-flow-actions">
            {lesson && (
              <button
                type="button"
                className={`kd-lp-btn ${current === 'guide' ? 'is-primary' : ''}`}
                aria-expanded={lessonOpen}
                aria-controls={lessonId}
                onClick={() => setLessonOpen((o) => !o)}
              >
                {lessonOpen ? 'Hide lesson' : practice.lessonRead ? 'Read again' : 'Read the lesson'}
              </button>
            )}
            {hasNotes(topic.id) && (
              <Link to={`/dashboard/notes/${topic.id}`} className="kd-lp-btn">
                Notes
              </Link>
            )}
            <Link
              to={`/dashboard/guide/${topic.id}?attempt=${gap.attemptId}`}
              className={`kd-lp-btn ${current === 'guide' && !lesson ? 'is-primary' : ''}`}
            >
              Study guide
            </Link>
          </div>

          {lesson && lessonOpen && (
            <div id={lessonId} className="kd-way-lesson" lang={lang === 'en' ? 'en' : lang === 'fil' ? 'fil' : 'ceb'}>
              <p>{lesson.summary}</p>
              <ol>
                {lesson.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {!practice.lessonRead && (
                <button
                  type="button"
                  className="kd-lp-btn is-primary"
                  onClick={() => {
                    student.markLessonRead(topic.id, gap.attemptId);
                    setLessonOpen(false);
                  }}
                >
                  Mark as read
                </button>
              )}
            </div>
          )}

          {resources.length > 0 && (
            <ul className="kd-way-res">
              {resources.map((r) => {
                const label = `${isUploaded(r) ? resourceMeta(r).replaceAll(' · ', ', ') : r.type}${r.minutes ? `, ${r.minutes} min` : ''}${
                  r.builtIn ? '' : ', from your teacher'
                }`;
                return (
                  <li key={r.id ?? r.title}>
                    {isUploaded(r) ? (
                      <button type="button" className="kd-link-btn" onClick={() => open(r)} disabled={opening === r.id}>
                        {opening === r.id ? `Opening ${r.title}…` : r.title}
                        <span className="kd-sr-only">{openHint(r)}</span>
                      </button>
                    ) : r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>
                    ) : (
                      <span>{r.title}</span>
                    )}{' '}
                    <span className="kd-lp-status">({label})</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Stage>

        <Stage step={3} icon={FlagIcon} title="Final Practice" state={stateOf('final')} reached={done.gaps && done.guide}>
          <div className="kd-flow-split">
            <div className={`kd-flow-part ${practice.done ? 'is-done' : ''}`}>
              <p className="kd-flow-part-title">
                <PencilIcon size={15} /> Practice
                {practice.done && <CheckIcon size={13} />}
              </p>
              <p className="kd-flow-status">
                {practice.done
                  ? `Done · ${practice.correct}/${practice.answered} correct`
                  : `${DIFFICULTY_LABELS[practice.level]} · ${practice.goal} of ${PRACTICE_GOAL} right at Medium or Hard`}
              </p>
              <Link
                to={`/dashboard/practice/${topic.id}`}
                className={`kd-lp-btn ${current === 'final' && !practice.done ? 'is-primary' : ''}`}
              >
                {practice.done ? 'Practice more' : practice.answered ? 'Continue' : 'Start'}
              </Link>
            </div>
            <div className="kd-flow-part">
              <p className="kd-flow-part-title">
                <LockIcon size={15} /> Mastery check
              </p>
              <p className="kd-flow-status">
                {checkStep.locked
                  ? waitingOn.length
                    ? 'Opens after the prerequisite gap is closed'
                    : 'Opens when practice is done'
                  : `${CHECK_SIZE} questions · get ${CHECK_PASS} right to close this gap`}
              </p>
              {checkStep.locked ? (
                <span className="kd-lp-btn" aria-disabled="true">Not yet</span>
              ) : (
                <Link to={`/dashboard/check/${topic.id}`} className="kd-lp-btn is-primary">
                  Take the check
                </Link>
              )}
            </div>
          </div>
          {item.lastCheck && (
            <p className="kd-lp-note">Last mastery check: {item.lastCheck.pct}%. A little more practice, then try again.</p>
          )}
        </Stage>
      </ol>
    </article>
  );
}

/** Materials a student can open: anything with a link, and whatever their teacher shared. */
const clickableResources = (resources) => resources.filter((r) => r.url || !r.builtIn);

/** Where the student stands on one topic, for the roadmap. */
function roadState(s) {
  if (isOpenGap(s)) return { id: 'gap', label: `Gap · ${SEVERITIES[s.gap.severity]?.label ?? 'open'}` };
  if (s?.closed) return { id: 'done', label: 'Gap closed' };
  if (s?.pct >= MASTERY) return { id: 'done', label: `Mastered · ${s.pct}%` };
  if (s?.pct != null) return { id: 'progress', label: `${s.pct}%` };
  return { id: 'new', label: 'Not started' };
}

/** One course from its first topic to its last, each with notes and a study guide. */
function CourseRoadmap({ course, topics, status }) {
  const states = topics.map((t) => roadState(status[t.id]));
  const mastered = states.filter((s) => s.id === 'done').length;
  const hereIndex = states.findIndex((s) => s.id !== 'done');

  return (
    <article className="kd-card kd-road-card">
      <header className="kd-card-head">
        <div>
          <h2>{courseLabel(course)}</h2>
          <p>
            {mastered} of {topics.length} topics mastered · from start to finish, with notes and a study guide for each
          </p>
        </div>
      </header>
      <ol className="kd-road">
        {topics.map((t, i) => {
          const state = states[i];
          return (
            <li key={t.id} className={`kd-road-stop is-${state.id} ${i === hereIndex ? 'is-here' : ''}`}>
              <span className="kd-road-num" aria-hidden="true">
                {state.id === 'done' ? <CheckIcon size={14} /> : i + 1}
              </span>
              <div className="kd-road-text">
                <p className="kd-road-name">
                  {hasNotes(t.id) ? <Link to={`/dashboard/notes/${t.id}`}>{t.name}</Link> : t.name}
                  {i === 0 && <span className="kd-road-tag">Start</span>}
                  {i === hereIndex && i !== 0 && <span className="kd-road-tag is-here">You are here</span>}
                </p>
                <small>{t.blurb}</small>
                <span className="kd-road-links">
                  {hasNotes(t.id) && <Link to={`/dashboard/notes/${t.id}`}>Notes</Link>}
                  <Link to={`/dashboard/guide/${t.id}`}>Study guide</Link>
                  {state.id === 'gap' && <a href={`#gap-${t.id}`}>Fix this gap ↑</a>}
                </span>
              </div>
              <span className={`kd-road-chip is-${state.id}`}>{state.label}</span>
            </li>
          );
        })}
        <li className={`kd-road-stop is-finish ${mastered === topics.length ? 'is-done' : ''}`}>
          <span className="kd-road-num" aria-hidden="true">
            <FlagIcon size={15} />
          </span>
          <div className="kd-road-text">
            <p className="kd-road-name">Finish</p>
            <small>
              {mastered === topics.length ? 'Every topic in this course is mastered. Well done!' : 'Master every topic above to finish the course.'}
            </small>
          </div>
        </li>
      </ol>
    </article>
  );
}

/** The personalized learning path: one flow per open gap first, then each course's roadmap. */
export default function LearningPath() {
  const { student, path, status, latest, attempts, myCourses } = useStudentProgress();
  const lang = student.lang ?? 'en';
  const closed = TOPICS.filter((t) => status[t.id]?.closed);
  const roadmaps = courseTopicGroups(myCourses ?? []);
  const withTopics = roadmaps.filter((g) => g.topics.length);
  const tested = attempts.length > 0;

  return (
    <section className="kd-stage kd-page">
      <header className="kd-page-head">
        <div>
          <p className="kd-eyebrow">Learning path</p>
          <h1>{!tested ? 'Your learning path' : path.length ? `${path.length} gap${path.length === 1 ? '' : 's'} to close` : 'No open gaps'}</h1>
          <p>
            Each gap goes from Gaps to Guide &amp; Notes to Final Practice. Your course roadmap is below.
            {tested && ' Updated after every result'}
            {latest && ` · last update ${formatDate(latest.takenAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}
            {tested && '.'}
          </p>
        </div>
        <div className="kd-page-head-side">
          <span className="kd-muted kd-small">Lessons in</span>
          <LangToggle value={lang} onChange={student.setLang} />
        </div>
      </header>

      {!tested ? (
        <EmptyState
          icon="quiz"
          title="Find your gaps with a quiz"
          action={<Link to="/dashboard/quiz" className="kd-btn kd-btn-dark">Take a diagnostic</Link>}
        >
          One quiz shows which topics need work. Each gap then gets its own path here: guide and notes, then final practice.
        </EmptyState>
      ) : path.length === 0 ? (
        <EmptyState icon="done" title="Every gap is closed" action={<Link to="/dashboard/quiz" className="kd-btn kd-btn-dark">Take another quiz</Link>}>
          Take another quiz to check new topics; any new gaps will show up here.
        </EmptyState>
      ) : (
        <div className="kd-lp">
          {path.map((item) => (
            <PathwayCard
              key={item.topic.id}
              item={item}
              lang={lang}
              student={student}
              attempt={attempts.find((a) => a.id === item.gap.attemptId)}
            />
          ))}
        </div>
      )}


      {withTopics.length > 0 && (
        <>
          <h2 className="kd-section-title">Course roadmap</h2>
          <div className="kd-lp">
            {withTopics.map((g) => (
              <CourseRoadmap key={g.course.id} course={g.course} topics={g.topics} status={status} />
            ))}
          </div>
        </>
      )}

      {closed.length > 0 && (
        <article className="kd-card">
          <header className="kd-card-head">
            <div>
              <h2>Closed gaps</h2>
              <p>Passed a mastery check. A future quiz can reopen a gap if the topic slips.</p>
            </div>
          </header>
          <ul className="kd-closed-list">
            {closed.map((t) => (
              <li key={t.id}>
                <span className="kd-closed-badge">
                  <CheckIcon size={14} /> Closed
                </span>
                <strong>{t.name}</strong>
                <span className="kd-muted kd-small">
                  {status[t.id].pct}% · {formatDate(status[t.id].closedAt)}
                </span>
              </li>
            ))}
          </ul>
        </article>
      )}
    </section>
  );
}
