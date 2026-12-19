import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { adminDb } from "@/lib/firebaseAdmin";
import { downloadTelegramDocument } from "@/lib/telegram";
import { parseLegacyDocBuffer } from "@/lib/legacyDocParser";

const TMP_CACHE_DIR = path.join(os.tmpdir(), "printmart_cache");

function inspectMagic(buffer: Buffer): "pdf" | "docx" | "legacy" {
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString("latin1") === "%PDF") {
    return "pdf";
  }
  if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    return "docx";
  }
  return "legacy";
}

export async function POST(req: NextRequest) {
  try {
    const ab = await req.arrayBuffer();
    const buffer = Buffer.from(ab);
    if (buffer.length === 0) {
      return NextResponse.json({ error: "Empty file buffer" }, { status: 400 });
    }

    const kind = inspectMagic(buffer);
    if (kind === "pdf" || kind === "docx") {
      return NextResponse.json({ success: true, format: kind, totalPages: 1, pages: [] });
    }

    const parsed = parseLegacyDocBuffer(buffer);
    return NextResponse.json({
      success: true,
      format: parsed.format,
      totalPages: parsed.totalPages,
      pages: parsed.pages,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to parse legacy document" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const documentId = (searchParams.get("documentId") || "").trim();
    const fileId = (searchParams.get("fileId") || "").trim();
    const filename = (searchParams.get("filename") || "").trim();
    const queryKey = documentId || fileId;

    let buffer: Buffer | null = null;

    if (queryKey) {
      try {
        const cachedPath = path.join(TMP_CACHE_DIR, path.basename(queryKey));
        if (fs.existsSync(cachedPath)) {
          buffer = fs.readFileSync(cachedPath);
        }
      } catch {}
    }

    if (!buffer) {
      let targetDoc: any = null;
      if (queryKey && !queryKey.startsWith("BQAC")) {
        const snap = await adminDb.ref(`documents/${queryKey}`).get();
        if (snap.exists()) targetDoc = snap.val();
      }
      if (!targetDoc) {
        const allSnap = await adminDb.ref("documents").get();
        const all = allSnap.val() || {};
        for (const [key, item] of Object.entries<any>(all)) {
          if (
            queryKey &&
            (key === queryKey || item.documentId === queryKey || item.telegramFileId === queryKey)
          ) {
            targetDoc = item;
            break;
          }
          if (
            filename &&
            item.originalFilename &&
            item.originalFilename.toLowerCase() === filename.toLowerCase()
          ) {
            targetDoc = item;
          }
        }
      }

      const tgId =
        targetDoc?.telegramFileId || (queryKey.startsWith("BQAC") ? queryKey : null);
      if (!tgId) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
      }

      buffer = await downloadTelegramDocument({
        telegramFileId: tgId,
        chunks: targetDoc?.chunks,
      });

      if (queryKey && buffer) {
        try {
          if (!fs.existsSync(TMP_CACHE_DIR)) fs.mkdirSync(TMP_CACHE_DIR, { recursive: true });
          fs.writeFileSync(path.join(TMP_CACHE_DIR, path.basename(queryKey)), buffer);
        } catch {}
      }
    }

    const kind = inspectMagic(buffer);
    if (kind === "pdf" || kind === "docx") {
      return NextResponse.json({ success: true, format: kind, totalPages: 1, pages: [] });
    }

    const parsed = parseLegacyDocBuffer(buffer);
    return NextResponse.json({
      success: true,
      format: parsed.format,
      totalPages: parsed.totalPages,
      pages: parsed.pages,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to generate document preview" },
      { status: 500 }
    );
  }
}
