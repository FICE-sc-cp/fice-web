'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbox } from '@/components/ui/Lightbox';
import { mediaUrl } from '@/lib/api';
import {
  MAX_POINTS,
  partsOf,
  minOf,
  personKey,
  points,
  justification,
  roleLabels,
  totalOf,
  waitingFor,
  type BonusAdminApi,
  type BonusEntry,
  type BonusStatus,
  type EntryPatch,
} from '@/lib/bonus';
import { errorText } from '@/lib/shari';
import { fileKindOf, FILE_KINDS } from '@/lib/uploads';
import { cn } from '@/lib/utils';
import { CopyButton, Linkified, RoleTags, STATUS, Segmented, SmallButton, fieldClass, when } from './ui';

type Filter = BonusStatus | 'ALL';
const POINTS = Array.from({ length: MAX_POINTS }, (_, i) => i + 1);

const matches = (e: BonusEntry, query: string) =>
  !query || [e.fullName, e.group, e.telegramTag ?? ''].some((v) => v.toLowerCase().includes(query));

/** Applications: a queue on the left, the one picked on the right. */
export function Review({
  api,
  items,
  selected,
  onSelect,
  put,
}: {
  api: BonusAdminApi;
  items: BonusEntry[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  put: (entry: BonusEntry) => void;
}) {
  const [filter, setFilter] = useState<Filter>('NEW');
  const [query, setQuery] = useState('');
  const rows = useRef(new Map<string, HTMLButtonElement>());

  const applications = useMemo(() => items.filter((e) => !e.addedBy), [items]);
  const q = query.trim().toLowerCase();
  const shown = applications.filter((e) => (filter === 'ALL' || e.status === filter) && matches(e, q));
  const current = items.find((e) => e.id === selected) ?? null;

  /** Other applications of the same person: same name and group, or same Telegram tag. */
  const others = useMemo(() => {
    const byKey = new Map<string, BonusEntry[]>();
    for (const e of applications) {
      for (const key of [personKey(e), e.telegramTag ?? '']) {
        if (key) byKey.set(key, [...(byKey.get(key) ?? []), e]);
      }
    }
    return (e: BonusEntry) =>
      [...new Set([...(byKey.get(personKey(e)) ?? []), ...(e.telegramTag ? byKey.get(e.telegramTag) ?? [] : [])])].filter(
        (o) => o.id !== e.id,
      );
  }, [applications]);

  const counts = (status: BonusStatus) => applications.filter((e) => e.status === status).length;

  // J / K: next / previous application in the list.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea, select, [contenteditable]')) return;
      const step = event.key === 'j' || event.key === 'о' ? 1 : event.key === 'k' || event.key === 'л' ? -1 : 0;
      if (!step || !shown.length) return;
      const at = shown.findIndex((e) => e.id === selected);
      const next = shown[Math.min(shown.length - 1, Math.max(0, at < 0 ? 0 : at + step))];
      onSelect(next.id);
      rows.current.get(next.id)?.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, selected, onSelect]);

  /** After a decision in a filtered queue, the next one in it opens. */
  const decided = (entry: BonusEntry) => {
    put(entry);
    if (filter === 'ALL' || entry.status === filter) return;
    const at = shown.findIndex((e) => e.id === entry.id);
    const next = shown[at + 1] ?? shown[at - 1];
    onSelect(next && next.id !== entry.id ? next.id : null);
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      <div className={cn('flex flex-col gap-3 lg:sticky lg:top-4', current && 'hidden lg:flex')}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Пошук: ПІБ, група, тег"
          aria-label="Пошук заявок"
          className={fieldClass}
        />
        <Segmented
          label="Які заявки показати"
          size="sm"
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'NEW', label: 'Нові', count: counts('NEW'), on: 'bg-brand-cyan text-black' },
            { id: 'APPROVED', label: 'Підтверджені', count: counts('APPROVED'), on: 'bg-brand-green text-black' },
            { id: 'REJECTED', label: 'Відхилені', count: counts('REJECTED'), on: 'bg-brand-red text-black' },
            { id: 'ALL', label: 'Усі', count: applications.length },
          ]}
        />
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          {shown.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-subtle">
              {q ? 'Нічого не знайдено' : filter === 'NEW' ? 'Нових заявок немає' : 'Тут поки порожньо'}
            </p>
          ) : (
            <ul className="max-h-[calc(100vh-12rem)] divide-y divide-border overflow-y-auto overscroll-contain">
              {shown.map((e) => {
                const dupes = others(e).length;
                return (
                  <li key={e.id}>
                    <button
                      ref={(el) => {
                        if (el) rows.current.set(e.id, el);
                        else rows.current.delete(e.id);
                      }}
                      type="button"
                      onClick={() => onSelect(e.id)}
                      aria-current={e.id === selected ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors',
                        e.id === selected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]',
                      )}
                    >
                      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', STATUS[e.status].dot)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{e.fullName}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                          <span className="font-semibold text-muted">{e.group}</span>
                          {e.telegramTag && <span className="truncate">{e.telegramTag}</span>}
                          {e.files.length > 0 && <span>📎 {e.files.length}</span>}
                          {dupes > 0 && <span className="font-bold text-brand-orange">ще {dupes}</span>}
                          {e.status === 'NEW' && waitingFor(e).length > 0 && (
                            <span className="text-brand-orange">чекає: {waitingFor(e).join(', ')}</span>
                          )}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end">
                        <span className="text-lg font-black tabular-nums">
                          {e.status === 'APPROVED' && e.points !== e.requested ? (
                            <>
                              <s className="mr-1 text-sm font-bold text-subtle">{e.requested}</s>
                              {e.points}
                            </>
                          ) : (
                            e.requested
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="hidden text-xs text-subtle lg:block">J / K — наступна / попередня заявка</p>
      </div>

      {current ? (
        <Detail key={current.id} api={api} entry={current} others={others(current)} onSelect={onSelect} onSaved={decided} />
      ) : (
        <div className="hidden min-h-80 items-center justify-center rounded-[1.75rem] border border-dashed border-border text-subtle lg:flex">
          {shown.length ? 'Обери заявку зі списку' : 'Заявок тут немає'}
        </div>
      )}
    </div>
  );
}

function Detail({
  api,
  entry,
  others,
  onSelect,
  onSaved,
}: {
  api: BonusAdminApi;
  entry: BonusEntry;
  others: BonusEntry[];
  onSelect: (id: string | null) => void;
  onSaved: (entry: BonusEntry) => void;
}) {
  const parts = partsOf(entry.roles);
  const scoreOf = (part: string) => entry.scores.find((s) => s.part === part);
  // A curator gets 10 unless the presidium lowers it (complaints from their group).
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      parts.map((p) => [p.part, scoreOf(p.part)?.points.toString() ?? (p.part === 'curator' ? '10' : '')]),
    ),
  );
  const values = parts.map((p) => Number(scores[p.part]) || 0);
  const invalid = parts.some(
    (p, i) => values[i] < minOf(p.part) || values[i] > p.max || !Number.isInteger(values[i]),
  );
  const total = totalOf(values);
  const [note, setNote] = useState(entry.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  // Fixing the student's reasoning and points, while the application is new.
  const [draft, setDraft] = useState<{ reason: string; requested: number } | null>(null);
  const locked = entry.deanStatus === 'ENTERED';
  const status = STATUS[entry.status];

  const save = async (patch: EntryPatch) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.update(entry.id, { ...patch, note }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.update(entry.id, draft);
      setDraft(null);
      onSaved(saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  /** Sends the parts that changed, then approves (the server sums them). */
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const p of parts) {
        const raw = scores[p.part].trim();
        const next = raw === '' ? null : Number(raw);
        if ((scoreOf(p.part)?.points ?? null) !== next) await api.setScore(entry.id, p.part, next);
      }
      onSaved(await api.update(entry.id, { status: 'APPROVED', note }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const approveLabel = `${entry.status === 'APPROVED' ? 'Зберегти' : 'Підтвердити'} · ${points(total)}`;

  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-border bg-surface">
      <header className="border-b border-border p-5 sm:p-7">
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="mb-4 text-sm font-bold text-muted hover:text-fg lg:hidden"
        >
          ← До списку
        </button>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-2xl font-black leading-tight tracking-tight sm:text-3xl">{entry.fullName}</h2>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-lg bg-white/10 px-2.5 py-1 font-bold">{entry.group}</span>
              {entry.telegramTag && (
                <a
                  href={`https://t.me/${entry.telegramTag.slice(1)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-border px-2.5 py-1 font-semibold text-brand-cyan hover:border-brand-cyan"
                >
                  {entry.telegramTag}
                </a>
              )}
              <span className="text-subtle">подано {when(entry.createdAt)}</span>
            </div>
            <div className="mt-3">
              <RoleTags labels={roleLabels(entry.roles)} />
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-4xl font-black leading-none tabular-nums sm:text-5xl">{entry.requested}</div>
            <div className="mt-1 text-xs font-semibold text-subtle">просить</div>
          </div>
        </div>
        {entry.status !== 'NEW' && (
          <p className={cn('mt-4 text-sm font-bold', status.text)}>
            {status.label}
            {entry.status === 'APPROVED' && entry.points ? ` · ${points(entry.points)}` : ''}
            {entry.reviewedBy && <span className="font-normal text-subtle"> · {entry.reviewedBy}</span>}
          </p>
        )}
      </header>

      {others.length > 0 && (
        <div className="mx-5 mt-5 rounded-2xl border border-brand-orange/40 bg-brand-orange/10 p-4 text-sm sm:mx-7">
          <p className="font-bold text-brand-orange">
            Від цієї людини є ще {others.length === 1 ? 'одна заявка' : `${others.length} заявки`}
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {others.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => onSelect(o.id)} className="text-left hover:underline">
                  {when(o.createdAt)} · просить {o.requested} ·{' '}
                  <span className={STATUS[o.status].text}>{STATUS[o.status].label.toLowerCase()}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-subtle">Обґрунтування</h3>
          {!draft && (
            <div className="flex gap-2">
              <CopyButton text={entry.reason} label="Копіювати" />
              {entry.status === 'NEW' && (
                <button
                  type="button"
                  onClick={() => setDraft({ reason: entry.reason, requested: entry.requested ?? 1 })}
                  className="rounded-full border border-border bg-bg-soft px-3 py-1 text-xs font-bold text-muted transition-colors hover:border-white/40 hover:text-fg"
                >
                  Редагувати
                </button>
              )}
            </div>
          )}
        </div>
        {draft ? (
          <div className="mt-3 flex flex-col gap-4">
            <textarea
              value={draft.reason}
              onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
              rows={Math.min(14, Math.max(5, draft.reason.split('\n').length + 2))}
              maxLength={4000}
              aria-label="Обґрунтування"
              className={`${fieldClass} resize-y text-base leading-relaxed`}
            />
            <div>
              <div className="mb-2 text-sm font-bold text-subtle">Просить балів</div>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Просить балів">
                {POINTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={draft.requested === n}
                    onClick={() => setDraft({ ...draft, requested: n })}
                    className={cn(
                      'size-9 rounded-lg text-sm font-extrabold tabular-nums transition-colors',
                      draft.requested === n
                        ? 'bg-fg text-black'
                        : 'bg-white/[0.06] text-muted hover:bg-white/15 hover:text-fg',
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton tone="green" disabled={busy || !draft.reason.trim()} onClick={saveDraft}>
                Зберегти зміни
              </SmallButton>
              <SmallButton tone="ghost" disabled={busy} onClick={() => setDraft(null)}>
                Скасувати
              </SmallButton>
            </div>
          </div>
        ) : (
          <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed">
            <Linkified text={entry.reason} />
          </p>
        )}
      </section>

      {entry.files.length > 0 && (
        <section className="px-5 pb-5 sm:px-7 sm:pb-7">
          <h3 className="text-sm font-bold text-subtle">Файли · {entry.files.length}</h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {entry.files.map((file) => {
              const kind = fileKindOf({ name: file.url });
              const href = mediaUrl(file.url) ?? '#';
              return (
                <li key={file.url} className="min-w-0">
                  {kind === 'IMAGE' ? (
                    <button
                      type="button"
                      onClick={() => setViewing(href)}
                      className="group block w-full overflow-hidden rounded-xl border border-border bg-bg-soft text-left"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- uploads are any size */}
                      <img src={href} alt={file.name} loading="lazy" className="aspect-[4/3] w-full object-cover transition group-hover:opacity-80" />
                      <span className="block truncate px-3 py-2 text-xs text-muted">{file.name}</span>
                    </button>
                  ) : (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex aspect-[4/3] flex-col justify-between rounded-xl border border-border bg-bg-soft p-3 transition-colors hover:border-brand-cyan"
                    >
                      <span aria-hidden className="text-3xl">
                        {kind ? FILE_KINDS[kind].icon : '📎'}
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-2 break-words text-xs font-semibold">{file.name}</span>
                        <span className="mt-1 block text-xs font-bold text-brand-cyan">Відкрити ↗</span>
                      </span>
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="flex flex-col gap-4 border-t border-border bg-bg-soft p-5 sm:p-7">
        {locked ? (
          <p className="text-sm text-muted">
            <span className="font-bold text-brand-green">Внесено в базу деканату.</span> Щоб змінити рішення, спершу
            зніми цю позначку у «Списку балів».
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2.5">
              <div className="text-sm font-bold text-subtle">Бали за складовими</div>
              {parts.map((p) => {
                const saved = scoreOf(p.part);
                return (
                  <label key={p.part} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{p.label}</span>
                      <span className="block text-xs text-subtle">
                        {saved
                          ? `поставив ${saved.setBy}`
                          : p.part.startsWith('dept:')
                            ? 'чекає оцінки голови департаменту'
                            : p.part === 'other'
                              ? 'допомога без ролі; мінус зрізає суму (напр. −15)'
                              : ''}
                      </span>
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={minOf(p.part)}
                      max={p.max}
                      placeholder="—"
                      value={scores[p.part]}
                      onChange={(e) => setScores({ ...scores, [p.part]: e.target.value })}
                      aria-label={p.label}
                      className={cn(fieldClass, 'w-20 text-center text-base font-bold tabular-nums')}
                    />
                    <span className="w-10 text-xs text-subtle">з {p.max}</span>
                  </label>
                );
              })}
              <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-3">
                <span className="font-bold">Разом</span>
                <span>
                  <span className="text-2xl font-black tabular-nums">{total}</span>
                  <span className="text-sm text-subtle">
                    {' '}
                    з 20{entry.requested ? ` · просить ${entry.requested}` : ''}
                  </span>
                </span>
              </div>
              {total > 0 && (
                <div className="rounded-xl border border-border bg-surface px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-subtle">Обґрунтування для кампусу</span>
                    <CopyButton
                      text={justification(entry.roles, parts.map((p, i) => ({ part: p.part, points: values[i] })))}
                      label="Копіювати"
                    />
                  </div>
                  <p className="mt-1.5 text-sm">
                    {justification(entry.roles, parts.map((p, i) => ({ part: p.part, points: values[i] })))}
                  </p>
                </div>
              )}
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              placeholder="Коментар, необовʼязково: чому менше балів чи чому відхилено"
              aria-label="Коментар"
              className={fieldClass}
            />
            <div className="flex flex-wrap items-center gap-2">
              <SmallButton tone="green" disabled={busy || invalid || !total} onClick={approve}>
                {approveLabel}
              </SmallButton>
              <SmallButton
                tone="red"
                disabled={busy || (entry.status === 'REJECTED' && note === (entry.note ?? ''))}
                onClick={() => save({ status: 'REJECTED' })}
              >
                {entry.status === 'REJECTED' ? 'Зберегти коментар' : 'Відхилити'}
              </SmallButton>
              {entry.status !== 'NEW' && (
                <SmallButton tone="ghost" disabled={busy} onClick={() => save({ status: 'NEW' })}>
                  Повернути в нові
                </SmallButton>
              )}
            </div>
          </>
        )}
        {error && <p className="text-sm font-semibold text-brand-red">{error}</p>}
      </footer>

      {viewing && (
        <Lightbox onClose={() => setViewing(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- uploads are any size */}
          <img src={viewing} alt="" className="max-h-[90vh] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
        </Lightbox>
      )}
    </article>
  );
}
