// Loads the world map artwork from the user's own UI.svo. Nothing of it is shipped with the tools.

// [name, texture, x, y, size, location ID that has to be discovered]; positions in 2048px map pixels.
// All textures are listed in docs/save-format.md.
export const LAYERS = [
  ['base', 0, 0, 0, 2048],
  ['ice', 8, 1536, 48, 512],
  ['mountains', 4, 240, 528, 256, 22],
  ['namcobanda', 16, 32, 48, 256, 9],
  ['crystals', 14, 1264, 0, 512, 26],
  ['zaude', 15, 896, 896, 256, 38],
];

// UI.svo is an FPS4 archive (big endian). Only the header, the file table and the wanted files are read.
export async function readArchive(file, wanted) {
  const read = async (offset, size) => new DataView(await file.slice(offset, offset + size).arrayBuffer());
  const header = await read(0, 0x1c);
  if (header.byteLength < 0x1c || header.getUint32(0) !== 0x46505334) throw Error('eSvo');
  const count = header.getUint32(4);
  const tableAt = header.getUint32(8);
  const firstFile = header.getUint32(12);
  const entrySize = header.getUint16(16);
  if (count > 20000 || entrySize < 44 || entrySize > 256) throw Error('eSvo');

  const table = await read(tableAt, count * entrySize);
  const unit = firstFile / table.getUint32(0); // file positions are stored in units, not bytes
  const found = {};
  for (let i = 0; i < count - 1; i++) {
    const entry = i * entrySize;
    let name = '';
    for (let k = 0; k < 32; k++) {
      const c = table.getUint8(entry + 12 + k);
      if (!c) break;
      name += String.fromCharCode(c);
    }
    if (wanted.includes(name)) found[name] = await read(table.getUint32(entry) * unit, table.getUint32(entry + 8));
  }
  return found;
}

export function readMapTextures(data) {
  if (!data) throw Error('eNoMap');

  // The file is a sequence of DDS textures in BC7 (DXGI format 98), each preceded by 4 bytes.
  const textures = [];
  for (let p = 4; p + 148 <= data.byteLength && data.getUint32(p) === 0x44445320; ) {
    const height = data.getUint32(p + 12, true);
    const width = data.getUint32(p + 16, true);
    const mips = Math.max(1, data.getUint32(p + 28, true));
    if (data.getUint32(p + 128, true) !== 98) throw Error('eTex');
    const blocks = (level) => Math.max(1, Math.ceil((width >> level) / 4)) * Math.max(1, Math.ceil((height >> level) / 4)) * 16;
    textures.push({ width, height, data: new Uint8Array(data.buffer, p + 148, blocks(0)) });
    let size = 0;
    for (let level = 0; level < mips; level++) size += blocks(level);
    p += 148 + size + 4;
  }
  if (textures.length < 17 || textures[0].width !== 2048) throw Error('eTex');
  return textures;
}

// Lets the graphics card decode BC7 and returns one WebP image per layer.
export async function decodeMapLayers(textures) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false });
  const bc7 = gl && gl.getExtension('EXT_texture_compression_bptc');
  if (!bc7) throw Error('eGL');

  const program = gl.createProgram();
  const shader = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  };
  shader(gl.VERTEX_SHADER, `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2 * 4 - 1, gl_VertexID / 2 * 4 - 1), 0, 1); }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform sampler2D image;
uniform float height;
out vec4 color;
void main() { color = texelFetch(image, ivec2(gl_FragCoord.x, height - gl_FragCoord.y), 0); }`);
  gl.linkProgram(program);
  gl.useProgram(program);

  const images = {};
  for (const [name, index] of LAYERS) {
    const { width, height, data } = textures[index];
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.compressedTexImage2D(gl.TEXTURE_2D, 0, bc7.COMPRESSED_RGBA_BPTC_UNORM_EXT, width, height, 0, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1f(gl.getUniformLocation(program, 'height'), height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.getError()) throw Error('eGL');
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    copy.getContext('2d').drawImage(canvas, 0, 0);
    gl.deleteTexture(texture);
    images[name] = await new Promise((ok, fail) => copy.toBlob((b) => (b ? ok(b) : fail(Error('eGL'))), 'image/webp', 0.88));
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return images;
}

// The decoded images are kept in IndexedDB, shared by all tools.
export const mapStore = (mode, action) => new Promise((ok, fail) => {
  const open = indexedDB.open('vesperia-map-tools', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const transaction = open.result.transaction('kv', mode);
    const request = action(transaction.objectStore('kv'));
    transaction.oncomplete = () => { open.result.close(); ok(request.result); };
    transaction.onerror = transaction.onabort = () => { open.result.close(); fail(transaction.error); };
  };
});
