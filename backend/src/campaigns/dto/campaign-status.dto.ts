import { IsIn } from 'class-validator';

/** Lo que el máster puede poner a mano; LOBBY y COMBAT los fija el propio juego */
export const MANUAL_STATUSES = ['EXPLORATION', 'PAUSED', 'FINISHED'] as const;

export class UpdateCampaignStatusDto {
  @IsIn(MANUAL_STATUSES)
  status: (typeof MANUAL_STATUSES)[number];
}
