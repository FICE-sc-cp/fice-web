import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { resolveTelegramLogin } from '../../auth/telegram-login.util';
import { APPLICANT_LIMIT_PER_IP, THROTTLE_TTL } from '../../common/throttle';
import {
  AddBonusDto,
  BonusAdminDto,
  BonusSettingsDto,
  DeanStatusDto,
  MoveDto,
  ScoreDto,
  SubmitBonusDto,
  UpdateBonusDto,
} from './bonus.dto';
import { BonusService } from './bonus.service';

/**
 * Додаткові бали: the public form, and the presidium's review behind the
 * Telegram Login Widget (`x-telegram-login`, as on /shari).
 */
@ApiTags('bonus')
@Controller('bonus')
export class BonusController {
  constructor(
    private readonly bonus: BonusService,
    private readonly config: ConfigService,
  ) {}

  private user(req: Request) {
    const login = req.headers['x-telegram-login'];
    const { tgUserId, tgTag } = req.query;
    return resolveTelegramLogin(
      this.config,
      typeof login === 'string' ? login : undefined,
      {
        id: typeof tgUserId === 'string' ? tgUserId : undefined,
        tag: typeof tgTag === 'string' ? tgTag : undefined,
      },
    );
  }

  @Get()
  @ApiOperation({ summary: 'Whether applications are accepted' })
  async status() {
    return { open: await this.bonus.isOpen() };
  }

  @Post()
  @Throttle({ default: { limit: APPLICANT_LIMIT_PER_IP, ttl: THROTTLE_TTL } })
  @ApiOperation({ summary: 'Apply for additional points' })
  submit(@Body() dto: SubmitBonusDto) {
    return this.bonus.submit(dto);
  }

  @Get('admin')
  @ApiOperation({ summary: 'Every application and added row (presidium)' })
  admin(@Req() req: Request) {
    return this.bonus.adminView(this.user(req));
  }

  @Patch('admin/settings')
  @ApiOperation({ summary: 'Open or close the form (presidium)' })
  setOpen(@Req() req: Request, @Body() dto: BonusSettingsDto) {
    return this.bonus.setOpen(this.user(req), dto.open);
  }

  @Post('admin/admins')
  @ApiOperation({ summary: 'Let someone outside the presidium in (presidium)' })
  addAdmin(@Req() req: Request, @Body() dto: BonusAdminDto) {
    return this.bonus.addAdmin(
      this.user(req),
      dto.telegramTag,
      dto.departmentSlug,
    );
  }

  @Delete('admin/admins/:tag')
  @ApiOperation({ summary: 'Take that access away (presidium)' })
  removeAdmin(@Req() req: Request, @Param('tag') tag: string) {
    return this.bonus.removeAdmin(this.user(req), tag);
  }

  @Post('admin/entries')
  @ApiOperation({ summary: 'Give someone points without an application' })
  add(@Req() req: Request, @Body() dto: AddBonusDto) {
    return this.bonus.add(this.user(req), dto);
  }

  @Patch('admin/entries/:id')
  @ApiOperation({ summary: 'Decide, mark for the dean, note or correct a row' })
  update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBonusDto,
  ) {
    return this.bonus.update(this.user(req), id, dto);
  }

  @Put('admin/entries/:id/scores/:part')
  @ApiOperation({
    summary: 'Set one part of the points (a department head: their department)',
  })
  setScore(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('part') part: string,
    @Body() dto: ScoreDto,
  ) {
    return this.bonus.setScore(this.user(req), id, part, dto.points);
  }

  @Post('admin/entries/:id/move')
  @ApiOperation({
    summary: 'Send an application to the department the applicant meant',
  })
  moveDepartment(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveDto,
  ) {
    return this.bonus.moveDepartment(this.user(req), id, dto.from, dto.to);
  }

  @Delete('admin/entries/:id')
  @ApiOperation({ summary: 'Delete a row the presidium added' })
  remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.bonus.remove(this.user(req), id);
  }

  @Patch('admin/dean')
  @ApiOperation({ summary: 'Set the dean office mark of many rows' })
  setDeanStatus(@Req() req: Request, @Body() dto: DeanStatusDto) {
    return this.bonus.setDeanStatus(this.user(req), dto);
  }
}
