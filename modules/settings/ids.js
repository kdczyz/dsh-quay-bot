/**
 * Shared id generation.
 *
 * Pulled out of `store.js` so that modules which only need `newId` (e.g.
 * `channels.js`) do not have to import the whole settings store — that
 * import used to create a circular dependency (`store.js` -> `channels.js`
 * -> `store.js`).
 */
import { randomUUID } from 'node:crypto'

/** Short, prefixed, collision-resistant id, e.g. `bot_8f3c1a9b2d`. */
export const newId = (prefix) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 10)}`
