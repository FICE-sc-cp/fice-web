import { Module } from '@nestjs/common';
import { GoogleSheetsService } from '../applicant/google-sheets.service';
import { BonusSheetService } from './bonus-sheet.service';
import { BonusController } from './bonus.controller';
import { BonusService } from './bonus.service';

@Module({
  controllers: [BonusController],
  providers: [BonusService, BonusSheetService, GoogleSheetsService],
})
export class BonusModule {}
