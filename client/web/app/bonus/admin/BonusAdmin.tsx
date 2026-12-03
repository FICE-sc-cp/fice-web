'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TelegramLogin, type WidgetUser } from '@/components/ui/TelegramLogin';
import { ApiError } from '@/lib/api';
import { bonusAdminApi, points, type BonusEntry } from '@/lib/bonus';
import { devQuery, errorText, loginString, saveLogin, savedLogin } from '@/lib/shari';
import { cn } from '@/lib/utils';
import { PointsList } from './PointsList';
import { Review } from './Review';
import { Segmented, SmallButton } from './ui';

const noSubscribe = () => () => {};
type Tab = 'review' | 'list';

export function BonusAdmin() {
  // Read from the browser after hydration (null on the server render). Same sign-in as /shari.
  const stored = useSyncExternalStore(noSubscribe, savedLogin, () => null);
  const dev = useSyncExternalStore(noSubscribe, devQuery, () => '');
  const [changed, setChanged] = useState<string | null>(null);
  const login = changed ?? stored;
  const signedIn = !!login || !!dev;
  const api = useMemo(() => bonusAdminApi(login ?? '', dev), [login, dev]);

  const [me, setMe] = useState<string | null>(null);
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
        <h2 className="text-2xl font-extrabold tracking-tight">Вхід для президії</h2>
        <p className="mt-2 text-muted">Увійди через Telegram тим акаунтом, що є в списку президії.</p>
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
          <SmallButton disabled={busy} onClick={() => run(api.exportXlsx)}>
            ⬇ Excel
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
        ]}
      />

      {tab === 'review' ? (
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
