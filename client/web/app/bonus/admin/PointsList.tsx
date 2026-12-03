'use client';

import { useMemo, useState } from 'react';
import {
  MAX_POINTS,
  justification,
  partsOf,
  personKey,
  points,
  roleLabels,
  type BonusAdminApi,
  type BonusEntry,
  type DeanStatus,
} from '@/lib/bonus';
import { errorText } from '@/lib/shari';
import { plural } from '@/lib/utils';
import { CopyButton, DEAN, RoleTags, Segmented, SmallButton, fieldClass } from './ui';

type Filter = DeanStatus | 'ALL';
const DEAN_ITEMS = (Object.keys(DEAN) as DeanStatus[]).map((id) => ({ id, label: DEAN[id].label, on: DEAN[id].on }));
const byGroup = (a: string, b: string) => a.localeCompare(b, 'uk', { numeric: true });
const sum = (rows: BonusEntry[]) => rows.reduce((total, e) => total + (e.points ?? 0), 0);
const students = (rows: BonusEntry[]) =>
  plural(new Set(rows.map(personKey)).size, ['студент', 'студенти', 'студентів']);

/** Approved points, by group, as they go to the dean's office. */
export function PointsList({
  api,
  items,
  put,
  drop,
  reload,
  openApplication,
}: {
  api: BonusAdminApi;
  items: BonusEntry[];
  put: (entry: BonusEntry) => void;
  drop: (id: string) => void;
  reload: () => Promise<void>;
  openApplication: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const approved = useMemo(() => items.filter((e) => e.status === 'APPROVED'), [items]);
  const twins = useMemo(() => {
    const byPerson = new Map<string, BonusEntry[]>();
    for (const e of approved) byPerson.set(personKey(e), [...(byPerson.get(personKey(e)) ?? []), e]);
    return byPerson;
  }, [approved]);

  const q = query.trim().toLowerCase();
  const shown = approved.filter(
    (e) =>
      (filter === 'ALL' || e.deanStatus === filter) &&
      (!q || [e.fullName, e.group, e.telegramTag ?? ''].some((v) => v.toLowerCase().includes(q))),
  );
  const groups = [...new Set(shown.map((e) => e.group))].sort(byGroup).map((group) => ({
    group,
    rows: shown.filter((e) => e.group === group).sort((a, b) => a.fullName.localeCompare(b.fullName, 'uk')),
    all: approved.filter((e) => e.group === group),
  }));

  const act = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const setDean = (entry: BonusEntry, deanStatus: DeanStatus) =>
    act(async () => {
      put(await api.update(entry.id, { deanStatus }));
      if (deanStatus === 'PROBLEM') setExpanded(entry.id);
    });

  const markGroup = (rows: BonusEntry[]) =>
    act(async () => {
      const pending = rows.filter((e) => e.deanStatus === 'PENDING');
      await api.setDean(
        pending.map((e) => e.id),
        'ENTERED',
      );
      pending.forEach((e) => put({ ...e, deanStatus: 'ENTERED' }));
    });

  const count = (status: DeanStatus) => approved.filter((e) => e.deanStatus === status).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Пошук: ПІБ, група, тег"
          aria-label="Пошук у списку"
          className={`${fieldClass} sm:max-w-xs`}
        />
        <Segmented
          label="Позначка деканату"
          size="sm"
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'ALL', label: 'Усі', count: approved.length },
            ...DEAN_ITEMS.map((item) => ({ ...item, count: count(item.id) })),
          ]}
        />
        <SmallButton tone={adding ? 'ghost' : 'green'} className="ml-auto" onClick={() => setAdding(!adding)}>
          {adding ? 'Сховати' : '+ Додати бали вручну'}
        </SmallButton>
      </div>

      {adding && <AddForm api={api} onAdded={put} />}
      {error && (
        <p role="alert" className="rounded-xl border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-sm font-semibold text-brand-red">
          {error}
        </p>
      )}

      {groups.length === 0 ? (
        <p className="rounded-[1.75rem] border border-dashed border-border px-4 py-16 text-center text-subtle">
          {approved.length ? 'Нічого не знайдено' : 'Тут зʼявляться підтверджені бали'}
        </p>
      ) : (
        groups.map(({ group, rows, all }) => {
          const entered = all.filter((e) => e.deanStatus === 'ENTERED').length;
          return (
            <section key={group} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-bg-soft px-4 py-3">
                <h3 className="text-lg font-black">{group}</h3>
                <span className="text-sm text-subtle">
                  {students(all)} · {points(sum(all))}
                </span>
                <span className="ml-auto text-sm font-semibold tabular-nums text-muted">
                  внесено {entered}/{all.length}
                </span>
                {all.some((e) => e.deanStatus === 'PENDING') && (
                  <SmallButton
                    className="px-3 py-1.5 text-xs"
                    title="Позначає внесеними всіх, крім рядків із проблемою"
                    onClick={() => markGroup(all)}
                  >
                    Уся група внесена
                  </SmallButton>
                )}
              </header>
              <ul className="divide-y divide-border">
                {rows.map((e) => {
                  const same = twins.get(personKey(e)) ?? [];
                  return (
                    <li key={e.id}>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_3.5rem_auto]">
                        <button
                          type="button"
                          onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                          aria-expanded={expanded === e.id}
                          className="min-w-0 text-left"
                        >
                          <span className="font-bold hover:underline">{e.fullName}</span>
                          {same.length > 1 && (
                            <span className="ml-2 whitespace-nowrap rounded-md bg-brand-orange/15 px-1.5 py-0.5 text-xs font-bold text-brand-orange">
                              ×{same.length} · разом {sum(same)}
                            </span>
                          )}
                          <span className="mt-0.5 block truncate text-xs text-subtle">
                            {[e.telegramTag, e.addedBy ? `додано ${e.addedBy}` : 'заявка', e.note].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                        <span className="text-right text-2xl font-black tabular-nums md:text-center">{e.points}</span>
                        <div className="col-span-2 md:col-span-1">
                          <Segmented
                            label={`Позначка деканату: ${e.fullName}`}
                            size="sm"
                            value={e.deanStatus}
                            onChange={(status) => setDean(e, status)}
                            items={DEAN_ITEMS}
                          />
                        </div>
                      </div>
                      <Reasoning entry={e} />
                      {expanded === e.id && (
                        <EditRow
                          api={api}
                          entry={e}
                          onSaved={(saved) => {
                            put(saved);
                            setExpanded(null);
                          }}
                          onDeleted={() => {
                            drop(e.id);
                            setExpanded(null);
                          }}
                          openApplication={openApplication}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      {shown.length > 0 && (
        <p className="text-right text-sm text-subtle">
          Показано {students(shown)} · {points(sum(shown))}
          <button type="button" onClick={() => act(reload)} className="ml-3 font-bold text-muted hover:text-fg">
            ↻
          </button>
        </p>
      )}
    </div>
  );
}

/** Roles and the reasoning under a row, with quick copies for the dean's database. */
function Reasoning({ entry }: { entry: BonusEntry }) {
  const roles = roleLabels(entry.roles);
  // Scored by parts: the facts behind them are what goes to the dean's database.
  const facts = justification(entry.roles, entry.scores);
  return (
    <div className="-mt-1 flex flex-col gap-2 px-4 pb-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="min-w-0 flex-1">
        <RoleTags labels={roles} />
        {entry.scores.length > 0 && (
          <p className="mt-2 text-xs font-semibold text-subtle">
            {entry.scores
              .map((s) => `${partsOf(entry.roles).find((p) => p.part === s.part)?.label ?? s.part} ${s.points}`)
              .join(' · ')}
          </p>
        )}
        {facts && <p className="mt-2 text-sm font-semibold">{facts}</p>}
        {entry.reason && (
          <p className={`${roles.length || facts ? 'mt-1.5' : ''} line-clamp-2 whitespace-pre-line break-words text-sm text-muted`}>
            {entry.reason}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        <CopyButton text={entry.fullName} label="ПІБ" />
        {(facts || entry.reason) && <CopyButton text={facts || entry.reason} label="Обґрунтування" />}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-subtle">{label}</span>
      {children}
    </label>
  );
}

function EditRow({
  api,
  entry,
  onSaved,
  onDeleted,
  openApplication,
}: {
  api: BonusAdminApi;
  entry: BonusEntry;
  onSaved: (entry: BonusEntry) => void;
  onDeleted: () => void;
  openApplication: (id: string) => void;
}) {
  const [form, setForm] = useState({
    fullName: entry.fullName,
    group: entry.group,
    telegramTag: entry.telegramTag ?? '',
    points: entry.points ?? 1,
    note: entry.note ?? '',
    // What a row the presidium added is for; a student's own words stay as reviewed.
    ...(entry.addedBy ? { reason: entry.reason } : {}),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = entry.deanStatus === 'ENTERED';
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4 border-t border-dashed border-border bg-bg-soft px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        const fixed = locked || entry.scores.length > 0;
        void run(async () => onSaved(await api.update(entry.id, fixed ? { ...form, points: undefined } : form)));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_6rem]">
        <Field label="ПІБ">
          <input className={fieldClass} value={form.fullName} maxLength={150} onChange={(e) => set({ fullName: e.target.value })} />
        </Field>
        <Field label="Група">
          <input className={fieldClass} value={form.group} maxLength={20} onChange={(e) => set({ group: e.target.value })} />
        </Field>
        <Field label="Telegram">
          <input
            className={fieldClass}
            value={form.telegramTag}
            maxLength={50}
            placeholder="@username"
            onChange={(e) => set({ telegramTag: e.target.value })}
          />
        </Field>
        <Field label="Бали">
          <input
            className={fieldClass}
            type="number"
            min={1}
            max={MAX_POINTS}
            disabled={locked || entry.scores.length > 0}
            title={
              locked
                ? 'Внесено в базу деканату: спершу зніми позначку'
                : entry.scores.length
                  ? 'Сума складових: змінюй їх у заявці'
                  : undefined
            }
            value={form.points}
            onChange={(e) => set({ points: Math.min(MAX_POINTS, Math.max(1, Number(e.target.value) || 1)) })}
          />
        </Field>
      </div>
      <Field label="Коментар">
        <input
          autoFocus={entry.deanStatus === 'PROBLEM'}
          className={fieldClass}
          value={form.note}
          maxLength={1000}
          placeholder={entry.deanStatus === 'PROBLEM' ? 'Що не так: деканат не знайшов студента, інша група…' : ''}
          onChange={(e) => set({ note: e.target.value })}
        />
      </Field>
      {entry.addedBy ? (
        <Field label="За що">
          <textarea
            className={`${fieldClass} resize-y`}
            rows={3}
            value={form.reason ?? ''}
            maxLength={4000}
            onChange={(e) => set({ reason: e.target.value })}
          />
        </Field>
      ) : (
        entry.reason && (
          <div>
            <div className="text-xs font-bold text-subtle">Обґрунтування</div>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{entry.reason}</p>
          </div>
        )
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SmallButton type="submit" tone="green" disabled={busy}>
          Зберегти
        </SmallButton>
        {entry.addedBy ? (
          <SmallButton
            tone="red"
            disabled={busy || locked}
            onClick={() => {
              if (window.confirm(`Видалити бали: ${entry.fullName}?`)) {
                void run(async () => {
                  await api.remove(entry.id);
                  onDeleted();
                });
              }
            }}
          >
            Видалити
          </SmallButton>
        ) : (
          <SmallButton tone="ghost" onClick={() => openApplication(entry.id)}>
            Відкрити заявку →
          </SmallButton>
        )}
        {error && <span className="text-sm font-semibold text-brand-red">{error}</span>}
      </div>
    </form>
  );
}

function AddForm({ api, onAdded }: { api: BonusAdminApi; onAdded: (entry: BonusEntry) => void }) {
  const empty = { fullName: '', group: '', telegramTag: '', points: 1, reason: '' };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <form
      className="flex flex-col gap-4 rounded-2xl border border-brand-green/40 bg-surface p-4 sm:p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const entry = await api.add(form);
          onAdded(entry);
          setAdded(`${entry.fullName}, ${entry.group}: ${points(entry.points ?? 0)}`);
          setForm({ ...empty, group: entry.group });
        } catch (err) {
          setError(errorText(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_6rem]">
        <Field label="ПІБ">
          <input required className={fieldClass} value={form.fullName} maxLength={150} onChange={(e) => set({ fullName: e.target.value })} />
        </Field>
        <Field label="Група">
          <input required className={fieldClass} value={form.group} maxLength={20} placeholder="ІП-31" onChange={(e) => set({ group: e.target.value })} />
        </Field>
        <Field label="Telegram · необовʼязково">
          <input className={fieldClass} value={form.telegramTag} maxLength={50} placeholder="@username" onChange={(e) => set({ telegramTag: e.target.value })} />
        </Field>
        <Field label="Бали">
          <input
            className={fieldClass}
            type="number"
            min={1}
            max={MAX_POINTS}
            value={form.points}
            onChange={(e) => set({ points: Math.min(MAX_POINTS, Math.max(1, Number(e.target.value) || 1)) })}
          />
        </Field>
      </div>
      <Field label="За що · необовʼязково">
        <input className={fieldClass} value={form.reason} maxLength={4000} onChange={(e) => set({ reason: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <SmallButton type="submit" tone="green" disabled={busy}>
          Додати до списку
        </SmallButton>
        {error && <span className="text-sm font-semibold text-brand-red">{error}</span>}
        {added && !error && <span className="text-sm text-brand-green">Додано: {added}</span>}
      </div>
    </form>
  );
}
