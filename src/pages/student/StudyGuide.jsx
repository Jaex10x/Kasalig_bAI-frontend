import { useMemo, useState } from 'react';
import { Link, useSearchParams, useParams } from 'react-router-dom';
import { competenciesOf, subjectById, topicById } from '../../data/curriculum';
import { gfgArticlesFor, notesFor } from '../../data/notes';
import { severityFor } from '../../lib/engine';
import { fallbackGuide, guideAttempt, guideContext } from '../../lib/studyGuide';
import { useStudentProgress } from '../../hooks/dashboardHooks';
import useStudyGuide from '../../hooks/useStudyGuide';
import { GapTypeChip, LangToggle, SeverityChip } from '../../components/dashboard/DashWidgets';
import { ChatIcon, CheckIcon } from '../../components/dashboard/DashIcons';
import { CodeBlock, NoteSections } from '../../components/dashboard/NoteBlocks';
import NotFound from '../shared/NotFound';
import useOpenResource, { canOpen, openHint } from '../../hooks/useOpenResource';
import './StudyGuide.css';

/* ---------------------------------------------------------------------------
 * The study guide for one topic, opened after a quiz. Kasalig AI reads the
 * topic's GeeksforGeeks articles and writes the guide from them and the
 * questions the student missed: overview, study plan, key points, a worked example, their
 * mistakes explained and a self-check. The full topic notes sit underneath,
 * so the student studies here instead of leaving the app.
 *
 *   /dashboard/guide/:topicId?attempt=<attemptId>
 * ------------------------------------------------------------------------- */

const total = (plan) => plan.reduce((sum, s) => sum + (s.minutes ?? 0), 0);

/** The teacher's materials and GeeksforGeeks articles the guide was built from, each openable. */
function GuideSources({ sources, materialOf, onOpen, opening }) {
  const teacher = sources.filter((s) => s.resourceId && materialOf(s.resourceId));
  const articles = sources.filter((s) => s.url);
  if (!articles.length && !teacher.length) return null;
  return (
    <aside className="kd-guide-sources" aria-label="Sources">
      {teacher.length > 0 && (
        <>
          <p className="kd-guide-sources-title">From your teacher</p>
          <ul>
            {teacher.map((s) => {
              const material = materialOf(s.resourceId);
              return (
                <li key={s.resourceId}>
                  <button type="button" className="kd-link-btn" onClick={() => onOpen(material)} disabled={opening === material.id}>
                    {opening === material.id ? `Opening ${material.title}…` : material.title}
                    <span className="kd-sr-only">{openHint(material)}</span>
                  </button>
                  <span className="kd-guide-read">Read by Kasalig AI</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {articles.length > 0 && (
        <>
          <p className="kd-guide-sources-title">Built from GeeksforGeeks</p>
          <ul>
            {articles.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.title}
                  <span className="kd-sr-only"> (GeeksforGeeks, opens in a new tab)</span>
                </a>
                {s.read && <span className="kd-guide-read">Read by Kasalig AI</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

/** Placeholder while Kasalig AI writes the guide. */
function GuideSkeleton() {
  return (
    <div className="kd-guide-skel" aria-hidden="true">
      <span style={{ width: '92%' }} />
      <span style={{ width: '80%' }} />
      <span style={{ width: '64%' }} />
      <span className="is-block" />
      <span style={{ width: '88%' }} />
      <span style={{ width: '70%' }} />
    </div>
  );
}

export default function StudyGuide() {
  const { topicId } = useParams();
  const [params] = useSearchParams();
  const attemptParam = params.get('attempt');
  const { student, status, attempts, path, classData } = useStudentProgress();
  const { open, opening } = useOpenResource();
  const lang = student.lang ?? 'en';

  const topic = topicById(topicId);
  const attempt = useMemo(() => guideAttempt(attempts, status, topicId, attemptParam), [attempts, status, topicId, attemptParam]);
  const context = useMemo(() => guideContext(attempt, status, topicId), [attempt, status, topicId]);
  const fallback = useMemo(() => fallbackGuide(topicId, context, lang), [topicId, context, lang]);
  const ai = useStudyGuide(topicId, attempt, context, student);
  const [checked, setChecked] = useState({}); // { [step text]: true }

  if (!topic) {
    return (
      <NotFound
        inDashboard
        title="Study guide not found"
        message="There is no topic at this address. Open a study guide from your quiz results or your learning path."
        backTo="/dashboard/path"
        backLabel="Open my learning path"
      />
    );
  }

  const guide = ai.guide ?? fallback;
  const writing = ai.status === 'loading';
  const note = notesFor(topicId);
  const competency = competenciesOf(topicId)[0];
  const subject = subjectById(topic.subjectId);
  const { score, type, missed, prereqs } = context;
  const pathItem = path.find((i) => i.topic.id === topicId);
  const studied = pathItem?.practice?.lessonRead;
  const plan = guide.studyPlan ?? [];
  // Older saved guides have no sources list: show the topic's articles.
  const sources = guide.sources ?? gfgArticlesFor(topicId).map((a) => ({ ...a, read: false }));
  const articleTitle = (url) => sources.find((x) => x.url === url)?.title;
  // A teacher material the guide used, if it is still in the library.
  const materialOf = (id) => (id ? classData.resources.find((r) => r.id === id && canOpen(r)) : null);
  const usedTeacher = sources.some((x) => x.resourceId && materialOf(x.resourceId));
  const stepsDone = plan.filter((s) => checked[s.step]).length;

  return (
    <section className="kd-stage kd-page kd-guide-page">
      <header className="kd-page-head">
        <div>
          <p className="kd-eyebrow">Study guide{subject ? ` · ${subject.name}` : ''}</p>
          <h1>{topic.name}</h1>
          <p>
            {attempt
              ? `Based on your ${attempt.title} result. Study this guide, then complete the practice set.`
              : 'A guide to this topic. Study it, then complete the practice set.'}
          </p>
        </div>
        <LangToggle value={lang} onChange={student.setLang} />
      </header>

      <article className="kd-card kd-guide-card" aria-labelledby="kd-guide-title" aria-busy={writing}>
        <div className="kd-guide-meta">
          {score && (
            <span className="kd-gap-score">
              Score <b>{score.correct}</b> / {score.total} ({score.pct}%)
            </span>
          )}
          {type && <GapTypeChip type={type} />}
          {type && score && <SeverityChip severity={severityFor(score.pct, type)} />}
          {competency && <span className="kd-guide-outcome" title={competency.text}>{competency.code}</span>}
        </div>

        {ai.status === 'loading' && (
          <p className="kd-ai-note" aria-live="polite">
            <span className="kd-ai-dot" aria-hidden="true" /> Reading GeeksforGeeks and preparing your study guide…
          </p>
        )}
        {ai.status === 'ready' && (
          <p className="kd-ai-note">
            {usedTeacher
              ? "Prepared from your teacher's materials, GeeksforGeeks and your answers"
              : sources.some((x) => x.read)
                ? 'Prepared from GeeksforGeeks and your answers'
                : 'Prepared from the topic notes and your answers'}{' '}
            · Kasalig AI
          </p>
        )}
        {ai.status === 'error' && (
          <p className="kd-ai-note is-off">
            Showing the standard guide from the topic notes. {ai.error}{' '}
            <button type="button" className="kd-link-btn kd-small" onClick={ai.retry}>
              Try again
            </button>
          </p>
        )}

        <h2 id="kd-guide-title" className="kd-sr-only">Your study guide for {topic.name}</h2>

        <GuideSources sources={sources} materialOf={materialOf} onOpen={open} opening={opening} />

        {writing ? (
          <GuideSkeleton />
        ) : (
          <>
            <p className="kd-note-lead">{guide.overview}</p>

            <nav className="kd-note-toc" aria-label="On this page">
              <p>On this page</p>
              <ol>
                {plan.length > 0 && <li><a href="#guide-plan">Study plan</a></li>}
                <li><a href="#guide-points">Key points</a></li>
                {guide.workedExample && <li><a href="#guide-example">Worked example</a></li>}
                {missed.length > 0 && <li><a href="#guide-mistakes">Error analysis</a></li>}
                {guide.selfCheck?.length > 0 && <li><a href="#guide-check">Check yourself</a></li>}
                {note && <li><a href="#guide-notes">Full topic notes</a></li>}
              </ol>
            </nav>

            {plan.length > 0 && (
              <section id="guide-plan" className="kd-note-section">
                <h3 className="kd-note-h">
                  Your study plan <small className="kd-guide-time">about {total(plan)} min · {stepsDone}/{plan.length} done</small>
                </h3>
                {prereqs.length > 0 && (
                  <p className="kd-note-gap">
                    This gap comes from an earlier topic: {prereqs.map((t) => t.name).join(' and ')}. Start there.
                  </p>
                )}
                <ol className="kd-guide-plan">
                  {plan.map((s) => (
                    <li key={s.step} className={checked[s.step] ? 'is-done' : ''}>
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(checked[s.step])}
                          onChange={(e) => setChecked((c) => ({ ...c, [s.step]: e.target.checked }))}
                        />
                        <span>{s.step}</span>
                      </label>
                      <small>{s.minutes} min</small>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section id="guide-points" className="kd-note-section">
              <h3 className="kd-note-h">Key points</h3>
              <div className="kd-guide-points">
                {guide.keyPoints.map((k) => (
                  <div key={k.heading} className="kd-guide-point">
                    <h4>{k.heading}</h4>
                    <p>{k.text}</p>
                    {k.source && materialOf(k.source) ? (
                      <small>
                        From your teacher&rsquo;s material:{' '}
                        <button type="button" className="kd-link-btn" onClick={() => open(materialOf(k.source))}>
                          {materialOf(k.source).title}
                          <span className="kd-sr-only"> (opens in a new tab)</span>
                        </button>
                      </small>
                    ) : k.source && articleTitle(k.source) ? (
                      <small>
                        From GeeksforGeeks:{' '}
                        <a href={k.source} target="_blank" rel="noopener noreferrer">
                          {articleTitle(k.source)}
                          <span className="kd-sr-only"> (opens in a new tab)</span>
                        </a>
                      </small>
                    ) : (
                      k.source && <small>From the topic notes</small>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {guide.workedExample && (
              <section id="guide-example" className="kd-note-section">
                <h3 className="kd-note-h">Worked example{guide.workedExample.title ? `: ${guide.workedExample.title}` : ''}</h3>
                {guide.workedExample.code && <CodeBlock lang={guide.workedExample.language} text={guide.workedExample.code} />}
                {guide.workedExample.explanation && <p>{guide.workedExample.explanation}</p>}
              </section>
            )}

            {missed.length > 0 && (
              <section id="guide-mistakes" className="kd-note-section">
                <h3 className="kd-note-h">
                  Error analysis <small className="kd-guide-time">{missed.length} question{missed.length === 1 ? '' : 's'}</small>
                </h3>
                <ol className="kd-gap-errors kd-guide-errors">
                  {missed.map((m, i) => (
                    <li key={`${m.questionId}-${i}`}>
                      <span className="kd-gap-err-num" aria-hidden="true">{i + 1}</span>
                      <div className="kd-gap-err-body">
                        <p className="kd-gap-err-q">{m.prompt}</p>
                        <dl className="kd-gap-err-ans">
                          <div className="is-wrong">
                            <dt>Your answer</dt>
                            <dd>{m.response || 'No answer'}</dd>
                          </div>
                          <div className="is-right">
                            <dt>Correct answer</dt>
                            <dd>{m.correctAnswer}</dd>
                          </div>
                        </dl>
                        {(guide.yourMistakes?.[i] || m.explanation) && (
                          <p className="kd-gap-err-why">
                            <b>Explanation:</b> {guide.yourMistakes?.[i] || m.explanation}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {guide.remember?.length > 0 && (
              <section className="kd-note-section">
                <div className="kd-guide-remember">
                  <h3>Remember</h3>
                  <ul>
                    {guide.remember.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {guide.selfCheck?.length > 0 && (
              <section id="guide-check" className="kd-note-section">
                <h3 className="kd-note-h">Check yourself</h3>
                <ol className="kd-guide-checks">
                  {guide.selfCheck.map((c) => (
                    <li key={c.question}>
                      <p>{c.question}</p>
                      <details className="kd-note-answer">
                        <summary>Show the answer</summary>
                        <p>{c.answer}</p>
                      </details>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}

        <div className="kd-note-actions">
          {pathItem && !studied && (
            <button type="button" className="kd-btn kd-btn-accent" onClick={() => student.markLessonRead(topicId, pathItem.gap.attemptId)}>
              <CheckIcon size={17} /> I've studied this guide
            </button>
          )}
          {pathItem && studied && (
            <span className="kd-guide-studied">
              <CheckIcon size={15} /> Studied. Your learning path moved on to practice.
            </span>
          )}
          <Link to={`/dashboard/practice/${topicId}`} className="kd-btn kd-btn-dark">
            Practice this topic
          </Link>
          <Link to="/dashboard/tutor" state={{ topicId }} className="kd-btn kd-btn-soft">
            <ChatIcon size={17} /> Ask Kasalig
          </Link>
        </div>
      </article>

      {note && (
        <article id="guide-notes" className="kd-card kd-note" aria-labelledby="kd-guide-notes-title">
          <p className="kd-note-crumbs">Study guide › {topic.name} › Notes</p>
          <h2 id="kd-guide-notes-title" className="kd-note-title">Full topic notes</h2>
          <p className="kd-note-lead">{note.intro}</p>
          <NoteSections note={note} idPrefix="note-" />
          {note.furtherReading?.length > 0 && (
            <p className="kd-guide-credit">
              These notes follow the GeeksforGeeks articles{' '}
              {note.furtherReading.map((r, i) => (
                <span key={r.url}>
                  {i > 0 && ', '}
                  <a href={r.url} target="_blank" rel="noopener noreferrer">
                    {r.title}
                    <span className="kd-sr-only"> (opens in a new tab)</span>
                  </a>
                </span>
              ))}
              .
            </p>
          )}
        </article>
      )}
    </section>
  );
}
