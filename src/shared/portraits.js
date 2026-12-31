// The monster portraits from the user's own UI.svo. Nothing of them is shipped with the tools.
// ICONMONS.TXV is one DDS texture in BC1 with 20 portraits per row, 88 pixels each in a grid of 100.
const PER_ROW = 20;
const GRID = 100;
const MARGIN = 4;
export const PORTRAIT_SIZE = 88;
export const SHEET_SIZE = 2048;
export const portraitAt = (icon) => [(icon % PER_ROW) * GRID + MARGIN, Math.floor(icon / PER_ROW) * GRID + MARGIN];

// BC1 without transparency: blocks of 4 x 4 pixels with two colors, two mixtures of them and 2 bits per pixel.
export function decodeBc1(data, width, height) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const color = (v) => [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
  let p = 0;
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4, p += 8) {
      const first = data.getUint16(p, true);
      const second = data.getUint16(p + 2, true);
      const [a, b] = [color(first), color(second)];
      const mix = (s, t) => a.map((v, i) => (v * s + b[i] * t) / (s + t));
      const palette = first > second ? [a, b, mix(2, 1), mix(1, 2)] : [a, b, mix(1, 1), [0, 0, 0]];
      const bits = data.getUint32(p + 4, true);
      for (let i = 0; i < 16; i++) pixels.set([...palette[(bits >>> (i * 2)) & 3], 255], ((y + (i >> 2)) * width + x + (i & 3)) * 4);
    }
  }
  return pixels;
}

// Returns one WebP image, or null if the texture is missing or looks different: the tools also work without portraits.
export async function decodePortraits(file) {
  const DDS = 4; // the texture is preceded by 4 bytes
  const size = (SHEET_SIZE * SHEET_SIZE) / 2;
  if (!file || file.byteLength < DDS + 128 + size || file.getUint32(DDS) !== 0x44445320 || file.getUint32(DDS + 84) !== 0x44585431) return null;
  if (file.getUint32(DDS + 12, true) !== SHEET_SIZE || file.getUint32(DDS + 16, true) !== SHEET_SIZE) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET_SIZE;
  const pixels = decodeBc1(new DataView(file.buffer, file.byteOffset + DDS + 128, size), SHEET_SIZE, SHEET_SIZE);
  canvas.getContext('2d').putImageData(new ImageData(pixels, SHEET_SIZE, SHEET_SIZE), 0, 0);
  return new Promise((ok) => canvas.toBlob(ok, 'image/webp', 0.9));
}
