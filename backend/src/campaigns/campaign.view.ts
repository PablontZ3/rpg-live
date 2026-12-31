/** Toda campaña que sale del servidor pasa por aquí: el hash de la contraseña no se envía nunca, y la aventura en marcha solo la recibe el máster. La posición va aparte, ya explicada (`position`) */
export function withoutPassword<T extends { passwordHash: string | null; adventure?: unknown; worldX?: unknown; worldY?: unknown; worldZ?: unknown }>(campaign: T) {
  const { passwordHash, adventure, worldX, worldY, worldZ, ...rest } = campaign;
  return { ...rest, hasPassword: passwordHash !== null };
}
