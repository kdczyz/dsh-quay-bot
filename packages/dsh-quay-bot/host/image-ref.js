/**
 * Image attachment reference repair.
 *
 * The DSH attachment store verifies every read against the reference fields
 * (`attachmentId`, `mediaType`, `width`, `height`, `bytes`). A reference that
 * only carries `attachmentId` + `mediaType` — which is what older public-bot
 * clients sent after `POST /botmode/api/image` — fails that verification with
 * `ATTACHMENT_CORRUPT` ("Stored attachment metadata does not match its
 * reference.") and poisons the whole Session, because the message keeps the
 * broken reference forever.
 *
 * The object file itself is content addressed (`objects/<sha256>`), so the
 * authoritative metadata can be recovered from the bytes alone. This module
 * fills the missing fields before the reference reaches the Session.
 */
import { readFile } from 'node:fs/promises'

const JPEG = 0
const PNG = 1
const WEBP = 2
const GIF = 3

function jpegSize(buf) {
  let off = 2
  while (off + 9 < buf.length) {
    if (buf[off] !== 0xff) { off += 1; continue }
    const marker = buf[off + 1]
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { off += 2; continue }
    if (off + 4 > buf.length) return null
    const len = buf.readUInt16BE(off + 2)
    if (len < 2) return null
    // SOF0..SOF15 minus DHT(C4)/JPG(C8)/DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) }
    }
    off += 2 + len
  }
  return null
}

function webpSize(buf) {
  const fourcc = buf.toString('ascii', 12, 16)
  if (fourcc === 'VP8X') {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) }
  }
  if (fourcc === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff }
  }
  if (fourcc === 'VP8L') {
    const b = buf.readUInt32LE(21)
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }
  }
  return null
}

/**
 * Read intrinsic format and pixel dimensions from encoded image bytes.
 * @param {Uint8Array} data - complete encoded image bytes (any supported format).
 * @returns {{mediaType: string, width: number, height: number}|null} metadata, or `null` when unrecognised.
 */
export function probeImageHeader(data) {
  if (!data || data.byteLength < 16) return null
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  const endian = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? JPEG
    : buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 ? PNG
      : buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' ? WEBP
        : buf.toString('ascii', 0, 3) === 'GIF' ? GIF
          : -1
  if (endian === JPEG) {
    const size = jpegSize(buf)
    return size && size.width > 0 && size.height > 0 ? { mediaType: 'image/jpeg', ...size } : null
  }
  if (endian === PNG) {
    const width = buf.readUInt32BE(16)
    const height = buf.readUInt32BE(20)
    return width > 0 && height > 0 ? { mediaType: 'image/png', width, height } : null
  }
  if (endian === WEBP) {
    const size = webpSize(buf)
    return size && size.width > 0 && size.height > 0 ? { mediaType: 'image/webp', ...size } : null
  }
  if (endian === GIF) {
    const width = buf.readUInt16LE(6)
    const height = buf.readUInt16LE(8)
    return width > 0 && height > 0 ? { mediaType: 'image/gif', width, height } : null
  }
  return null
}

function positive(value) {
  return Number.isFinite(value) && value > 0
}

/**
 * Fill in the metadata a stored image reference is missing.
 * @param attachments - DSH attachments service (`imageHostPath` is the only method used).
 * @param image - the reference as received from a client.
 * @returns a complete reference when the object bytes are readable, otherwise the input unchanged.
 */
export async function completeImageRef(attachments, image) {
  if (!image || typeof image !== 'object') return image
  const complete = positive(image.width) && positive(image.height) && positive(image.bytes)
  if (complete) return image
  if (!attachments || typeof attachments.imageHostPath !== 'function') return image
  let path
  try {
    path = attachments.imageHostPath({ ...image, width: 0, height: 0, bytes: 0 })
  } catch (_error) {
    return image
  }
  if (typeof path !== 'string' || path === '') return image
  let data
  try {
    data = await readFile(path)
  } catch (_error) {
    return image
  }
  const meta = probeImageHeader(data)
  return {
    ...image,
    mediaType: meta?.mediaType ?? image.mediaType,
    width: meta?.width ?? image.width,
    height: meta?.height ?? image.height,
    bytes: data.byteLength,
  }
}

/** True when a reference carries everything the DSH attachment store verifies. */
export function isCompleteImageRef(image) {
  return Boolean(image
    && typeof image.attachmentId === 'string' && image.attachmentId !== ''
    && typeof image.mediaType === 'string' && image.mediaType !== ''
    && positive(image.width) && positive(image.height) && positive(image.bytes))
}