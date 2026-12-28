/** Toda campaña que sale del servidor pasa por aquí: el hash de la contraseña no se envía nunca, y la aventura en marcha solo la recibe el máster */
export function withoutPassword<T extends { passwordHash: string | null; adventure?: unknown }>(campaign: T) {
  const { passwordHash, adventure, ...rest } = campaign;
  return { ...rest, hasPassword: passwordHash !== null };
}
