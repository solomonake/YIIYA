const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** The hostname in lower case, or null if it is not one. */
export function normalizeHostname(raw: string): string | null {
  const host = raw.toLowerCase();
  return HOSTNAME.test(host) ? host : null;
}
