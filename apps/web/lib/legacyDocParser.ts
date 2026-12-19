export interface ParsedLegacyDoc {
  format: "legacy-doc" | "rtf" | "plain-text";
  totalPages: number;
  pages: string[][];
  fullText: string;
}

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;

function isOle2Buffer(buf: Buffer): boolean {
  if (buf.length < 512) return false;
  for (let i = 0; i < OLE2_MAGIC.length; i++) {
    if (buf[i] !== OLE2_MAGIC[i]) return false;
  }
  return true;
}

function readStreamFromOle2(buf: Buffer): Map<string, Buffer> {
  const streams = new Map<string, Buffer>();
  const sectorShift = buf.readUInt16LE(0x1e);
  const miniSectorShift = buf.readUInt16LE(0x20);
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  if (sectorSize < 512 || sectorSize > 8192) return streams;

  const firstDirSector = buf.readUInt32LE(0x30);
  const miniStreamCutoff = buf.readUInt32LE(0x38) || 4096;
  const firstMiniFatSector = buf.readUInt32LE(0x3c);
  const numDifatSectors = buf.readUInt32LE(0x48);
  const firstDifatSector = buf.readUInt32LE(0x44);

  const sectorOffset = (secId: number) => (secId + 1) * sectorSize;

  const readSectorSafe = (secId: number): Buffer | null => {
    const off = sectorOffset(secId);
    if (off < 0 || off + sectorSize > buf.length) return null;
    return buf.subarray(off, off + sectorSize);
  };

  // Build FAT sector table
  const fatSectorIds: number[] = [];
  for (let i = 0; i < 109; i++) {
    const id = buf.readUInt32LE(0x4c + i * 4);
    if (id !== FREESECT && id !== ENDOFCHAIN) {
      fatSectorIds.push(id);
    }
  }

  let curDifat = firstDifatSector;
  let difatGuard = 0;
  while (
    curDifat !== FREESECT &&
    curDifat !== ENDOFCHAIN &&
    difatGuard < numDifatSectors + 5
  ) {
    difatGuard++;
    const sec = readSectorSafe(curDifat);
    if (!sec) break;
    const entriesPerSec = sectorSize / 4 - 1;
    for (let i = 0; i < entriesPerSec; i++) {
      const id = sec.readUInt32LE(i * 4);
      if (id !== FREESECT && id !== ENDOFCHAIN) fatSectorIds.push(id);
    }
    curDifat = sec.readUInt32LE(sectorSize - 4);
  }

  const fat: number[] = [];
  for (const fatSecId of fatSectorIds) {
    const sec = readSectorSafe(fatSecId);
    if (!sec) continue;
    for (let off = 0; off < sectorSize; off += 4) {
      fat.push(sec.readUInt32LE(off));
    }
  }

  const readChain = (startSec: number, maxBytes?: number): Buffer => {
    if (startSec === FREESECT || startSec === ENDOFCHAIN) return Buffer.alloc(0);
    const chunks: Buffer[] = [];
    const visited = new Set<number>();
    let cur = startSec;
    let total = 0;
    while (cur !== FREESECT && cur !== ENDOFCHAIN && cur < fat.length && !visited.has(cur)) {
      visited.add(cur);
      const sec = readSectorSafe(cur);
      if (!sec) break;
      chunks.push(sec);
      total += sec.length;
      if (maxBytes && total >= maxBytes) break;
      cur = fat[cur];
    }
    const full = Buffer.concat(chunks);
    return maxBytes ? full.subarray(0, maxBytes) : full;
  };

  // Directory stream
  const dirBuf = readChain(firstDirSector);
  if (dirBuf.length < 128) return streams;

  interface DirEntry {
    name: string;
    objType: number;
    startSector: number;
    size: number;
  }

  const entries: DirEntry[] = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const nameLen = dirBuf.readUInt16LE(off + 64);
    const objType = dirBuf.readUInt8(off + 66);
    if (objType === 0 || nameLen < 2 || nameLen > 64) continue;
    const name = dirBuf
      .subarray(off, off + nameLen - 2)
      .toString("utf16le")
      .replace(/\0/g, "");
    const startSector = dirBuf.readUInt32LE(off + 116);
    const size = dirBuf.readUInt32LE(off + 120);
    entries.push({ name, objType, startSector, size });
  }

  // Root entry holds the mini-stream container
  const rootEntry = entries.find((e) => e.objType === 5);
  const miniStreamContainer = rootEntry
    ? readChain(rootEntry.startSector, rootEntry.size)
    : Buffer.alloc(0);

  const miniFatBuf = readChain(firstMiniFatSector);
  const miniFat: number[] = [];
  for (let off = 0; off + 4 <= miniFatBuf.length; off += 4) {
    miniFat.push(miniFatBuf.readUInt32LE(off));
  }

  const readMiniChain = (startSec: number, size: number): Buffer => {
    if (!miniStreamContainer.length || startSec === FREESECT || startSec === ENDOFCHAIN) {
      return Buffer.alloc(0);
    }
    const chunks: Buffer[] = [];
    const visited = new Set<number>();
    let cur = startSec;
    let total = 0;
    while (cur !== FREESECT && cur !== ENDOFCHAIN && cur < miniFat.length && !visited.has(cur)) {
      visited.add(cur);
      const off = cur * miniSectorSize;
      if (off + miniSectorSize > miniStreamContainer.length) break;
      chunks.push(miniStreamContainer.subarray(off, off + miniSectorSize));
      total += miniSectorSize;
      if (total >= size) break;
      cur = miniFat[cur];
    }
    return Buffer.concat(chunks).subarray(0, size);
  };

  for (const e of entries) {
    if (e.objType !== 2 || e.size <= 0) continue;
    const data =
      e.size < miniStreamCutoff
        ? readMiniChain(e.startSector, e.size)
        : readChain(e.startSector, e.size);
    if (data.length > 0) {
      streams.set(e.name, data);
    }
  }

  return streams;
}

function extractTextFromWordStreams(streams: Map<string, Buffer>): string {
  const wordDoc = streams.get("WordDocument");
  if (!wordDoc || wordDoc.length < 0x200) return "";

  const flags = wordDoc.readUInt16LE(0x000a);
  const whichTable = (flags & 0x0200) !== 0 ? "1Table" : "0Table";
  const tableStream = streams.get(whichTable) || streams.get("1Table") || streams.get("0Table");

  // Try structured Word Binary Piece Table (Pcdt inside Clx)
  if (tableStream && wordDoc.length >= 0x01aa) {
    const fcClx = wordDoc.readUInt32LE(0x01a2);
    const lcbClx = wordDoc.readUInt32LE(0x01a6);
    if (lcbClx > 4 && fcClx + lcbClx <= tableStream.length) {
      let pos = fcClx;
      const clxEnd = fcClx + lcbClx;
      while (pos < clxEnd) {
        const clxt = tableStream.readUInt8(pos);
        pos += 1;
        if (clxt === 0x01) {
          if (pos + 2 > clxEnd) break;
          const cbGrpprl = tableStream.readUInt16LE(pos);
          pos += 2 + cbGrpprl;
        } else if (clxt === 0x02) {
          if (pos + 4 > clxEnd) break;
          const lcb = tableStream.readUInt32LE(pos);
          pos += 4;
          const pieceCount = Math.floor((lcb - 4) / 12);
          if (pieceCount > 0 && pos + (pieceCount + 1) * 4 + pieceCount * 8 <= clxEnd) {
            const cps: number[] = [];
            for (let i = 0; i <= pieceCount; i++) {
              cps.push(tableStream.readUInt32LE(pos + i * 4));
            }
            const pcdStart = pos + (pieceCount + 1) * 4;
            const outParts: string[] = [];
            for (let i = 0; i < pieceCount; i++) {
              const charLen = cps[i + 1] - cps[i];
              if (charLen <= 0 || charLen > 500000) continue;
              const pcdOff = pcdStart + i * 8;
              const fcRaw = tableStream.readUInt32LE(pcdOff + 2);
              const isCompressed = (fcRaw & 0x40000000) !== 0;
              if (isCompressed) {
                const byteOff = (fcRaw & 0x3fffffff) >> 1;
                if (byteOff < wordDoc.length) {
                  const slice = wordDoc.subarray(byteOff, Math.min(wordDoc.length, byteOff + charLen));
                  outParts.push(slice.toString("latin1"));
                }
              } else {
                const byteOff = fcRaw & 0x3fffffff;
                if (byteOff < wordDoc.length) {
                  const slice = wordDoc.subarray(
                    byteOff,
                    Math.min(wordDoc.length, byteOff + charLen * 2)
                  );
                  outParts.push(slice.toString("utf16le"));
                }
              }
            }
            const combined = outParts.join("");
            if (combined.trim().length > 0) {
              return cleanWordControlChars(combined);
            }
          }
          break;
        } else {
          break;
        }
      }
    }
  }

  // Fallback: extract longest readable blocks directly from WordDocument body
  const utf16Text = wordDoc
    .subarray(0x800)
    .toString("latin1")
    .replace(/[^\x09\x0a\x0c\x0d\x20-\x7e]+/g, "\n");
  return cleanWordControlChars(utf16Text);
}

function cleanWordControlChars(raw: string): string {
  // Strip Word field codes like HYPERLINK / PAGEREF instructions while keeping visible text
  let text = raw
    .replace(/\x13[^\x14\x15]*\x14([^\x15]*)\x15/g, "$1")
    .replace(/[\x13\x14\x15\x01\x02\x03\x04\x05\x08]/g, "");

  // Normalize Word line/table/page breaks
  text = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\x0b/g, "\n")
    .replace(/\x07\x07/g, "\n")
    .replace(/\x07/g, "  |  ")
    .replace(/\x0c/g, "\n<<<PAGE_BREAK>>>\n");

  // Trim excessive blank lines while preserving intentional paragraph spacing
  return text
    .split("\n")
    .map((line) => line.replace(/[\x00-\x08\x0e-\x1f]/g, "").trimEnd())
    .join("\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function extractTextFromRtf(raw: string): string {
  let out = raw
    .replace(/\\par[d]?/g, "\n")
    .replace(/\\page/g, "\n<<<PAGE_BREAK>>>\n")
    .replace(/\\tab/g, "    ")
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\\*[^}]*\}/g, "")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "");

  return cleanWordControlChars(out);
}

function paginateText(fullText: string): string[][] {
  if (!fullText.trim()) {
    return [["(This document has no extractable text content or contains only embedded images.)"]];
  }

  const rawSections = fullText.split("<<<PAGE_BREAK>>>");
  const pages: string[][] = [];
  const MAX_LINES_PER_PAGE = 40;
  const APPROX_CHARS_PER_LINE = 78;

  for (const sec of rawSections) {
    const paragraphs = sec.split("\n");
    let currentPage: string[] = [];
    let visualLineCount = 0;

    for (const p of paragraphs) {
      const cleanLine = p.trimRight();
      const wrappedRows = Math.max(1, Math.ceil(Math.max(1, cleanLine.length) / APPROX_CHARS_PER_LINE));

      if (visualLineCount + wrappedRows > MAX_LINES_PER_PAGE && currentPage.length > 0) {
        pages.push(currentPage);
        currentPage = [];
        visualLineCount = 0;
      }

      currentPage.push(cleanLine);
      visualLineCount += wrappedRows;
    }

    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
  }

  return pages.length > 0 ? pages : [["(Empty document)"]];
}

export function parseLegacyDocBuffer(buffer: Buffer): ParsedLegacyDoc {
  // Check RTF saved with .doc extension
  const head = buffer.subarray(0, 16).toString("latin1");
  if (head.startsWith("{\\rtf")) {
    const text = extractTextFromRtf(buffer.toString("latin1"));
    const pages = paginateText(text);
    return { format: "rtf", totalPages: pages.length, pages, fullText: text };
  }

  // Standard OLE2 .doc
  if (isOle2Buffer(buffer)) {
    const streams = readStreamFromOle2(buffer);
    const text = extractTextFromWordStreams(streams);
    const pages = paginateText(text);
    return { format: "legacy-doc", totalPages: pages.length, pages, fullText: text };
  }

  // Fallback plain-text / XML saved as .doc
  const plain = cleanWordControlChars(buffer.toString("utf8"));
  const pages = paginateText(plain);
  return { format: "plain-text", totalPages: pages.length, pages, fullText: plain };
}
