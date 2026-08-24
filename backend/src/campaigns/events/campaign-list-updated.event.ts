/**
 * Evento de dominio para actualizaciones en la lista de campañas.
 * Emitido por CampaignsService cuando se crea, edita o elimina una campaña.
 * Escuchado por LobbyGateway para notificar a todos los clientes conectados.
 */
export class CampaignListUpdatedEvent {
  constructor() {}
}
