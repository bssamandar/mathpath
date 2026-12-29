'use client';

import { api } from '@mathpath/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { type Me, StaffShell } from '../../components/staff-shell';
import { Badge, Button, ErrorText, Field, PageHead } from '../../components/ui';
import { anyText, errorMessage, type LocalisedText, type VersionStatus } from '../../lib/editor';
import { t } from '../../lib/i18n';
import {
  CATALOGUE_STATUSES,
  canPublish,
  type CatalogueStatus,
  createBody,
  draftFrom,
  emptyStructureDraft,
  type StructureDraft,
  type StructureLevel,
  slugMax,
  structureProblems,
  suggestSlug,
  updateBody,
} from '../../lib/structure';

interface TreeTopic {
  id: string;
  slug: string;
  isFree: boolean;
  publishedVersionId: string | null;
  title: LocalisedText;
  latest: { id: string; versionNo: number; status: VersionStatus } | null;
}

interface TreeChapter {
  id: string;
  slug: string;
  title: LocalisedText;
  status: CatalogueStatus;
  topics: TreeTopic[];
}

interface TreeCourse {
  id: string;
  slug: string;
  title: LocalisedText;
  grade: number | null;
  status: CatalogueStatus;
  chapters: TreeChapter[];
}

interface TreeTrack {
  id: string;
  slug: string;
  title: LocalisedText;
  isActive: boolean;
  courses: TreeCourse[];
}

interface Tree {
  tracks: TreeTrack[];
}

/** Which form is open: one at a time, so the tree stays readable. */
type OpenForm =
  | { mode: 'create'; level: StructureLevel; parentId: string | null }
  | {
      mode: 'edit';
      level: StructureLevel;
      id: string;
      node: { title: LocalisedText; slug: string; grade?: number | null; status?: string };
    };

const API_PATH: Record<StructureLevel, string> = {
  track: 'tracks',
  course: 'courses',
  chapter: 'chapters',
  topic: 'topics',
};

/**
 * Content tree (UX §3.4, design canvas "Kontent daraxti"): track → course →
 * chapter → topic, with each topic's newest version. Authors add courses,
 * chapters and topics as drafts; reviewers and admins also add tracks,
 * rename, publish and set free topics.
 */
export default function ContentPage() {
  return <StaffShell>{(me) => <TreeView me={me} />}</StaffShell>;
}

function TreeView({ me }: { me: Me }) {
  const router = useRouter();
  const [tree, setTree] = useState<Tree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenForm | null>(null);
  const publisher = canPublish(me.roles);

  const load = useCallback(() => {
    api<Tree>('/studio/tree')
      .then(setTree)
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, []);
  useEffect(load, [load]);

  const done = (created?: { level: StructureLevel; id: string }) => {
    setOpen(null);
    // A new topic goes straight to the editor with its first draft.
    if (created?.level === 'topic') router.push(`/topics/${created.id}`);
    else load();
  };

  const quick = async (path: string, body: object) => {
    setError(null);
    try {
      await api(`/studio/${path}`, { method: 'PATCH', body });
      load();
    } catch (e) {
      setError(errorMessage(t, e));
    }
  };

  const formFor = (match: (f: OpenForm) => boolean) =>
    open && match(open) ? (
      <StructureForm form={open} onDone={done} onCancel={() => setOpen(null)} />
    ) : null;
  const isCreate = (level: StructureLevel, parentId: string | null) => (f: OpenForm) =>
    f.mode === 'create' && f.level === level && f.parentId === parentId;
  const isEdit = (id: string) => (f: OpenForm) => f.mode === 'edit' && f.id === id;

  if (!tree) return <ErrorText message={error} />;
  const courses = tree.tracks.flatMap((track) => track.courses);
  return (
    <>
      <PageHead
        title={t('tree.title')}
        lead={t('tree.lead')}
        actions={
          publisher && (
            <Button
              variant="secondary"
              onClick={() => setOpen({ mode: 'create', level: 'track', parentId: null })}
            >
              {t('tree.addTrack')}
            </Button>
          )
        }
      />
      <ErrorText message={error} />
      {courses.length === 0 && (
        <p className="empty">
          {publisher || tree.tracks.length > 0 ? t('tree.empty') : t('tree.emptyAuthor')}
        </p>
      )}
      {formFor(isCreate('track', null))}

      {tree.tracks.map((track) => (
        <section key={track.id} className="track-block">
          <div className="node-head">
            <h2 className="eyebrow">{anyText(track.title)}</h2>
            {!track.isActive && <Badge tone="archived">{t('tree.hidden')}</Badge>}
            <NodeActions>
              <button
                type="button"
                className="link"
                onClick={() => setOpen({ mode: 'create', level: 'course', parentId: track.id })}
              >
                {t('tree.addCourse')}
              </button>
              {publisher && (
                <>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      setOpen({ mode: 'edit', level: 'track', id: track.id, node: track })
                    }
                  >
                    {t('tree.edit')}
                  </button>
                  <button
                    type="button"
                    className="link"
                    onClick={() => void quick(`tracks/${track.id}`, { isActive: !track.isActive })}
                  >
                    {track.isActive ? t('tree.hide') : t('tree.show')}
                  </button>
                </>
              )}
            </NodeActions>
          </div>
          {formFor(isEdit(track.id))}
          {formFor(isCreate('course', track.id))}

          {track.courses.map((course) => (
            <article key={course.id} className="card course-card">
              <div className="node-head">
                <h3>{anyText(course.title)}</h3>
                <Badge tone={course.status}>{t(`status.${course.status}`)}</Badge>
                <NodeActions>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      setOpen({ mode: 'create', level: 'chapter', parentId: course.id })
                    }
                  >
                    {t('tree.addChapter')}
                  </button>
                  {publisher && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        setOpen({ mode: 'edit', level: 'course', id: course.id, node: course })
                      }
                    >
                      {t('tree.edit')}
                    </button>
                  )}
                </NodeActions>
              </div>
              {formFor(isEdit(course.id))}
              {formFor(isCreate('chapter', course.id))}

              {course.chapters.map((chapter) => (
                <div key={chapter.id} className="chapter-block">
                  <div className="node-head chapter-head">
                    <h4>{anyText(chapter.title)}</h4>
                    <span className="hint">
                      {t('tree.topicsCount', { n: chapter.topics.length })}
                    </span>
                    <Badge tone={chapter.status}>{t(`status.${chapter.status}`)}</Badge>
                    <NodeActions>
                      <button
                        type="button"
                        className="link"
                        onClick={() =>
                          setOpen({ mode: 'create', level: 'topic', parentId: chapter.id })
                        }
                      >
                        {t('tree.addTopic')}
                      </button>
                      {publisher && (
                        <button
                          type="button"
                          className="link"
                          onClick={() =>
                            setOpen({
                              mode: 'edit',
                              level: 'chapter',
                              id: chapter.id,
                              node: chapter,
                            })
                          }
                        >
                          {t('tree.edit')}
                        </button>
                      )}
                    </NodeActions>
                  </div>
                  {formFor(isEdit(chapter.id))}
                  {formFor(isCreate('topic', chapter.id))}
                  {chapter.topics.length > 0 && (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th scope="col">{t('tree.topic')}</th>
                            <th scope="col">{t('tree.version')}</th>
                            <th scope="col">{t('tree.access')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chapter.topics.map((topic) => (
                            <tr key={topic.id}>
                              <td>
                                <Link href={`/topics/${topic.id}`} className="row-link">
                                  {anyText(topic.title) || topic.slug || t('tree.untitled')}
                                </Link>
                              </td>
                              <td>
                                {topic.latest ? (
                                  <Badge tone={topic.latest.status}>
                                    {t('editor.version', { n: topic.latest.versionNo })} ·{' '}
                                    {t(`status.${topic.latest.status}`)}
                                  </Badge>
                                ) : (
                                  <Badge tone="neutral">{t('tree.noDraft')}</Badge>
                                )}
                              </td>
                              <td>
                                <span className="access-cell">
                                  {topic.isFree ? (
                                    <Badge tone="published">{t('tree.free')}</Badge>
                                  ) : (
                                    <span className="hint">{t('tree.paid')}</span>
                                  )}
                                  {publisher && (
                                    <button
                                      type="button"
                                      className="link"
                                      onClick={() =>
                                        void quick(`topics/${topic.id}`, { isFree: !topic.isFree })
                                      }
                                    >
                                      {topic.isFree ? t('tree.makePaid') : t('tree.makeFree')}
                                    </button>
                                  )}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </article>
          ))}
        </section>
      ))}
    </>
  );
}

function NodeActions({ children }: { children: React.ReactNode }) {
  return <span className="node-actions">{children}</span>;
}

/** Create or edit form for one level of the tree. */
function StructureForm({
  form,
  onDone,
  onCancel,
}: {
  form: OpenForm;
  onDone(created?: { level: StructureLevel; id: string }): void;
  onCancel(): void;
}) {
  const creating = form.mode === 'create';
  const { level } = form;
  const [draft, setDraft] = useState<StructureDraft>(
    creating ? emptyStructureDraft : draftFrom(form.node),
  );
  // Until the short name is typed by hand, it follows the Uzbek title.
  const [slugTouched, setSlugTouched] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems = structureProblems(level, draft, creating);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setShown(true);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      if (form.mode === 'create') {
        const created = await api<{ id: string }>(`/studio/${API_PATH[level]}`, {
          method: 'POST',
          body: createBody(level, draft, form.parentId),
        });
        onDone({ level, id: created.id });
      } else {
        await api(`/studio/${API_PATH[level]}/${form.id}`, {
          method: 'PATCH',
          body: updateBody(level, draft),
        });
        onDone();
      }
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const heading =
    form.mode === 'create'
      ? t(`tree.new.${level}`)
      : t('tree.editTitle', { name: anyText(form.node.title) });
  return (
    <form className="panel stack structure-form" onSubmit={(e) => void save(e)} noValidate>
      <h3>{heading}</h3>
      {creating && level === 'topic' && <p className="hint">{t('tree.topicHint')}</p>}
      {creating && (level === 'course' || level === 'chapter') && (
        <p className="hint">{t('tree.draftHint')}</p>
      )}
      <Field
        label={t('tree.titleUz')}
        value={draft.titleUz}
        maxLength={200}
        error={shown ? problems.titleUz : undefined}
        onChange={(titleUz) =>
          setDraft({
            ...draft,
            titleUz,
            ...(creating && !slugTouched ? { slug: suggestSlug(titleUz, slugMax(level)) } : {}),
          })
        }
      />
      <Field
        label={t('tree.titleRu')}
        hint={t('tree.titleRuHint')}
        value={draft.titleRu}
        maxLength={200}
        onChange={(titleRu) => setDraft({ ...draft, titleRu })}
      />
      {creating && (
        <Field
          label={t('tree.slug')}
          hint={t('tree.slugHint')}
          value={draft.slug}
          maxLength={slugMax(level)}
          error={shown ? problems.slug : undefined}
          onChange={(slug) => {
            setSlugTouched(true);
            setDraft({ ...draft, slug });
          }}
        />
      )}
      {level === 'course' && (
        <Field
          label={t('tree.grade')}
          hint={t('tree.gradeHint')}
          inputMode="numeric"
          value={draft.grade}
          maxLength={2}
          error={shown ? problems.grade : undefined}
          onChange={(grade) => setDraft({ ...draft, grade })}
        />
      )}
      {!creating && (
        <Field
          label={t('tree.sort')}
          hint={t('tree.sortHint')}
          inputMode="numeric"
          value={draft.sort}
          maxLength={5}
          error={shown ? problems.sort : undefined}
          onChange={(sort) => setDraft({ ...draft, sort })}
        />
      )}
      {!creating && (level === 'course' || level === 'chapter') && (
        <div className="field">
          <label htmlFor={`status-${form.id}`}>{t('tree.status')}</label>
          <select
            id={`status-${form.id}`}
            value={draft.status}
            aria-describedby={`status-${form.id}-hint`}
            onChange={(e) => setDraft({ ...draft, status: e.target.value as CatalogueStatus })}
          >
            {CATALOGUE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </select>
          <p id={`status-${form.id}-hint`} className="hint">
            {t('tree.statusHint')}
          </p>
        </div>
      )}
      <ErrorText message={error} />
      <div className="actions">
        <Button type="submit" busy={busy}>
          {creating ? t('tree.create') : t('tree.save')}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {t('tree.cancel')}
        </Button>
      </div>
    </form>
  );
}
