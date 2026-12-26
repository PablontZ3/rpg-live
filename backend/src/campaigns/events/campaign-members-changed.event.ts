/**
 * Alguien ha entrado o salido de una campaña por REST. LobbyGateway lo escucha
 * para que la sala de espera se actualice sin recargar.
 */
export class CampaignMembersChangedEvent {
  constructor(
    public readonly campaignId: string,
    public readonly campaignCode: string,
  ) {}
}
