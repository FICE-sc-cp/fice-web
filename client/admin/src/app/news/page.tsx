'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mediaUrl, type News } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CATEGORY_OPTIONS } from '@/components/forms/NewsForm';
import { hapticNotify } from '@/lib/telegram';
import { cn, isVideo, todayInputValue } from '@/lib/utils';

/** Published news per category for a chosen period. */
function NewsStatsCard() {
  const [from, setFrom] = useState(() => `${todayInputValue().slice(0, 8)}01`);
  const [to, setTo] = useState(() => todayInputValue());
  const stats = useQuery({
    queryKey: ['news-stats', from, to],
    queryFn: () => api.newsStats(from || undefined, to || undefined),
  });

  return (
    <Card className="mb-4 flex flex-col gap-3">
      <p className="font-semibold">📊 Скільки новин опубліковано</p>
      <div className="grid grid-cols-2 gap-2">
        <Input
          label="З"
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          label="По"
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {stats.isLoading ? (
        <div className="flex justify-center py-2">
          <Spinner />
        </div>
      ) : stats.isError ? (
        <p className="text-sm text-brand-red">Не вдалося порахувати.</p>
      ) : stats.data ? (
        <ul className="flex flex-col gap-1.5 text-sm">
          {CATEGORY_OPTIONS.map(({ value, label }) => (
            <li key={value} className="flex justify-between gap-2">
              <span className="text-muted">
                {value ? label : 'Без категорії'}
              </span>
              <span className="font-semibold">
                {stats.data.byCategory[value || 'NONE'] ?? 0}
              </span>
            </li>
          ))}
          <li className="mt-1 flex justify-between gap-2 border-t border-border pt-2 font-semibold">
            <span>Усього</span>
            <span>{stats.data.total}</span>
          </li>
        </ul>
      ) : null}
    </Card>
  );
}

export default function NewsListPage() {
  const qc = useQueryClient();
  const [archive, setArchive] = useState(false);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['news', { archive }],
    queryFn: () => api.news(1, archive ? 100 : 50, archive),
  });
  const [pending, setPending] = useState<{
    news: News;
    action: 'archive' | 'delete';
  } | null>(null);
  const [now] = useState(Date.now);

  const act = useMutation({
    mutationFn: ({ news, action }: NonNullable<typeof pending>) =>
      action === 'archive'
        ? api.updateNews(news.id, { archived: true })
        : api.deleteNews(news.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['news'] });
      hapticNotify('success');
      setPending(null);
    },
  });

  const ask = (news: News, action: 'archive' | 'delete') => {
    act.reset();
    setPending({ news, action });
  };

  // The big card on the site's news page; the latest post when none is chosen.
  const feature = useMutation({
    mutationFn: (n: News) =>
      n.isFeatured ? api.unfeatureNews(n.id) : api.featureNews(n.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['news'] });
      hapticNotify('success');
    },
    onError: () => hapticNotify('error'),
  });

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <PageHeader
        title="Новини"
        action={
          <Link href="/news/new">
            <Button>+ Додати</Button>
          </Link>
        }
      />

      <div
        role="group"
        aria-label="Список новин"
        className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface p-1"
      >
        {([false, true] as const).map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={archive === value}
            onClick={() => setArchive(value)}
            className={cn(
              'min-h-10 rounded-xl px-2 text-sm font-semibold transition-colors',
              archive === value ? 'bg-gradient-main text-black' : 'text-muted hover:text-fg',
            )}
          >
            {value ? 'Архів' : 'Новини'}
          </button>
        ))}
      </div>

      {!archive && <NewsStatsCard />}

      {feature.error && (
        <p className="mb-3 text-sm text-brand-red">{feature.error.message}</p>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="text-sm text-brand-red">Не вдалося завантажити.</p>
      ) : !data?.items.length ? (
        <p className="py-12 text-center text-sm text-subtle">
          {archive
            ? 'Архів порожній. Сюди потрапляють новини, які прибрали із сайту кнопкою «В архів».'
            : 'Поки що порожньо. Додай першу новину.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((n) => {
            const img = mediaUrl(n.image);
            return (
              <li
                key={n.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-3"
              >
                {img && isVideo(img) ? (
                  <video
                    src={img}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                ) : img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-bg-soft text-xl">
                    📰
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{n.title}</p>
                  <p className="truncate text-xs text-subtle">
                    {n.isDraft && 'Чернетка · '}
                    {n.archivedAt
                      ? `В архіві з ${new Date(n.archivedAt).toLocaleDateString('uk-UA')}`
                      : new Date(n.publishDate).getTime() > now
                      ? `Заплановано на ${new Date(n.publishDate).toLocaleString('uk-UA', {
                          day: 'numeric',
                          month: 'long',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : new Date(n.publishDate).toLocaleDateString('uk-UA')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {!n.archivedAt && (
                    <Link
                      href={`/news/${n.id}`}
                      className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:text-fg"
                    >
                      Ред.
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => ask(n, 'delete')}
                    aria-label="Видалити"
                    className="rounded-lg px-2 py-1.5 text-brand-red"
                  >
                    ✕
                  </button>
                </div>
                {n.archivedAt ? (
                  <Link
                    href={`/news/${n.id}`}
                    className="w-full rounded-lg border border-border px-3 py-1.5 text-center text-sm text-muted transition-colors hover:text-fg"
                  >
                    Відновити
                  </Link>
                ) : (
                  <div className="flex w-full flex-wrap items-center gap-2 text-xs">
                    {n.isFeatured && (
                      <span className="rounded-full bg-gradient-main px-2.5 py-1 font-bold text-black">
                        {n.isDraft || new Date(n.publishDate).getTime() > now
                          ? '★ Головна після публікації'
                          : '★ Головна новина'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => feature.mutate(n)}
                      disabled={feature.isPending}
                      aria-label={n.isFeatured ? 'Зняти з головної' : undefined}
                      className="rounded-lg border border-border px-2.5 py-1 text-muted transition-colors hover:text-fg disabled:pointer-events-none disabled:opacity-50"
                    >
                      {n.isFeatured ? 'Зняти' : '☆ Зробити головною'}
                    </button>
                    <button
                      type="button"
                      onClick={() => ask(n, 'archive')}
                      className="rounded-lg border border-border px-2.5 py-1 text-muted transition-colors hover:text-fg disabled:pointer-events-none disabled:opacity-50"
                    >
                      В архів
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={!!pending}
        title={
          pending?.action === 'archive'
            ? 'Прибрати новину в архів?'
            : 'Видалити новину назавжди?'
        }
        message={pending?.news.title}
        confirmLabel={pending?.action === 'archive' ? 'В архів' : 'Видалити'}
        loading={act.isPending}
        error={act.error}
        onCancel={() => {
          act.reset();
          setPending(null);
        }}
        onConfirm={() => pending && act.mutate(pending)}
      />
    </main>
  );
}
