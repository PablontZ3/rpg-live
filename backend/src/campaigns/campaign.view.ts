/** Toda campaña que sale del servidor pasa por aquí: el hash de la contraseña no se envía nunca */
export function withoutPassword<T extends { passwordHash: string | null }>(campaign: T) {
  const { passwordHash, ...rest } = campaign;
  return { ...rest, hasPassword: passwordHash !== null };
}
