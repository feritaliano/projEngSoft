import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pipeline, Readable, Transform } from 'node:stream';
import { crc32, createInflateRaw } from 'node:zlib';
import { SourceFileError } from '../domain/instruments-file';

const EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_SIZE = 22;
const ZIP64_MARK = 0xffffffff;
const CENTRAL_SIZE = 46;
/** A directory of a few files takes some hundred bytes; a bigger one is not a source file. */
const MAX_DIRECTORY_BYTES = 1024 * 1024;

interface Entry {
  readonly dataStart: number;
  readonly compressedSize: number;
  readonly size: number;
  readonly crc: number;
  readonly deflated: boolean;
}

/**
 * Reads the central directory of a ZIP: where the data of one file is and how. Without a name, the ZIP must hold exactly
 * one file (the B3 COTAHIST); with a name, the file of that name (the CVM monthly report holds three).
 */
async function findEntry(path: string, name?: string): Promise<Entry> {
  const file = await open(path, 'r');
  try {
    const { size: fileSize } = await file.stat();
    const tailSize = Math.min(fileSize, EOCD_SIZE + 0xffff);
    const tail = Buffer.alloc(tailSize);
    await file.read(tail, 0, tailSize, fileSize - tailSize);
    const eocd = tail.lastIndexOf(EOCD);
    if (eocd < 0) throw new SourceFileError(`${path} is not a ZIP file`);
    if (eocd + EOCD_SIZE > tail.length) {
      throw new SourceFileError(`${path} has a broken ZIP end record`);
    }
    const entries = tail.readUInt16LE(eocd + 10);
    if (name === undefined && entries !== 1) {
      throw new SourceFileError(`${path} has ${entries} files; expected one`);
    }
    const directorySize = tail.readUInt32LE(eocd + 12);
    if (directorySize > MAX_DIRECTORY_BYTES) {
      throw new SourceFileError(`${path} has a broken ZIP directory`);
    }
    const directory = Buffer.alloc(directorySize);
    await file.read(directory, 0, directorySize, tail.readUInt32LE(eocd + 16));
    let central = 0;
    for (let i = 0; ; i++) {
      if (
        i >= entries ||
        central + CENTRAL_SIZE > directory.length ||
        directory.readUInt32LE(central) !== CENTRAL_SIGNATURE
      ) {
        throw new SourceFileError(
          i < entries
            ? `${path} has a broken ZIP directory`
            : `${path} has no file ${name}`,
        );
      }
      const nameLength = directory.readUInt16LE(central + 28);
      const entryName = directory.toString(
        'latin1',
        central + CENTRAL_SIZE,
        central + CENTRAL_SIZE + nameLength,
      );
      if (name === undefined || entryName === name) break;
      central +=
        CENTRAL_SIZE +
        nameLength +
        directory.readUInt16LE(central + 30) +
        directory.readUInt16LE(central + 32);
    }
    const flags = directory.readUInt16LE(central + 8);
    const method = directory.readUInt16LE(central + 10);
    const compressedSize = directory.readUInt32LE(central + 20);
    const size = directory.readUInt32LE(central + 24);
    const localOffset = directory.readUInt32LE(central + 42);
    if ((flags & 1) !== 0 || (method !== 0 && method !== 8)) {
      throw new SourceFileError(`${path} is encrypted or not deflated`);
    }
    if ([compressedSize, size, localOffset].includes(ZIP64_MARK)) {
      throw new SourceFileError(`${path} is a ZIP64 file, not supported`);
    }
    const local = Buffer.alloc(30);
    await file.read(local, 0, 30, localOffset);
    if (local.readUInt32LE(0) !== LOCAL_SIGNATURE) {
      throw new SourceFileError(`${path} has a broken ZIP entry`);
    }
    return {
      dataStart:
        localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28),
      compressedSize,
      size,
      crc: directory.readUInt32LE(central + 16),
      deflated: method === 8,
    };
  } finally {
    await file.close();
  }
}

/**
 * Streams the content of a ZIP with one file, or of the file `name` of a ZIP, without unpacking it to disk or memory
 * (the annual COTAHIST has about 1 GB). With `maxSize`, a file that the directory says is bigger is refused before
 * reading. The downloaded file is untrusted: size and CRC-32 are checked against the directory, so a corrupt or lying
 * archive fails. The CRC is known only at the end: a reader that writes as it goes (LoadQuotes) has written the earlier
 * batches by then; they are real quotes of the file, and loading it again after the fix is safe.
 */
export async function openZipEntry(
  path: string,
  name?: string,
  maxSize = Infinity,
): Promise<Readable> {
  const entry = await findEntry(path, name);
  if (entry.size > maxSize) {
    throw new SourceFileError(
      `${path}: ${name} is larger than ${maxSize} bytes`,
    );
  }
  let bytes = 0;
  let crc = 0;
  const check = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      crc = crc32(chunk, crc);
      done(
        bytes > entry.size
          ? new SourceFileError(
              `${path} has more data than its ZIP directory says`,
            )
          : null,
        chunk,
      );
    },
    flush(done) {
      done(
        bytes === entry.size && crc === entry.crc
          ? null
          : new SourceFileError(
              `${path} fails the ZIP size or CRC check: the file is corrupt`,
            ),
      );
    },
  });
  const data = createReadStream(path, {
    start: entry.dataStart,
    end: entry.dataStart + entry.compressedSize - 1,
  });
  const streams = entry.deflated
    ? [data, createInflateRaw(), check]
    : [data, check];
  // pipeline destroys `check` with the first error of any stream, so whoever reads it sees the error; the callback has
  // nothing left to do.
  pipeline(streams, () => undefined);
  return check;
}
