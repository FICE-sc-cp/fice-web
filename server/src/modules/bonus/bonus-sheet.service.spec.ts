import type { ConfigService } from '@nestjs/config';
import type { BonusApplication } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import type { GoogleSheetsService } from '../applicant/google-sheets.service';
import { BonusSheetService } from './bonus-sheet.service';

const row = (over: Partial<BonusApplication>): BonusApplication => ({
  id: 'x',
  fullName: 'Шевченко Тарас Григорович',
  group: 'ІП-31',
  telegramTag: '@taras_s',
  requested: 5,
  reason: 'Організовував захід',
  files: [],
  roles: {},
  status: 'NEW',
  points: null,
  note: null,
  deanStatus: 'PENDING',
  addedBy: null,
  reviewedBy: null,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  ...over,
});

type Cell = {
  userEnteredValue: { stringValue?: string; numberValue?: number };
  userEnteredFormat?: object;
  textFormatRuns?: { format: { link?: { uri: string } } }[];
};
type Request = {
  appendDimension?: { dimension: string };
  updateSheetProperties?: object;
  updateCells?: { rows?: { values: Cell[] }[] };
};

describe('BonusSheetService', () => {
  const calls: { url: string; body?: { requests: Request[] } }[] = [];
  let rows: BonusApplication[];

  beforeEach(() => {
    calls.length = 0;
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      calls.push({
        url,
        body: init?.body
          ? (JSON.parse(init.body as string) as { requests: Request[] })
          : undefined,
      });
      const json = url.includes('fields=')
        ? {
            sheets: [
              {
                properties: {
                  sheetId: 0,
                  gridProperties: { rowCount: 2, columnCount: 26 },
                },
              },
            ],
          }
        : {};
      return Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
    }) as unknown as typeof fetch;
  });

  function service() {
    const prisma = {
      bonusApplication: {
        // The service asks for applications only (addedBy: null).
        findMany: () => Promise.resolve(rows.filter((r) => !r.addedBy)),
      },
    };
    const config = {
      get: (key: string) =>
        ({
          GOOGLE_BONUS_SPREADSHEET_ID: 'sheet',
          PUBLIC_WEB_URL: 'https://site',
        })[key],
    };
    const google = { getAccessToken: () => Promise.resolve('token') };
    return new BonusSheetService(
      prisma as unknown as PrismaService,
      google as unknown as GoogleSheetsService,
      config as unknown as ConfigService,
    );
  }

  it('writes every application with file links, then only on changes', async () => {
    rows = [
      row({
        id: 'b',
        createdAt: new Date('2026-12-02T10:00:00Z'),
        roles: {
          starosta: 'ІП-31',
          council: ['Медіа', 'Інше'],
          councilOther: 'Спорт',
        },
        status: 'APPROVED',
        points: 4,
        deanStatus: 'ENTERED',
        files: [{ url: '/uploads/a.pdf', name: 'сертифікат.pdf' }],
      }),
      row({ id: 'a', fullName: 'Коваль Марія Петрівна' }),
      row({ id: 'm', addedBy: '@boss' }),
    ];
    const sync = service();
    await sync.tick();

    const batch = calls.find((c) => c.url.endsWith(':batchUpdate'))!;
    const requests = batch.body!.requests;
    const written = requests.find((r) => r.updateCells?.rows)!.updateCells!
      .rows!;
    const text = (r: number, c: number) =>
      written[r].values[c].userEnteredValue.stringValue ??
      written[r].values[c].userEnteredValue.numberValue;
    expect(written).toHaveLength(3); // header + two applications, oldest first
    expect(text(0, 1)).toBe('ПІБ');
    expect(text(1, 1)).toBe('Коваль Марія Петрівна');
    expect(text(2, 4)).toBe('Староста ІП-31 · Студрада: Медіа, Інше (Спорт)');
    expect(text(2, 5)).toBe(5);
    expect(text(2, 10)).toBe(4);
    expect(text(2, 11)).toBe('внесено');
    expect(written[2].values[11].userEnteredFormat).toBeDefined(); // painted
    expect(written[2].values[8].textFormatRuns?.[0].format.link?.uri).toBe(
      'https://site/uploads/a.pdf',
    );
    expect(requests.some((r) => r.appendDimension?.dimension === 'ROWS')).toBe(
      true,
    );
    expect(requests.some((r) => r.updateSheetProperties)).toBe(true);

    calls.length = 0;
    await sync.tick();
    expect(calls).toHaveLength(0);

    rows[1] = { ...rows[1], status: 'REJECTED' };
    await sync.tick();
    const again = calls.find((c) => c.url.endsWith(':batchUpdate'))!.body!
      .requests;
    expect(again.some((r) => r.updateSheetProperties)).toBe(false); // looks only once
  });
});
