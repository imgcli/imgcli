export interface IcoEntryInput {
  size: number;
  png: Buffer;
}

/**
 * Packs PNG buffers (Vista+ PNG-in-ICO format) into a valid multi-resolution .ico binary.
 */
export function packPngsToIco(entries: IcoEntryInput[]): Buffer {
  if (entries.length === 0) {
    throw new Error("ICO requires at least one PNG entry.");
  }

  const headerSize = 6;
  const dirEntrySize = 16;
  const dirTotalSize = headerSize + dirEntrySize * entries.length;
  const totalBytes = dirTotalSize + entries.reduce((sum, entry) => sum + entry.png.byteLength, 0);

  const output = Buffer.alloc(totalBytes);
  output.writeUInt16LE(0, 0);
  output.writeUInt16LE(1, 2);
  output.writeUInt16LE(entries.length, 4);

  let dataOffset = dirTotalSize;
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry) continue;
    const dirPos = headerSize + i * dirEntrySize;
    const dimByte = entry.size >= 256 ? 0 : entry.size;

    output.writeUInt8(dimByte, dirPos);
    output.writeUInt8(dimByte, dirPos + 1);
    output.writeUInt8(0, dirPos + 2);
    output.writeUInt8(0, dirPos + 3);
    output.writeUInt16LE(1, dirPos + 4);
    output.writeUInt16LE(32, dirPos + 6);
    output.writeUInt32LE(entry.png.byteLength, dirPos + 8);
    output.writeUInt32LE(dataOffset, dirPos + 12);

    entry.png.copy(output, dataOffset);
    dataOffset += entry.png.byteLength;
  }

  return output;
}
