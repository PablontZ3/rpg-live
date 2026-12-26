/** Id del usuario que lleva el JWT (en base64url, que `atob` no entiende tal cual) */
export function decodeUserId(token: string): string {
  return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
}
