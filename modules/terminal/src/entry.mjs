/**
 * Browser bundle entry for the Bot workspace terminal (`@xterm/xterm` v6 + official addons).
 *
 * Exposes `window.__DSH_XTERM__` so `client.js` can mount a full PC-native
 * terminal emulator (WebGL2 GPU renderer with DOM fallback, FitAddon,
 * Unicode11 CJK/emoji widths, WebLinksAddon, SearchAddon, and bundled xterm CSS)
 * with zero external runtime dependencies.
 */
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { SearchAddon } from '@xterm/addon-search'
import xtermCss from '@xterm/xterm/css/xterm.css'

const api = {
  version: '6.0.0',
  Terminal,
  FitAddon,
  WebglAddon,
  WebLinksAddon,
  Unicode11Addon,
  SearchAddon,
  css: typeof xtermCss === 'string' ? xtermCss : '',
}

if (typeof window !== 'undefined') {
  window.__DSH_XTERM__ = api
}

export default api
export { Terminal, FitAddon, WebglAddon, WebLinksAddon, Unicode11Addon, SearchAddon, xtermCss as css }
