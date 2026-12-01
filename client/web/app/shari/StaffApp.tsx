'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { TelegramLogin, type WidgetUser } from '@/components/ui/TelegramLogin';
import { ApiError } from '@/lib/api';
import {
  COUNCIL_EMAIL,
  devQuery,
  errorText,
  loginString,
  saveLogin,
  savedLogin,
  staffApi,
  type StaffMe,
} from '@/lib/shari';
import { AdminPanel } from './AdminPanel';
import { GroupPanel } from './GroupPanel';
import { Sphere } from './decor';
import { Banner, ErrorText, Panel, Spinner } from './ui';

const noSubscribe = () => () => {};

export function StaffApp() {
  // Read from the browser after hydration (null on the server render).
  const stored = useSyncExternalStore(noSubscribe, savedLogin, () => null);
  const dev = useSyncExternalStore(noSubscribe, devQuery, () => '');
  const [changed, setChanged] = useState<string | null>(null);
  const [me, setMe] = useState<StaffMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const login = changed ?? stored;

  const api = useMemo(() => staffApi(login ?? '', dev), [login, dev]);
  const signedIn = !!login || !!dev;

  useEffect(() => {
    if (!signedIn) return;
    api.me().then(setMe, (err) => {
      if (err instanceof ApiError && err.status === 401) {
        saveLogin('');
        setChanged('');
      }
      setError(errorText(err));
    });
  }, [api, signedIn]);

  const onAuth = useCallback((user: WidgetUser) => {
    const value = loginString(user);
    saveLogin(value);
    setError(null);
    setChanged(value);
  }, []);

  const logout = () => {
    saveLogin('');
    setChanged('');
    setMe(null);
    setError(null);
  };

  if (login === null) return <Spinner />;
  if (!signedIn) return <SignIn onAuth={onAuth} error={error} />;
  if (!me) return error ? <Banner tone="warn">{error}</Banner> : <Spinner />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.4rem] border border-white/10 bg-white/[0.035] p-2 pl-3 backdrop-blur-sm">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Sphere color="green" size={36} className="text-sm uppercase">
            {me.user.name.slice(0, 1)}
          </Sphere>
          <span className="min-w-0 truncate font-bold">
            {me.user.name}
            {me.user.username && <span className="font-normal text-subtle"> @{me.user.username}</span>}
          </span>
          {me.isAdmin && <Role>{me.isPresidium ? 'президія' : 'адмін шар'}</Role>}
          {me.group && <Role>староста {me.group}</Role>}
        </span>
        <Button variant="ghost" onClick={logout}>
          Вийти
        </Button>
      </div>
      {me.isAdmin ? (
        <AdminPanel api={api} me={me} />
      ) : me.group ? (
        <GroupPanel api={api} group={me.group} />
      ) : (
        <Banner tone="warn">
          Тебе немає у списку старост. Перевір, що в Telegram у тебе той самий
          @тег, що й у списку, або напиши нам:{' '}
          <a href={`mailto:${COUNCIL_EMAIL}`} className="font-semibold underline">
            {COUNCIL_EMAIL}
          </a>
        </Banner>
      )}
    </>
  );
}

const Role = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border border-brand-cyan/30 bg-brand-cyan/10 px-2.5 py-0.5 text-xs font-bold text-brand-cyan">
    {children}
  </span>
);

function SignIn({
  onAuth,
  error,
}: {
  onAuth: (user: WidgetUser) => void;
  error: string | null;
}) {
  return (
    <Panel title="Вхід" icon={<Sphere color="cyan" size={34} className="text-base">✈</Sphere>}>
      <p className="max-w-2xl text-muted">
        Увійди через Telegram — тим акаунтом, @тег якого є у списку старост.
        Telegram запитає, чи дозволити боту Студради писати тобі, — дозволь,
        щоб ми могли звʼязатися щодо шар.
      </p>
      <div className="mt-5">
        <TelegramLogin onAuth={onAuth} />
      </div>
      <div className="mt-3">
        <ErrorText>{error}</ErrorText>
      </div>
    </Panel>
  );
}
