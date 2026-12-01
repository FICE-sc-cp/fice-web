'use client';

import { useEffect, useRef } from 'react';
import { USER_BOT_USERNAME } from '@/lib/bot';

export type WidgetUser = Record<string, string | number>;

/** Telegram Login Widget of the user bot (its domain must be set in @BotFather → /setdomain). */
export function TelegramLogin({ onAuth }: { onAuth: (user: WidgetUser) => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || !USER_BOT_USERNAME) return;
    (window as unknown as Record<string, unknown>).onTelegramLoginAuth = onAuth;
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.dataset.telegramLogin = USER_BOT_USERNAME;
    script.dataset.size = 'large';
    script.dataset.radius = '12';
    script.dataset.userpic = 'false';
    script.dataset.requestAccess = 'write';
    script.dataset.onauth = 'onTelegramLoginAuth(user)';
    el.appendChild(script);
    return () => el.replaceChildren();
  }, [onAuth]);

  if (!USER_BOT_USERNAME) {
    return (
      <p className="text-sm font-semibold text-brand-red">
        Вхід не налаштовано: немає імені бота (NEXT_PUBLIC_USER_BOT_USERNAME).
      </p>
    );
  }
  return <div ref={box} className="min-h-10" />;
}
