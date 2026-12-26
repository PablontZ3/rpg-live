/**
 * Alguien deja de estar en una campaña sin pasar por la sala (borra el personaje
 * que llevaba). LobbyGateway avisa a la sala y saca de ella sus sockets.
 */
export class MembershipEndedEvent {
  constructor(
    public readonly campaignCode: string,
    public readonly userId: string,
  ) {}
}
