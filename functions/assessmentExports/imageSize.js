/**
 * The pixel size of a picture, read from its header, and the size to draw it
 * at. Word is told a width and a height and uses exactly those, so a guess
 * stretches the picture: a plant diagram came out squashed and circles came
 * out as ovals. Pure — no dependencies.
 */

/** JPEG start-of-frame markers (every SOFn; C4, C8 and CC are not frames). */
function isJpegFrame(marker) {
  return marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker);
}

function jpegSize(buf) {
  let at = 2;
  while (at + 9 < buf.length) {
    if (buf[at] !== 0xFF) return null;
    const marker = buf[at + 1];
    if (marker === 0xFF) { at += 1; continue; }
    if (isJpegFrame(marker)) {
      return {width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5)};
    }
    const length = buf.readUInt16BE(at + 2);
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}

/** @returns {{width:number, height:number}|null} null when the header is unreadable. */
function imagePixelSize(buf) {
  if (!Buffer.isBuffer(buf)) return null;
  let size = null;
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    size = {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
  } else if (buf.length >= 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    size = jpegSize(buf);
  } else if (buf.length >= 10 && buf[0] === 0x47 && buf[1] === 0x49) {
    size = {width: buf.readUInt16LE(6), height: buf.readUInt16LE(8)};
  } else if (buf.length >= 26 && buf[0] === 0x42 && buf[1] === 0x4D) {
    size = {width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22))};
  }
  return size && size.width > 0 && size.height > 0 ? size : null;
}

/**
 * Fit a picture inside a square box, keeping its shape. A small picture is not
 * enlarged. An unreadable size keeps the old 3:2 guess.
 */
function fitImage(size, box) {
  if (!size) return {width: box, height: Math.round(box * 0.66)};
  const scale = Math.min(1, box / size.width, box / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

module.exports = {imagePixelSize, fitImage};
