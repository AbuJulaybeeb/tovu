import path from 'node:path';
import zlib from 'node:zlib';

/** One package to place in the bundle, and where: '' for the root, else 'node_modules/<name>/...'. */
export interface BundlePart {
  dir: string;
  /** An npm tarball, or its files when they are already unpacked. */
  content: Buffer | TarFile[];
}

export interface TarFile {
  name: string;
  data: Buffer;
}

const field = (block: Buffer, start: number, end: number) => block.subarray(start, end).toString('utf8').replace(/\0.*$/s, '');

/** Regular files of an npm tarball, without the top folder (usually `package/`, but not always). */
export function readNpmTarball(tarball: Buffer): TarFile[] {
  const tar = zlib.gunzipSync(tarball, { maxOutputLength: MAX_UNPACKED_BYTES });
  const files: TarFile[] = [];
  let longName: string | null = null;

  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const size = Number.parseInt(field(header, 124, 136).trim() || '0', 8);
    const data = tar.subarray(offset + 512, offset + 512 + size);
    const type = String.fromCharCode(header[156] || 48);
    offset += 512 + Math.ceil(size / 512) * 512;

    if (type === 'x') longName = data.toString('utf8').match(/(?:^|\n)\d+ path=([^\n]+)/)?.[1] ?? longName;
    else if (type === 'L') longName = data.toString('utf8').replace(/\0.*$/s, '');
    else if (type !== 'g') {
      const prefix = field(header, 345, 500);
      const full = longName ?? (prefix ? `${prefix}/${field(header, 0, 100)}` : field(header, 0, 100));
      longName = null;
      const name = path.posix.normalize(full.replace(/^\.?\//, '').replace(/^[^/]+\//, ''));
      if (type === '0' && name !== '.' && !name.startsWith('..') && !path.posix.isAbsolute(name)) files.push({ name, data });
    }
  }
  return files;
}

function tarEntry(name: string, data: Buffer, type: '0' | 'x'): Buffer[] {
  const header = Buffer.alloc(512);
  header.write(name.slice(0, 100), 0, 'utf8');
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write(type, 156);
  header.write('ustar\x0000', 257);
  header.write(`${header.reduce((sum, b) => sum + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return [header, data, Buffer.alloc((512 - (data.length % 512)) % 512)];
}

/** PAX records carry their own length, which includes the digits of that length. */
function paxPath(name: string): Buffer {
  const body = ` path=${name}\n`;
  let length = Buffer.byteLength(body);
  while (String(length).length + Buffer.byteLength(body) !== length) length = String(length).length + Buffer.byteLength(body);
  return Buffer.from(`${length}${body}`);
}

export const MAX_UNPACKED_BYTES = 80 * 1024 * 1024;

/**
 * Packs a package and its dependencies into one npm-style tarball, with the dependencies in the
 * package's own `node_modules`. The Runner unpacks it like any other package and stays offline.
 */
export function bundleNpmTarballs(parts: BundlePart[]): Buffer {
  const blocks: Buffer[] = [];
  let total = 0;
  for (const part of parts) {
    for (const file of (Buffer.isBuffer(part.content) ? readNpmTarball(part.content) : part.content)) {
      // Never run, and often the largest files in a package.
      if (/\.(?:map|md|d\.[cm]?ts)$/i.test(file.name)) continue;
      total += file.data.length;
      if (total > MAX_UNPACKED_BYTES) throw new Error('This package and its dependencies are too large for the sandbox.');
      const name = path.posix.join('package', part.dir, file.name);
      if (Buffer.byteLength(name) > 100) blocks.push(...tarEntry('PaxHeader', paxPath(name), 'x'));
      blocks.push(...tarEntry(name, file.data, '0'));
    }
  }
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
