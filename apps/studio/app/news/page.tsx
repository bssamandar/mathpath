'use client';

import { api } from '@mathpath/client';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { LocalisedFields } from '../../components/step-editor';
import { type Me, StaffShell } from '../../components/staff-shell';
import { Badge, Button, ErrorText } from '../../components/ui';
import { errorMessage, type LocalisedText } from '../../lib/editor';
import { t } from '../../lib/i18n';

type Status = 'draft' | 'published' | 'archived';

interface Post {
  id: string;
  title: LocalisedText;
  body: LocalisedText;
  status: Status;
  pinned: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

interface Form {
  id: string | null;
  title: LocalisedText;
  body: LocalisedText;
  pinned: boolean;
}

const blank: Form = { id: null, title: {}, body: {}, pinned: false };

/** News and announcements shown on the home page (reviewers and admins). */
export default function NewsPage() {
  return <StaffShell>{(me) => <News me={me} />}</StaffShell>;
}

function News({ me }: { me: Me }) {
  const allowed = me.roles.includes('admin') || me.roles.includes('reviewer');
  const [items, setItems] = useState<Post[] | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showProblems, setShowProblems] = useState(false);

  const load = useCallback(() => {
    api<{ items: Post[] }>('/studio/news')
      .then((res) => setItems(res.items))
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, []);
  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  if (!allowed) return <p>{t('news.noAccess')}</p>;

  const missingTitle = !form.title['uz-Latn']?.trim();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setShowProblems(true);
    if (missingTitle) return;
    setError(null);
    try {
      if (form.id) {
        await api(`/studio/news/${form.id}`, {
          method: 'PATCH',
          body: { title: form.title, body: form.body, pinned: form.pinned },
        });
      } else {
        await api('/studio/news', {
          method: 'POST',
          body: { title: form.title, body: form.body, pinned: form.pinned },
        });
      }
      setForm(blank);
      setShowProblems(false);
      setSaved(true);
      load();
    } catch (e) {
      setError(errorMessage(t, e));
    }
  };

  const setStatus = async (post: Post, status: Status) => {
    setError(null);
    setSaved(false);
    try {
      await api(`/studio/news/${post.id}`, { method: 'PATCH', body: { status } });
      load();
    } catch (e) {
      setError(errorMessage(t, e));
    }
  };

  return (
    <>
      <h1>{t('news.title')}</h1>
      <p className="hint">{t('news.lead')}</p>
      <ErrorText message={error} />
      {saved && <p role="status">{t('editor.saved')}</p>}

      <form className="panel stack" onSubmit={(e) => void save(e)} noValidate>
        <h2>{form.id ? t('news.edit') : t('news.new')}</h2>
        <LocalisedFields
          label={t('news.postTitle')}
          value={form.title}
          error={showProblems && missingTitle ? t('editor.required') : undefined}
          disabled={false}
          onChange={(title) => setForm({ ...form, title })}
        />
        <LocalisedFields
          label={t('news.postBody')}
          value={form.body}
          multiline
          disabled={false}
          onChange={(body) => setForm({ ...form, body })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={form.pinned}
            onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
          />{' '}
          {t('news.pinned')}
        </label>
        <div className="row">
          <Button type="submit">{t('editor.save')}</Button>
          {form.id && (
            <Button type="button" variant="secondary" onClick={() => setForm(blank)}>
              {t('news.cancel')}
            </Button>
          )}
        </div>
      </form>

      {items?.length === 0 && <p className="hint">{t('news.empty')}</p>}
      <ul className="stack">
        {items?.map((post) => (
          <li key={post.id} className="panel">
            <div className="row">
              <strong>{post.title['uz-Latn'] ?? post.title.ru ?? ''}</strong>
              <Badge tone={post.status}>{t(`news.status.${post.status}`)}</Badge>
              {post.pinned && <Badge tone="published">{t('news.pinnedBadge')}</Badge>}
            </div>
            <div className="row">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setForm({ id: post.id, title: post.title, body: post.body, pinned: post.pinned });
                  setSaved(false);
                  window.scrollTo({ top: 0 });
                }}
              >
                {t('news.editAction')}
              </Button>
              {post.status !== 'published' && (
                <Button type="button" onClick={() => void setStatus(post, 'published')}>
                  {t('news.publish')}
                </Button>
              )}
              {post.status === 'published' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void setStatus(post, 'draft')}
                >
                  {t('news.unpublish')}
                </Button>
              )}
              {post.status !== 'archived' && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => void setStatus(post, 'archived')}
                >
                  {t('news.archive')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
