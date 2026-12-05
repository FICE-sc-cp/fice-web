'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TelegramLogin, type WidgetUser } from '@/components/ui/TelegramLogin';
import { ApiError } from '@/lib/api';
import {
  DEPARTMENT_SLUG,
  bonusAdminApi,
  departmentName,
  points,
  type BonusAdminApi,
  type BonusAdminEntry,
  type BonusEntry,
} from '@/lib/bonus';
import { devQuery, errorText, loginString, saveLogin, savedLogin } from '@/lib/shari';
import { cn } from '@/lib/utils';
import { DeptCabinet } from './DeptCabinet';
import { PointsList } from './PointsList';
import { Review } from './Review';
import { Segmented, SmallButton, fieldClass } from './ui';

const noSubscribe = () => () => {};
type Tab = 'review' | 'list' | 'access';

export function BonusAdmin() {
  // Read from the browser after hydration (null on the server render). Same sign-in as /shari.
  const stored = useSyncExternalStore(noSubscribe, savedLogin, () => null);
  const dev = useSyncExternalStore(noSubscribe, devQuery, () => '');
  const [changed, setChanged] = useState<string | null>(null);
  const login = changed ?? stored;
  const signedIn = !!login || !!dev;
  const api = useMemo(() => bonusAdminApi(login ?? '', dev), [login, dev]);

  const [me, setMe] = useState<string | null>(null);
  const [isPresidium, setIsPresidium] = useState(false);
  const [isAdmin, setIsAdmin] = useState(true);
  const [departments, setDepartments] = useState<string[]>([]);
  const [admins, setAdmins] = useState<BonusAdminEntry[]>([]);
  const [open, setOpen] = useState(true);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [items, setItems] = useState<BonusEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('review');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api.view().then(
        (view) => {
          setMe(view.me);
          setIsPresidium(view.isPresidium);
          setIsAdmin(view.isAdmin);
          setDepartments(view.departments);
          setAdmins(view.admins);
          setOpen(view.open);
          setSheetUrl(view.sheetUrl);
          setItems(view.items);
          setError(null);
        },
        (err) => {
          if (err instanceof ApiError && err.status === 401) {
            saveLogin('');
            setChanged('');
          }
          setError(errorText(err));
        },
      ),
    [api],
  );

  useEffect(() => {
    if (signedIn) void load();
  }, [load, signedIn]);

  const onAuth = useCallback((user: WidgetUser) => {
    const value = loginString(user);
    saveLogin(value);
    setError(null);
    setChanged(value);
  }, []);

  const logout = () => {
    saveLogin('');
    setChanged('');
    setItems(null);
    setMe(null);
    setError(null);
  };

  /** Puts a changed row in place (or adds a new one). */
  const put = useCallback((entry: BonusEntry) => {
    setItems((list) => {
      if (!list) return list;
      if (!list.some((e) => e.id === entry.id)) return [...list, entry];
      return list.map((e) => (e.id === entry.id ? entry : e));
    });
  }, []);
  const drop = useCallback((id: string) => setItems((list) => list?.filter((e) => e.id !== id) ?? list), []);

  /** One call at a time from the header, with its error shown in place. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (login === null) return null;
  if (!signedIn) {
    return (
      <Card className="max-w-xl">
        <h2 className="text-2xl font-extrabold tracking-tight">Вхід</h2>
        <p className="mt-2 text-muted">
          Увійди через Telegram. Сюди пускає президію і тих, кому вона дала доступ.
        </p>
        <div className="mt-6">
          <TelegramLogin onAuth={onAuth} />
        </div>
        {error && <p className="mt-3 text-sm font-semibold text-brand-red">{error}</p>}
      </Card>
    );
  }
  if (!items) {
    return error ? (
      <Card className="max-w-xl">
        <p className="font-semibold text-brand-orange">{error}</p>
        <SmallButton className="mt-5" onClick={logout}>
          Увійти іншим акаунтом
        </SmallButton>
      </Card>
    ) : (
      <div className="flex justify-center py-24">
        <div className="size-9 animate-spin rounded-full border-[3px] border-brand-green border-t-transparent" />
      </div>
    );
  }

  // A department head: only the scoring of their department.
  if (!isAdmin) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <SmallButton tone="ghost" disabled={busy} onClick={() => run(load)}>
            ↻ Оновити
          </SmallButton>
          <span className="ml-1 hidden text-sm text-subtle sm:inline">{me}</span>
          <SmallButton tone="ghost" onClick={logout}>
            Вийти
          </SmallButton>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-sm font-semibold text-brand-red">
            {error}
          </p>
        )}
        <DeptCabinet api={api} items={items} departments={departments} put={put} drop={drop} />
      </div>
    );
  }

  const count = (pred: (e: BonusEntry) => boolean) => items.filter(pred).length;
  const approved = items.filter((e) => e.status === 'APPROVED');
  const entered = approved.filter((e) => e.deanStatus === 'ENTERED').length;
  const fresh = count((e) => e.status === 'NEW');
  const applications = count((e) => !e.addedBy);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={cn(
            'flex flex-wrap items-center gap-3 rounded-2xl border bg-surface py-2 pl-4 pr-2',
            open ? 'border-brand-green/40' : 'border-brand-orange/50',
          )}
        >
          <span aria-hidden className={cn('size-2.5 rounded-full', open ? 'bg-brand-green' : 'bg-brand-orange')} />
          <span className="text-sm font-bold">
            {open ? 'Форма відкрита: приймає заявки' : 'Форма закрита: заявки не приймаються'}
          </span>
          <SmallButton
            tone={open ? 'red' : 'green'}
            className="px-3.5 py-1.5"
            disabled={busy}
            onClick={() => {
              if (open && !window.confirm('Закрити форму? Студенти більше не зможуть подати заявку.')) return;
              void run(async () => setOpen((await api.setOpen(!open)).open));
            }}
          >
            {open ? 'Закрити форму' : 'Відкрити форму'}
          </SmallButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SmallButton tone="ghost" disabled={busy} onClick={() => run(load)} title="Підтягнути зміни інших членів президії">
            ↻ Оновити
          </SmallButton>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-bold text-fg transition hover:border-white/40"
            >
              Google Таблиця ↗
            </a>
          )}
          <span className="ml-1 hidden text-sm text-subtle sm:inline">{me}</span>
          <SmallButton tone="ghost" onClick={logout}>
            Вийти
          </SmallButton>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-sm font-semibold text-brand-red">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Чекають на розгляд" value={fresh} sub={`із ${applications} заявок`} tone="text-brand-cyan" />
        <Stat
          label="Підтверджено"
          value={approved.length}
          sub={points(approved.reduce((sum, e) => sum + (e.points ?? 0), 0))}
          tone="text-brand-green"
        />
        <Stat label="Відхилено" value={count((e) => e.status === 'REJECTED')} tone="text-brand-red" />
        <Stat label="Внесено в базу деканату" value={entered} sub={`із ${approved.length}`} tone="text-fg">
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-brand-green transition-[width]"
              style={{ width: `${approved.length ? (entered / approved.length) * 100 : 0}%` }}
            />
          </div>
        </Stat>
      </div>

      <Segmented
        label="Розділ"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'review', label: 'Заявки', count: fresh || undefined, on: 'bg-brand-cyan text-black' },
          { id: 'list', label: 'Список балів', count: approved.length, on: 'bg-brand-green text-black' },
          ...(isPresidium ? [{ id: 'access' as const, label: 'Доступ', on: 'bg-brand-purple text-white' }] : []),
        ]}
      />

      {tab === 'access' && isPresidium ? (
        <Access api={api} admins={admins} onChange={setAdmins} />
      ) : tab === 'review' ? (
        <Review api={api} items={items} selected={selected} onSelect={setSelected} put={put} />
      ) : (
        <PointsList
          api={api}
          items={items}
          put={put}
          drop={drop}
          reload={load}
          openApplication={(id) => {
            setSelected(id);
            setTab('review');
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn('rounded-[1.75rem] border border-border bg-surface p-5 sm:p-7', className)}>{children}</section>;
}

function Stat({
  label,
  value,
  sub,
  tone,
  children,
}: {
  label: string;
  value: number;
  sub?: string;
  tone: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="text-xs font-bold text-subtle sm:text-sm">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={cn('text-3xl font-black tabular-nums sm:text-4xl', tone)}>{value}</span>
        {sub && <span className="text-sm text-subtle">{sub}</span>}
      </div>
      {children}
    </div>
  );
}

/** Who else may work here besides the presidium (as on /shari). */
function Access({
  api,
  admins,
  onChange,
}: {
  api: BonusAdminApi;
  admins: BonusAdminEntry[];
  onChange: (admins: BonusAdminEntry[]) => void;
}) {
  const [tag, setTag] = useState('');
  const [department, setDepartment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<BonusAdminEntry[]>) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await action());
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-3xl">
      <h2 className="text-2xl font-extrabold tracking-tight">Доступ</h2>
      <p className="mt-2 text-muted">
        Президія має доступ завжди, а голови департаментів (з @тегом в адмінці сайту) заходять самі й оцінюють
        свій департамент. Тут можна дати повний доступ ще комусь (людина бачить і змінює все те саме, крім цього
        списку) або додати заступника голови, щоб він оцінював один департамент.
      </p>
      <div className="mt-5">
        <Segmented
          label="Який доступ"
          size="sm"
          value={department}
          onChange={setDepartment}
          items={[
            { id: '', label: 'Повний доступ' },
            ...Object.entries(DEPARTMENT_SLUG).map(([name, slug]) => ({ id: slug, label: name })),
          ]}
        />
      </div>
      <form
        className="mt-3 flex flex-wrap items-center gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => api.addAdmin(tag, department || undefined))) setTag('');
        }}
      >
        <input
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          placeholder="@username"
          aria-label="Тег у Telegram"
          maxLength={80}
          className={`${fieldClass} sm:w-72`}
        />
        <SmallButton type="submit" tone="green" disabled={busy || !tag.trim()}>
          Дати доступ
        </SmallButton>
      </form>
      <p className="mt-3 text-sm text-subtle">
        Доступ привʼяжеться до Telegram-акаунта, коли людина вперше увійде сюди, тож попроси її зайти одразу.
      </p>
      {error && <p className="mt-2 text-sm font-semibold text-brand-red">{error}</p>}
      {admins.length > 0 && (
        <ul className="mt-5 divide-y divide-border rounded-2xl border border-border">
          {admins.map((a) => (
            <li key={a.telegramTag} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-[12rem] flex-1">
                <div className="font-bold">{a.telegramTag}</div>
                <div className="text-sm text-subtle">
                  {a.departmentSlug ? `оцінює «${departmentName(a.departmentSlug)}» · ` : 'повний доступ · '}
                  додали: {a.addedBy}
                </div>
              </div>
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-bold',
                  a.signedIn ? 'bg-brand-green/15 text-brand-green' : 'bg-white/[0.06] text-subtle',
                )}
              >
                {a.signedIn ? 'вже входили' : 'ще не входили'}
              </span>
              <SmallButton
                tone="red"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Забрати доступ у ${a.telegramTag}?`)) void run(() => api.removeAdmin(a.telegramTag));
                }}
              >
                Забрати доступ
              </SmallButton>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
