import { siteOf } from '../core/library/media'

/** Opens a web page in the normal browser. */
export async function openLink(url: string): Promise<void> {
  if (!siteOf(url)) return
  if (window.desktop) await window.desktop.openLink(url)
  else window.open(url, '_blank', 'noopener')
}
