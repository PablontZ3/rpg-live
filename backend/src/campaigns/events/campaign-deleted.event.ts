/** El máster ha borrado la campaña: quien la tenga abierta debe enterarse */
export class CampaignDeletedEvent {
  constructor(public readonly campaignCode: string) {}
}
