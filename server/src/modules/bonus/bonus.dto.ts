import { BonusDeanStatus, BonusStatus } from '@prisma/client';
import { DEPARTMENT_SLUGS } from '../../config/department-pages';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const MAX_POINTS = 20;
export const MAX_FILES = 10;
export const MAX_REASON = 4000;

export class BonusFileDto {
  @IsString()
  @MaxLength(100)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;
}

/** Student council departments a member picks (see DEPARTMENT_SLUG). */
export const COUNCIL_DEPARTMENTS = [
  'Проєктний',
  'Медіа',
  'Мерч',
  'ДЯО',
  'Партнерка',
  'Абітка',
];

/** Each role checked in the form: the group it is about, or the departments. */
export class BonusRolesDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  starosta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  deputy?: string;

  /** One or more groups, comma-separated. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  curator?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(COUNCIL_DEPARTMENTS.length)
  @IsIn(COUNCIL_DEPARTMENTS, { each: true })
  council?: string[];
}

/** Name, group and tag: what a student types and the presidium may correct. */
class PersonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  group: string;
}

export class SubmitBonusDto extends PersonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  telegramTag: string;

  @IsInt()
  @Min(1)
  @Max(MAX_POINTS)
  points: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FILES)
  @ValidateNested({ each: true })
  @Type(() => BonusFileDto)
  files?: BonusFileDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => BonusRolesDto)
  roles?: BonusRolesDto;
}

/** Points the presidium gives someone without an application. */
export class AddBonusDto extends PersonDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  telegramTag?: string;

  @IsInt()
  @Min(1)
  @Max(MAX_POINTS)
  points: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_REASON)
  reason?: string;
}

export class UpdateBonusDto {
  @IsOptional()
  @IsEnum(BonusStatus)
  status?: BonusStatus;

  /** The reasoning and the points asked for, while the application is new. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REASON)
  reason?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_POINTS)
  requested?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_POINTS)
  points?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsEnum(BonusDeanStatus)
  deanStatus?: BonusDeanStatus;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  group?: string;

  /** '' clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  telegramTag?: string;
}

export class DeanStatusDto {
  @IsArray()
  @ArrayMaxSize(2000)
  @IsUUID('4', { each: true })
  ids: string[];

  @IsEnum(BonusDeanStatus)
  deanStatus: BonusDeanStatus;
}

export class BonusAdminDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  telegramTag: string;

  /** Only this department's scores; left out: everything. */
  @IsOptional()
  @IsIn(DEPARTMENT_SLUGS)
  departmentSlug?: string;
}

/** Sends an application to the department the applicant meant. */
export class MoveDto {
  @IsIn(DEPARTMENT_SLUGS)
  from: string;

  @IsIn(DEPARTMENT_SLUGS)
  to: string;
}

/** A part's points; null clears it. */
export class ScoreDto {
  @IsOptional()
  @IsInt()
  @Min(-MAX_POINTS)
  @Max(MAX_POINTS)
  points?: number | null;
}

export class BonusSettingsDto {
  @IsBoolean()
  open: boolean;
}
