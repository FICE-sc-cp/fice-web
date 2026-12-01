import { BonusDeanStatus, BonusStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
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

export class BonusSettingsDto {
  @IsBoolean()
  open: boolean;
}
