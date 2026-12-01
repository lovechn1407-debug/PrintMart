"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PreloadAgent = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const electron_1 = require("electron");
class PreloadAgent {
    cacheDir;
    serverUrl;
    machineId;
    constructor(serverUrl, machineId) {
        this.serverUrl = serverUrl.replace(/\/$/, "");
        this.machineId = machineId;
        const userDataPath = electron_1.app ? electron_1.app.getPath("userData") : path_1.default.join(process.cwd(), ".cache");
        this.cacheDir = path_1.default.join(userDataPath, "spool_cache");
        if (!fs_1.default.existsSync(this.cacheDir)) {
            fs_1.default.mkdirSync(this.cacheDir, { recursive: true });
        }
    }
    setServerUrl(url) {
        this.serverUrl = url.replace(/\/$/, "");
    }
    setMachineId(id) {
        this.machineId = id;
    }
    getExtFromContentType(contentType, filename) {
        const fn = (filename || "").toLowerCase();
        const ct = (contentType || "").toLowerCase();
        if (ct.includes("pdf") || fn.endsWith(".pdf"))
            return ".pdf";
        if (ct.includes("png") || fn.endsWith(".png"))
            return ".png";
        if (ct.includes("jpeg") || ct.includes("jpg") || fn.endsWith(".jpg") || fn.endsWith(".jpeg"))
            return ".jpg";
        if (ct.includes("bmp") || fn.endsWith(".bmp"))
            return ".bmp";
        return ".pdf";
    }
    getCacheFileKey(jobId, documentId) {
        return documentId ? `${jobId}__${documentId}` : jobId;
    }
    /**
     * Preloads document from server into secure local spool cache
     */
    async preloadJobDocument(jobId, documentId) {
        const existing = this.getCachedFilePath(jobId, documentId);
        if (existing) {
            return { jobId, documentId, cachedFilePath: existing, success: true };
        }
        const key = this.getCacheFileKey(jobId, documentId);
        try {
            let streamUrl = `${this.serverUrl}/api/machine/stream-doc?jobId=${encodeURIComponent(jobId)}&machineId=${encodeURIComponent(this.machineId)}`;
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
            const targetPath = path_1.default.join(this.cacheDir, `${key}${ext}`);
            const arrayBuffer = await res.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            if (buffer.length === 0) {
                throw new Error("Downloaded document buffer is empty");
            }
            if (expectedSha256 && expectedSha256.trim().length > 0) {
                const computedHash = crypto_1.default.createHash("sha256").update(buffer).digest("hex");
                if (computedHash.toLowerCase() !== expectedSha256.trim().toLowerCase()) {
                    throw new Error("Checksum mismatch on preloaded document");
                }
            }
            fs_1.default.writeFileSync(targetPath, buffer);
            return {
                jobId,
                documentId,
                cachedFilePath: targetPath,
                mimeType: contentType || "application/pdf",
                success: true,
            };
        }
        catch (err) {
            console.error(`Preload failed for job ${jobId} (${documentId || "primary"}):`, err);
            return {
                jobId,
                documentId,
                cachedFilePath: path_1.default.join(this.cacheDir, `${key}.pdf`),
                success: false,
                error: err.message,
            };
        }
    }
    /**
     * Securely removes temporary cached files for a job after print completion
     */
    cleanupJobFile(jobId, documentId) {
        try {
            const prefix = documentId ? `${jobId}__${documentId}` : jobId;
            const files = fs_1.default.readdirSync(this.cacheDir);
            for (const f of files) {
                if (f.startsWith(prefix)) {
                    fs_1.default.unlinkSync(path_1.default.join(this.cacheDir, f));
                }
            }
        }
        catch (err) {
            console.warn("Cleanup file error:", err);
        }
    }
    getCachedFilePath(jobId, documentId) {
        const key = this.getCacheFileKey(jobId, documentId);
        for (const ext of [".pdf", ".png", ".jpg", ".bmp"]) {
            const candidate = path_1.default.join(this.cacheDir, `${key}${ext}`);
            if (fs_1.default.existsSync(candidate)) {
                const stat = fs_1.default.statSync(candidate);
                if (stat.size > 0)
                    return candidate;
            }
        }
        return null;
    }
}
exports.PreloadAgent = PreloadAgent;
