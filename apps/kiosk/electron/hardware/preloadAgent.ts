import fs from "fs";
import path from "path";
import crypto from "crypto";
import { app } from "electron";

export interface PreloadResult {
  jobId: string;
  documentId?: string;
  cachedFilePath: string;
  mimeType?: string;
  success: boolean;
  error?: string;
}

export class PreloadAgent {
  private cacheDir: string;
  private serverUrl: string;
  private machineId: string;

  constructor(serverUrl: string, machineId: string) {
    this.serverUrl = serverUrl.replace(/\/$/, "");
    this.machineId = machineId;

    const userDataPath = app ? app.getPath("userData") : path.join(process.cwd(), ".cache");
    this.cacheDir = path.join(userDataPath, "spool_cache");
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  setServerUrl(url: string) {
    this.serverUrl = url.replace(/\/$/, "");
  }

  setMachineId(id: string) {
    this.machineId = id;
  }

  private getExtFromContentType(contentType: string | null, filename: string | null): string {
    const fn = (filename || "").toLowerCase();
    const ct = (contentType || "").toLowerCase();
    if (ct.includes("pdf") || fn.endsWith(".pdf")) return ".pdf";
    if (ct.includes("png") || fn.endsWith(".png")) return ".png";
    if (ct.includes("jpeg") || ct.includes("jpg") || fn.endsWith(".jpg") || fn.endsWith(".jpeg")) return ".jpg";
    if (ct.includes("bmp") || fn.endsWith(".bmp")) return ".bmp";
    return ".pdf";
  }

  private getCacheFileKey(jobId: string, documentId?: string): string {
    return documentId ? `${jobId}__${documentId}` : jobId;
  }

  /**
   * Preloads document from server into secure local spool cache
   */
  async preloadJobDocument(jobId: string, documentId?: string): Promise<PreloadResult> {
    const existing = this.getCachedFilePath(jobId, documentId);
    if (existing) {
      return { jobId, documentId, cachedFilePath: existing, success: true };
    }

    const key = this.getCacheFileKey(jobId, documentId);

    try {
      let streamUrl = `${this.serverUrl}/api/machine/stream-doc?jobId=${encodeURIComponent(
        jobId
      )}&machineId=${encodeURIComponent(this.machineId)}`;
      if (documentId) {
        streamUrl += `&documentId=${encodeURIComponent(documentId)}`;
      }

      let res = await fetch(streamUrl);
      if (!res.ok && documentId) {
        const fallbackUrl = `${this.serverUrl}/api/document/preview?documentId=${encodeURIComponent(documentId)}`;
        res = await fetch(fallbackUrl);
      }

      if (!res.ok) {
        throw new Error(`Server rejected document stream (${res.status}): ${res.statusText}`);
      }

      const expectedSha256 = res.headers.get("x-document-sha256");
      const contentType = res.headers.get("content-type");
      const origName = res.headers.get("x-original-filename");
      const ext = this.getExtFromContentType(contentType, origName);
      const targetPath = path.join(this.cacheDir, `${key}${ext}`);

      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (buffer.length === 0) {
        throw new Error("Downloaded document buffer is empty");
      }

      if (expectedSha256 && expectedSha256.trim().length > 0) {
        const computedHash = crypto.createHash("sha256").update(buffer).digest("hex");
        if (computedHash.toLowerCase() !== expectedSha256.trim().toLowerCase()) {
          throw new Error("Checksum mismatch on preloaded document");
        }
      }

      fs.writeFileSync(targetPath, buffer);

      return {
        jobId,
        documentId,
        cachedFilePath: targetPath,
        mimeType: contentType || "application/pdf",
        success: true,
      };
    } catch (err: any) {
      console.error(`Preload failed for job ${jobId} (${documentId || "primary"}):`, err);
      return {
        jobId,
        documentId,
        cachedFilePath: path.join(this.cacheDir, `${key}.pdf`),
        success: false,
        error: err.message,
      };
    }
  }

  /**
   * Securely removes temporary cached files for a job after print completion
   */
  cleanupJobFile(jobId: string, documentId?: string): void {
    try {
      const prefix = documentId ? `${jobId}__${documentId}` : jobId;
      const files = fs.readdirSync(this.cacheDir);
      for (const f of files) {
        if (f.startsWith(prefix)) {
          fs.unlinkSync(path.join(this.cacheDir, f));
        }
      }
    } catch (err) {
      console.warn("Cleanup file error:", err);
    }
  }

  getCachedFilePath(jobId: string, documentId?: string): string | null {
    const key = this.getCacheFileKey(jobId, documentId);
    for (const ext of [".pdf", ".png", ".jpg", ".bmp"]) {
      const candidate = path.join(this.cacheDir, `${key}${ext}`);
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.size > 0) return candidate;
      }
    }
    return null;
  }
}
