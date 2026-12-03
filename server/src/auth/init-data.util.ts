import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validate } from '@tma.js/init-data-node';

/**
 * Init data is accepted for a day after Telegram issues it, and a mini app
 * kept open (minimized on a phone, a window on desktop) keeps its first one.
 * Such a stale one gets this message rather than "invalid": reopening helps.
 */
export const STALE_INIT_DATA =
  'Мініапка відкрита понад добу: закрий її й відкрий знову';

/** The 401 for init data that failed validate(): stale, or `invalid`. */
export function initDataRejected(
  err: unknown,
  invalid: string,
): UnauthorizedException {
  const stale = err instanceof Error && err.name === 'ExpiredError';
  return new UnauthorizedException(stale ? STALE_INIT_DATA : invalid);
}

export interface TelegramUser {
  id: number;
  username?: string;
  firstName?: string;
  lastName?: string;
}

export interface ResolvedTelegramUser {
  telegramId: bigint;
  username?: string;
  firstName?: string;
  lastName?: string;
  staffName: string;
}

/**
 * Extract the Telegram user from a validated initData query string.
 *
 * We deliberately avoid `@tma.js/init-data-node`'s `parse()`: in v2.0.6 its
 * strict valibot schema throws on init-data that `validate()` accepts, which —
 * because `parse` ran outside the auth try/catch — turned every admin login
 * into an unhandled 500. The `user` field is a plain JSON string, so reading it
 * directly is both simpler and robust. Call only AFTER `validate()` has passed.
 */
export function extractTelegramUser(initData: string): TelegramUser | null {
  const raw = new URLSearchParams(initData).get('user');
  if (!raw) return null;
  try {
    const u = JSON.parse(raw) as Record<string, unknown>;
    if (typeof u.id !== 'number') return null;
    return {
      id: u.id,
      username: typeof u.username === 'string' ? u.username : undefined,
      firstName: typeof u.first_name === 'string' ? u.first_name : undefined,
      lastName: typeof u.last_name === 'string' ? u.last_name : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Validates and extracts a Telegram user from `x-telegram-init-data`.
 * Accepts init data signed by any of the bots named in `tokenKeys`
 * (USER_BOT_TOKEN or TELEGRAM_BOT_TOKEN by default).
 * If AUTH_DISABLED is true, allows fallback parameters for local development.
 */
export function resolveValidatedTelegramUser(
  config: ConfigService,
  initData?: string,
  fallback?: { id?: string; tag?: string },
  tokenKeys: string[] = ['USER_BOT_TOKEN', 'TELEGRAM_BOT_TOKEN'],
): ResolvedTelegramUser {
  const authDisabled = config.get<string>('AUTH_DISABLED') === 'true';

  if (!initData) {
    if (authDisabled && (fallback?.id || fallback?.tag)) {
      const id = fallback.id ? BigInt(fallback.id) : BigInt(0);
      const tag =
        fallback.tag || (fallback.id ? `dev_${fallback.id}` : 'dev_user');
      return {
        telegramId: id,
        username: tag,
        firstName: tag,
        staffName: tag,
      };
    }
    throw new UnauthorizedException('Відсутні дані авторизації Telegram');
  }

  const tokens = tokenKeys
    .map((key) => config.get<string>(key))
    .filter((token): token is string => !!token);

  if (tokens.length) {
    let failure: unknown;
    const isValid = tokens.some((token) => {
      try {
        validate(initData, token);
        return true;
      } catch (err) {
        failure = err;
        return false;
      }
    });
    if (!isValid && !authDisabled) {
      throw initDataRejected(failure, 'Невалідні дані Telegram init data');
    }
  } else if (!authDisabled) {
    throw new UnauthorizedException(
      'Telegram bot token не налаштовано на сервері',
    );
  }

  const user = extractTelegramUser(initData);
  if (!user) {
    if (authDisabled && fallback?.id) {
      return {
        telegramId: BigInt(fallback.id),
        username: fallback.tag,
        staffName: fallback.tag || fallback.id,
      };
    }
    throw new UnauthorizedException(
      'Telegram init data не містить валідного користувача',
    );
  }

  const staffName =
    [user.firstName, user.lastName].filter(Boolean).join(' ') ||
    user.username ||
    String(user.id);

  return {
    telegramId: BigInt(user.id),
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    staffName,
  };
}
