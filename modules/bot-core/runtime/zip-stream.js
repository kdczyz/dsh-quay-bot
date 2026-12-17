/**
 * Minimal zero-dependency ZIP streamer for the Home Files download feature.
 *
 * Each file is read twice: once to compute its CRC32, once to stream its bytes.
 * That lets us write correct sizes/CRC directly in the local header (no data
 * descriptor), keeping the archive simple and widely compatible. Files are
 * stored uncompressed. A ZIP64 extra field is used for sizes/offsets > 4 GiB.
 */
import { openHomeFileStream } from './home-files.js'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

export function crc32Buffer(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

async function crc32File(filePath) {
  let crc = 0xffffffff
  for await (const chunk of openHomeFileStream(filePath)) {
    for (let i = 0; i < chunk.length; i += 1) crc = CRC_TABLE[(crc ^ chunk[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const dosTime = (date) => ({
  time: ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() / 2) & 0x1f),
  day: (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f),
})

/**
 * Stream a ZIP archive of stored files to `writeChunk(buffer)`.
 * Returns { entries, bytes } with the total byte count written.
 */
export async function streamZip(files, writeChunk, { signal } = {}) {
  const entries = []
  let offset = 0
  const push = async (buf) => {
    if (signal?.aborted) throw new Error('download aborted')
    offset += buf.length
    await writeChunk(buf)
  }

  for (const file of files) {
    const nameBuf = Buffer.from(String(file.name).replace(/^\/+/, ''), 'utf8')
    const size = Number(file.size) || 0
    const crc = await crc32File(file.path)
    const date = new Date(file.mtimeMs || Date.now())
    const { time, day } = dosTime(date)
    const localOffset = offset
    const zip64 = size > 0xffffffff || localOffset > 0xffffffff

    // Local file header (real size/crc, UTF-8 name, stored compression).
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 flag
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(zip64 ? 0xffffffff : size, 18)
    local.writeUInt32LE(zip64 ? 0xffffffff : size, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28) // extra length (local header needs no offset value)
    await push(local)
    await push(nameBuf)

    for await (const chunk of openHomeFileStream(file.path)) {
      if (signal?.aborted) throw new Error('download aborted')
      await push(chunk)
    }

    entries.push({ nameBuf, crc, size, offset: localOffset, date, zip64 })
  }

  // Central directory
  const centralStart = offset
  for (const entry of entries) {
    const { time, day } = dosTime(entry.date)
    let extra = Buffer.alloc(0)
    if (entry.zip64) {
      extra = Buffer.alloc(28)
      extra.writeUInt16LE(0x0001, 0) // zip64 extra id
      extra.writeUInt16LE(24, 2)
      extra.writeBigUInt64LE(BigInt(entry.size), 4) // uncompressed
      extra.writeBigUInt64LE(BigInt(entry.size), 12) // compressed
      extra.writeBigUInt64LE(BigInt(entry.offset), 20) // local header offset
    }
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4) // version made by
    ch.writeUInt16LE(20, 6) // version needed
    ch.writeUInt16LE(0x0800, 8) // UTF-8 flag
    ch.writeUInt16LE(0, 10) // stored
    ch.writeUInt16LE(time, 12)
    ch.writeUInt16LE(day, 14)
    ch.writeUInt32LE(entry.crc, 16)
    ch.writeUInt32LE(entry.zip64 ? 0xffffffff : entry.size, 20)
    ch.writeUInt32LE(entry.zip64 ? 0xffffffff : entry.size, 24)
    ch.writeUInt16LE(entry.nameBuf.length, 28)
    ch.writeUInt16LE(extra.length, 30)
    ch.writeUInt16LE(0, 32) // comment len
    ch.writeUInt16LE(0, 34) // disk start
    ch.writeUInt16LE(0, 36) // internal attrs
    ch.writeUInt32LE(0, 38) // external attrs
    ch.writeUInt32LE(entry.zip64 ? 0xffffffff : entry.offset, 42)
    await push(ch)
    await push(entry.nameBuf)
    if (extra.length) await push(extra)
  }

  const centralSize = offset - centralStart
  const zip64Needed = entries.length > 0xffff || centralSize > 0xffffffff || centralStart > 0xffffffff
  if (zip64Needed) {
    // ZIP64 end of central directory record + locator, then the classic EOCD.
    const z64 = Buffer.alloc(56)
    z64.writeUInt32LE(0x06064b50, 0)
    z64.writeBigUInt64LE(44n, 4) // size of zip64 EOCD record after this field
    z64.writeUInt16LE(45, 12) // version made by
    z64.writeUInt16LE(45, 14) // version needed
    z64.writeUInt32LE(0, 16) // disk number
    z64.writeUInt32LE(0, 20) // disk with central dir
    z64.writeBigUInt64LE(BigInt(entries.length), 24)
    z64.writeBigUInt64LE(BigInt(entries.length), 32)
    z64.writeBigUInt64LE(BigInt(centralSize), 40)
    z64.writeBigUInt64LE(BigInt(centralStart), 48)
    await push(z64)
    const loc = Buffer.alloc(20)
    loc.writeUInt32LE(0x07064b50, 0)
    loc.writeUInt32LE(0, 4)
    loc.writeBigUInt64LE(BigInt(offset), 8)
    loc.writeUInt32LE(1, 16)
    await push(loc)
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(zip64Needed ? 0xffff : entries.length, 8)
  end.writeUInt16LE(zip64Needed ? 0xffff : entries.length, 10)
  end.writeUInt32LE(zip64Needed ? 0xffffffff : centralSize, 12)
  end.writeUInt32LE(zip64Needed ? 0xffffffff : centralStart, 16)
  end.writeUInt16LE(0, 20)
  await push(end)

  return { entries: entries.length, bytes: offset }
}
