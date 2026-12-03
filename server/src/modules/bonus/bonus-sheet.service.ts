import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { errorMessage } from '../../common/log-safe';
import { PrismaService } from '../../database/prisma.service';
import { GoogleSheetsService } from '../applicant/google-sheets.service';
import { cell, FIELDS } from '../event/registration-sheets.service';
import {
  APPLICATION_COLUMNS,
  applicationsTable,
  BonusCell,
  TINTS,
} from './bonus-table';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TICK_MS = 30_000;
const PAUSE_AFTER_ERROR_MS = 5 * 60_000;
const REASON = APPLICATION_COLUMNS.findIndex(([t]) => t === 'Обґрунтування');

const rgb = (hex: string) => ({
  red: parseInt(hex.slice(1, 3), 16) / 255,
  green: parseInt(hex.slice(3, 5), 16) / 255,
  blue: parseInt(hex.slice(5, 7), 16) / 255,
});

function sheetCell(value: BonusCell, header: boolean) {
  if (typeof value === 'number') {
    return { userEnteredValue: { numberValue: value } };
  }
  if (typeof value === 'object' && 'tint' in value) {
    const { bg, fg } = TINTS[value.tint];
    return {
      userEnteredValue: { stringValue: value.text },
      userEnteredFormat: {
        backgroundColor: rgb(bg),
        textFormat: { bold: true, foregroundColor: rgb(fg) },
      },
    };
  }
  return cell(value, header);
}

/**
 * batchUpdate requests that leave `table` in the first columns of the tab:
 * the grid grows when needed and those columns are rewritten whole, so a
 * status changed on the site shows up in its row. `style` adds the looks:
 * frozen header, column widths, rows aligned to the top and the reasoning
 * cut to one line (open the cell to read it).
 */
export function sheetRequests(
  sheetId: number,
  grid: { rowCount?: number; columnCount?: number } | undefined,
  table: BonusCell[][],
  style: boolean,
): object[] {
  const width = table[0].length;
  const requests: object[] = [];
  const rows = grid?.rowCount ?? 0;
  const columns = grid?.columnCount ?? 0;
  if (rows < table.length) {
    requests.push({
      appendDimension: {
        sheetId,
        dimension: 'ROWS',
        length: table.length - rows,
      },
    });
  }
  if (columns < width) {
    requests.push({
      appendDimension: {
        sheetId,
        dimension: 'COLUMNS',
        length: width - columns,
      },
    });
  }
  requests.push(
    {
      updateCells: {
        range: { sheetId, startColumnIndex: 0, endColumnIndex: width },
        fields: FIELDS,
      },
    },
    {
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: table.map((row, i) => ({
          values: row.map((value) => sheetCell(value, i === 0)),
        })),
        fields: FIELDS,
      },
    },
  );
  if (!style) return requests;
  return [
    ...requests,
    {
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
        fields: 'gridProperties.frozenRowCount',
      },
    },
    ...APPLICATION_COLUMNS.map(([, pixelSize], i) => ({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: i,
          endIndex: i + 1,
        },
        properties: { pixelSize },
        fields: 'pixelSize',
      },
    })),
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 1, endColumnIndex: width },
        cell: { userEnteredFormat: { verticalAlignment: 'TOP' } },
        fields: 'userEnteredFormat.verticalAlignment',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          startColumnIndex: REASON,
          endColumnIndex: REASON + 1,
        },
        cell: { userEnteredFormat: { wrapStrategy: 'CLIP' } },
        fields: 'userEnteredFormat.wrapStrategy',
      },
    },
  ];
}

/**
 * Students' applications for additional points mirrored into the first tab
 * of one spreadsheet, on when GOOGLE_BONUS_SPREADSHEET_ID is set and the
 * service account can edit it. The first pass after a start writes every
 * application there is; then the tab is rewritten whenever one changes.
 * Applications are never deleted, so rows keep their places and people can
 * add their own columns to the right.
 */
// ponytail: the whole tab is rewritten on any change; fine for a few thousand rows.
@Injectable()
export class BonusSheetService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BonusSheetService.name);
  private timer?: NodeJS.Timeout;
  private seen = '';
  private styled = false;
  private ticking = false;
  private pausedUntil = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleSheetsService,
    private readonly config: ConfigService,
  ) {}

  private get spreadsheetId(): string {
    return this.config.get<string>('GOOGLE_BONUS_SPREADSHEET_ID')?.trim() ?? '';
  }

  onModuleInit() {
    if (!this.spreadsheetId) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.ticking || Date.now() < this.pausedUntil) return;
    this.ticking = true;
    try {
      const rows = await this.prisma.bonusApplication.findMany({
        where: { addedBy: null },
      });
      const web =
        this.config.get<string>('PUBLIC_WEB_URL')?.trim() ||
        'https://fice-sc.kpi.ua';
      const table = applicationsTable(rows, web);
      const key = JSON.stringify(table);
      if (key === this.seen) return; // one query per tick when nothing changed

      const token = await this.google.getAccessToken();
      const { sheets } = await this.call<{
        sheets: {
          properties: {
            sheetId: number;
            gridProperties?: { rowCount?: number; columnCount?: number };
          };
        }[];
      }>(token, 'GET', '?fields=sheets.properties(sheetId,gridProperties)');
      const { sheetId, gridProperties } = sheets[0].properties;
      await this.call(token, 'POST', ':batchUpdate', {
        requests: sheetRequests(sheetId, gridProperties, table, !this.styled),
      });
      this.seen = key;
      this.styled = true;
    } catch (err) {
      this.pausedUntil = Date.now() + PAUSE_AFTER_ERROR_MS;
      this.logger.warn(
        'Bonus sheet sync failed, next try in 5 min: ' + errorMessage(err),
      );
    } finally {
      this.ticking = false;
    }
  }

  private async call<T>(
    token: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${API}/${this.spreadsheetId}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      throw new Error(
        `Google Sheets ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
    }
    return (await res.json()) as T;
  }
}
