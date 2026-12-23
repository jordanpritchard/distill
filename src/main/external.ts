import { EXTERNAL_HOSTS } from '../shared/models'

/** Distill opens only https links to an exact list of hosts (sec.gov, the AI companies' key pages, GitHub). */
export function isAllowedExternal(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && EXTERNAL_HOSTS.has(u.hostname) && !u.username && !u.password
  } catch {
    return false
  }
}
