'use client';

import { useState } from 'react';
import { mediaUrl } from '@/lib/api';
import {
  DEPARTMENT_SLUG,
  MAX_TOTAL,
  departmentName,
  type BonusAdminApi,
  type BonusEntry,
} from '@/lib/bonus';
import { errorText } from '@/lib/shari';
import { cn } from '@/lib/utils';
import { Linkified, Segmented, SmallButton, fieldClass } from './ui';

type Filter = 'todo' | 'done' | 'all';

/** The departments of `entry` this head scores, as parts ("dept:media"). */
const myParts = (entry: BonusEntry, departments: string[]) =>
  (entry.roles.council ?? [])
    .map((name) => DEPARTMENT_SLUG[name])
    .filter((slug) => slug && departments.includes(slug))
    .map((slug) => `dept:${slug}`);

const scored = (entry: BonusEntry, departments: string[]) =>
  myParts(entry, departments).every((part) => entry.scores.some((s) => s.part === part));

/**
 * A department head's page: the applicants who ticked their department, each
 * with one field for the department's points. The presidium does the rest.
 */
export function DeptCabinet({
  api,
  items,
  departments,
  put,
  drop,
}: {
  api: BonusAdminApi;
  items: BonusEntry[];
  departments: string[];
  put: (entry: BonusEntry) => void;
  drop: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('todo');
  const [moved, setMoved] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const done = items.filter((e) => scored(e, departments)).length;
  const shown = items.filter(
    (e) =>
      (filter === 'all' || (filter === 'done') === scored(e, departments)) &&
      (!q || [e.fullName, e.group, e.telegramTag ?? ''].some((v) => v.toLowerCase().includes(q))),
  );
  const names = departments.map((slug) => `«${departmentName(slug)}»`).join(', ');

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-[1.75rem] border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-2xl font-extrabold tracking-tight">Департамент {names}</h2>
        <p className="mt-2 max-w-3xl text-muted">
          Тут ті, хто подав заявку на додаткові бали й відмітив твій департамент. Постав кожному бали за роботу в
          департаменті, до {MAX_TOTAL}. Бали за інші ролі ставить президія, разом виходить не більше {MAX_TOTAL}.
        </p>
      </section>
      {moved && (
        <p role="status" className="rounded-xl border border-brand-green/40 bg-brand-green/10 px-4 py-3 text-sm font-semibold text-brand-green">
          {moved}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Пошук: ПІБ, група, тег"
          aria-label="Пошук"
          className={`${fieldClass} sm:max-w-xs`}
        />
        <Segmented
          label="Кого показати"
          size="sm"
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'todo', label: 'Без оцінки', count: items.length - done, on: 'bg-brand-orange text-black' },
            { id: 'done', label: 'Оцінені', count: done, on: 'bg-brand-green text-black' },
            { id: 'all', label: 'Усі', count: items.length },
          ]}
        />
      </div>

      {shown.length === 0 ? (
        <p className="rounded-[1.75rem] border border-dashed border-border px-4 py-16 text-center text-subtle">
          {items.length ? (filter === 'todo' ? 'Усіх оцінено' : 'Нікого не знайдено') : 'Заявок поки немає'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((e) => (
            <li key={e.id}>
              <Card
                entry={e}
                api={api}
                parts={myParts(e, departments)}
                several={departments.length > 1}
                put={put}
                onMoved={(to) => {
                  drop(e.id);
                  setMoved(`${e.fullName}: перенаправлено в департамент «${departmentName(to)}»`);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Card({
  entry,
  api,
  parts,
  several,
  put,
  onMoved,
}: {
  entry: BonusEntry;
  api: BonusAdminApi;
  parts: string[];
  several: boolean;
  put: (entry: BonusEntry) => void;
  onMoved: (to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <article className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-lg font-black leading-tight">{entry.fullName}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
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
          </div>
        </div>
        <div className="flex flex-col gap-2">
          {parts.map((part) => (
            <ScoreField key={part} entry={entry} part={part} label={several} api={api} put={put} />
          ))}
        </div>
      </div>
      {entry.reason && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-3 block w-full text-left">
          <p className={cn('whitespace-pre-wrap break-words text-sm text-muted', !open && 'line-clamp-3')}>
            <Linkified text={entry.reason} />
          </p>
        </button>
      )}
      {entry.files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {entry.files.map((f) => (
            <a key={f.url} href={mediaUrl(f.url) ?? '#'} target="_blank" rel="noreferrer" className="font-semibold text-brand-cyan hover:underline">
              📎 {f.name}
            </a>
          ))}
        </div>
      )}
      {parts[0] && (entry.moveTo ?? []).length > 0 && (
        <Redirect entry={entry} api={api} from={parts[0].slice(5)} onMoved={onMoved} />
      )}
    </article>
  );
}

/**
 * "Не мій департамент": applicants mix departments up, so a head sends the
 * application to the one they meant. Only to departments it isn't in yet.
 */
function Redirect({
  entry,
  api,
  from,
  onMoved,
}: {
  entry: BonusEntry;
  api: BonusAdminApi;
  from: string;
  onMoved: (to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const move = async (to: string) => {
    const question = `Перенаправити заявку «${entry.fullName}» з «${departmentName(from)}» у департамент «${departmentName(to)}»? Твій бал за неї зникне.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      await api.move(entry.id, from, to);
      onMoved(to);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-xs font-bold text-subtle underline-offset-4 hover:text-fg hover:underline"
      >
        Не мій департамент? Перенаправити
      </button>
    );
  }
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-bg-soft p-3">
      <span className="text-xs font-bold text-subtle">Куди перенаправити заявку</span>
      <div className="flex flex-wrap gap-2">
        {(entry.moveTo ?? []).map((slug) => (
          <SmallButton key={slug} className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => move(slug)}>
            {departmentName(slug)}
          </SmallButton>
        ))}
        <SmallButton tone="ghost" className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => setOpen(false)}>
          Скасувати
        </SmallButton>
      </div>
      {error && <span className="text-xs font-semibold text-brand-red">{error}</span>}
    </div>
  );
}

function ScoreField({
  entry,
  part,
  label,
  api,
  put,
}: {
  entry: BonusEntry;
  part: string;
  label: boolean;
  api: BonusAdminApi;
  put: (entry: BonusEntry) => void;
}) {
  const saved = entry.scores.find((s) => s.part === part);
  const [value, setValue] = useState(saved?.points.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(value);
  const valid = value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= MAX_TOTAL;
  const changed = value.trim() !== (saved?.points.toString() ?? '');

  const save = async () => {
    if (!valid || !changed) return;
    setBusy(true);
    setError(null);
    try {
      put(await api.setScore(entry.id, part, n));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col items-end gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-muted">
          {label ? `«${departmentName(part.slice(5))}»` : 'Бали'}
        </span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_TOTAL}
          placeholder="—"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Бали за «${departmentName(part.slice(5))}»: ${entry.fullName}`}
          className={cn(fieldClass, 'w-20 text-center text-base font-bold tabular-nums')}
        />
        <SmallButton type="submit" tone={changed ? 'green' : 'plain'} disabled={busy || !valid || !changed}>
          {changed || !saved ? 'Зберегти' : 'Збережено ✓'}
        </SmallButton>
      </div>
      {saved && !changed && <span className="text-xs text-subtle">поставив {saved.setBy}</span>}
      {error && <span className="text-xs font-semibold text-brand-red">{error}</span>}
    </form>
  );
}
