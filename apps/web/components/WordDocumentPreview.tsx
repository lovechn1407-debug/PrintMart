"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCw, FileText } from "lucide-react";

interface WordDocumentPreviewProps {
  sourceUrl?: string;
  permanentApiUrl?: string;
  documentId?: string;
  filename?: string;
  pageIndex: number;
  orientation: "portrait" | "landscape";
  onTotalPagesDetected?: (pages: number) => void;
  onDetectedAsPdf?: () => void;
  children?: React.ReactNode;
}

interface DocxPageSlice {
  sectionIndex: number;
  offsetY: number;
  pageWidth: number;
  pageHeight: number;
}

function loadScriptSequential(id: string, urls: string[], checkLoaded: () => boolean): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (checkLoaded()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id);
    if (existing) {
      if (checkLoaded()) return resolve();
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error(`Failed to load ${id}`)));
      return;
    }

    const tryUrl = (idx: number) => {
      if (idx >= urls.length) {
        reject(new Error(`All CDN URLs failed for ${id}`));
        return;
      }
      const script = document.createElement("script");
      script.id = idx === 0 ? id : `${id}-fb-${idx}`;
      script.src = urls[idx];
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        tryUrl(idx + 1);
      };
      document.head.appendChild(script);
    };

    tryUrl(0);
  });
}

async function ensureDocxPreviewLibs(): Promise<any> {
  await loadScriptSequential(
    "jszip-cdn-script",
    [
      "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
      "https://unpkg.com/jszip@3.10.1/dist/jszip.min.js",
    ],
    () => Boolean((window as any).JSZip)
  );

  await loadScriptSequential(
    "docx-preview-cdn-script",
    [
      "https://cdn.jsdelivr.net/npm/docx-preview@0.3.3/dist/docx-preview.min.js",
      "https://unpkg.com/docx-preview@0.3.3/dist/docx-preview.min.js",
    ],
    () => Boolean((window as any).docx?.renderAsync)
  );

  return (window as any).docx;
}

export function WordDocumentPreview({
  sourceUrl,
  permanentApiUrl,
  documentId,
  filename,
  pageIndex,
  orientation,
  onTotalPagesDetected,
  onDetectedAsPdf,
  children,
}: WordDocumentPreviewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const displayHostRef = useRef<HTMLDivElement>(null);

  // Offscreen rendered DOM cache for the active .docx
  const docxStylesHtmlRef = useRef<string>("");
  const docxSectionHtmlRef = useRef<string[]>([]);

  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 320,
    height: 452,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<"docx" | "legacy-doc" | null>(null);
  const [docxSlices, setDocxSlices] = useState<DocxPageSlice[]>([]);
  const [legacyPages, setLegacyPages] = useState<string[][]>([]);

  // Measure outer box size for crisp page scaling
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const updateSize = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setContainerSize({ width: el.clientWidth, height: el.clientHeight });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  // Load & parse DOC / DOCX bytes
  useEffect(() => {
    const primaryUrl = sourceUrl || permanentApiUrl || "";
    if (!primaryUrl) {
      setLoading(false);
      setErrorMsg("Preview source unavailable");
      return;
    }

    let cancelled = false;
    let stagingEl: HTMLDivElement | null = null;

    const fetchBytes = async (): Promise<ArrayBuffer> => {
      try {
        const res = await fetch(primaryUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.arrayBuffer();
      } catch (err) {
        if (permanentApiUrl && primaryUrl !== permanentApiUrl) {
          const fallbackRes = await fetch(permanentApiUrl);
          if (!fallbackRes.ok) throw new Error(`HTTP ${fallbackRes.status}`);
          return await fallbackRes.arrayBuffer();
        }
        throw err;
      }
    };

    const loadWordDoc = async () => {
      setLoading(true);
      setErrorMsg(null);
      docxStylesHtmlRef.current = "";
      docxSectionHtmlRef.current = [];
      setDocxSlices([]);
      setLegacyPages([]);

      try {
        const buf = await fetchBytes();
        if (cancelled) return;

        const bytes = new Uint8Array(buf);
        // Check %PDF magic bytes (in case a PDF was uploaded with .doc extension)
        if (
          bytes.length >= 4 &&
          bytes[0] === 0x25 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x44 &&
          bytes[3] === 0x46
        ) {
          onDetectedAsPdf?.();
          return;
        }

        const isZipDocx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

        if (isZipDocx) {
          const docxLib = await ensureDocxPreviewLibs();
          if (cancelled) return;

          stagingEl = document.createElement("div");
          stagingEl.style.position = "fixed";
          stagingEl.style.left = "-99999px";
          stagingEl.style.top = "0";
          stagingEl.style.width = "1200px";
          stagingEl.style.visibility = "hidden";
          stagingEl.style.pointerEvents = "none";
          document.body.appendChild(stagingEl);

          await docxLib.renderAsync(buf, stagingEl, null, {
            className: "pm-docx",
            inWrapper: true,
            breakPages: true,
            ignoreWidth: false,
            ignoreHeight: false,
            ignoreLastRenderedPageBreak: false,
            useBase64URL: true,
            experimental: false,
          });

          // Allow layout & images one animation frame to settle measurements
          await new Promise((r) => requestAnimationFrame(r));
          if (cancelled) return;

          const styles = Array.from(stagingEl.querySelectorAll("style"))
            .map((s) => s.outerHTML)
            .join("\n");

          const sections = Array.from(stagingEl.querySelectorAll("section"));
          const slices: DocxPageSlice[] = [];
          const sectionHtmls: string[] = [];

          if (sections.length === 0) {
            // Fallback single block
            sectionHtmls.push(stagingEl.innerHTML);
            slices.push({
              sectionIndex: 0,
              offsetY: 0,
              pageWidth: 794,
              pageHeight: 1123,
            });
          } else {
            sections.forEach((sec, secIdx) => {
              // Normalize section styles so it fits inside clean borderless page wrapper
              sec.style.margin = "0";
              sec.style.boxShadow = "none";
              const w = Math.max(400, sec.offsetWidth || 794);
              const contentH = Math.max(sec.scrollHeight || 0, sec.offsetHeight || 0);
              const defaultPageH = Math.round(w * (297 / 210));
              const pageH = sec.offsetHeight > 200 ? sec.offsetHeight : defaultPageH;

              sectionHtmls.push(sec.outerHTML);

              // If docx lacked explicit page breaks and overflows a single page, slice vertically
              if (sections.length === 1 && contentH > defaultPageH * 1.15) {
                const count = Math.ceil(contentH / defaultPageH);
                for (let k = 0; k < count; k++) {
                  slices.push({
                    sectionIndex: secIdx,
                    offsetY: k * defaultPageH,
                    pageWidth: w,
                    pageHeight: defaultPageH,
                  });
                }
              } else {
                slices.push({
                  sectionIndex: secIdx,
                  offsetY: 0,
                  pageWidth: w,
                  pageHeight: Math.max(pageH, Math.round(w * 1.1)),
                });
              }
            });
          }

          docxStylesHtmlRef.current = styles;
          docxSectionHtmlRef.current = sectionHtmls;
          setDocxSlices(slices);
          setMode("docx");
          setLoading(false);
          onTotalPagesDetected?.(Math.max(1, slices.length));
        } else {
          // Legacy Word (.doc) or RTF via backend pure-JS extractor
          let parsedData: any = null;
          const postRes = await fetch("/api/document/doc-preview", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: buf,
          });
          if (postRes.ok) {
            parsedData = await postRes.json();
          } else if (documentId) {
            const getRes = await fetch(
              `/api/document/doc-preview?documentId=${encodeURIComponent(documentId)}`
            );
            if (getRes.ok) parsedData = await getRes.json();
          }

          if (cancelled) return;
          if (!parsedData?.success || !Array.isArray(parsedData.pages)) {
            throw new Error(parsedData?.error || "Could not decode legacy .doc file");
          }

          setLegacyPages(parsedData.pages);
          setMode("legacy-doc");
          setLoading(false);
          onTotalPagesDetected?.(Math.max(1, parsedData.pages.length));
        }
      } catch (err: any) {
        console.warn("Word document preview failed:", err);
        if (!cancelled) {
          setErrorMsg(err?.message || "Failed to render Word document preview");
          setLoading(false);
        }
      } finally {
        if (stagingEl && stagingEl.parentNode) {
          stagingEl.parentNode.removeChild(stagingEl);
        }
      }
    };

    loadWordDoc();

    return () => {
      cancelled = true;
      if (stagingEl && stagingEl.parentNode) {
        stagingEl.parentNode.removeChild(stagingEl);
      }
    };
  }, [sourceUrl, permanentApiUrl, documentId, filename]);

  // Mount & scale the active DOCX page section cleanly inside visible host
  useEffect(() => {
    if (mode !== "docx" || docxSlices.length === 0 || !displayHostRef.current) return;

    const host = displayHostRef.current;
    const safeIdx = Math.min(Math.max(0, pageIndex - 1), docxSlices.length - 1);
    const slice = docxSlices[safeIdx];
    const sectionHtml = docxSectionHtmlRef.current[slice.sectionIndex] || "";

    const scale = Math.min(
      containerSize.width / Math.max(1, slice.pageWidth),
      containerSize.height / Math.max(1, slice.pageHeight)
    );
    const scaledW = Math.max(1, Math.floor(slice.pageWidth * scale));
    const scaledH = Math.max(1, Math.floor(slice.pageHeight * scale));

    host.innerHTML = `
      ${docxStylesHtmlRef.current}
      <style>
        .pm-docx-page-viewport {
          width: ${scaledW}px;
          height: ${scaledH}px;
          overflow: hidden;
          position: relative;
          background: #ffffff;
        }
        .pm-docx-page-scaler {
          width: ${slice.pageWidth}px;
          transform: scale(${scale});
          transform-origin: top left;
          background: #ffffff;
        }
        .pm-docx-page-scaler .pm-docx-wrapper {
          background: #ffffff !important;
          padding: 0 !important;
          margin: 0 !important;
          display: block !important;
          align-items: initial !important;
        }
        .pm-docx-page-scaler section,
        .pm-docx-page-scaler .pm-docx-wrapper > section {
          margin: 0 !important;
          box-shadow: none !important;
        }
      </style>
      <div class="pm-docx-page-viewport">
        <div class="pm-docx-page-scaler">
          <div class="pm-docx-wrapper" style="margin-top: -${slice.offsetY}px !important;">
            ${sectionHtml}
          </div>
        </div>
      </div>
    `;
  }, [mode, docxSlices, pageIndex, containerSize, orientation]);

  // Legacy .doc proportional scale (A4 base 794 x 1123)
  const legacyPageW = orientation === "portrait" ? 794 : 1123;
  const legacyPageH = orientation === "portrait" ? 1123 : 794;
  const legacyScale = Math.min(
    containerSize.width / legacyPageW,
    containerSize.height / legacyPageH
  );
  const safeLegacyIdx = Math.min(Math.max(0, pageIndex - 1), Math.max(0, legacyPages.length - 1));
  const currentLegacyLines = legacyPages[safeLegacyIdx] || [];

  return (
    <div
      ref={outerRef}
      className="w-full h-full relative flex items-center justify-center bg-white overflow-hidden"
    >
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/90 pointer-events-none">
          <RotateCw className="w-5 h-5 animate-spin text-[#0c831f] mb-2" />
          <span className="text-xs font-medium text-neutral-600">
            Rendering Word Page {pageIndex}...
          </span>
        </div>
      )}

      {!loading && errorMsg && (
        <div className="flex flex-col items-center justify-center p-5 text-center gap-2 text-neutral-500">
          <FileText className="w-8 h-8 text-neutral-400" />
          <span className="text-xs font-semibold text-neutral-700">
            {filename || "Word Document"}
          </span>
          <span className="text-[11px] text-neutral-400 max-w-[220px]">
            {errorMsg}
          </span>
        </div>
      )}

      {!loading && !errorMsg && mode === "docx" && (
        <div className="relative inline-flex items-center justify-center max-w-full max-h-full">
          <div ref={displayHostRef} className="inline-block" />
          {children}
        </div>
      )}

      {!loading && !errorMsg && mode === "legacy-doc" && (
        <div className="relative inline-flex items-center justify-center max-w-full max-h-full">
          <div
            style={{
              width: Math.max(1, Math.floor(legacyPageW * legacyScale)),
              height: Math.max(1, Math.floor(legacyPageH * legacyScale)),
              overflow: "hidden",
              position: "relative",
              background: "#ffffff",
            }}
          >
            <div
              style={{
                width: legacyPageW,
                height: legacyPageH,
                transform: `scale(${legacyScale})`,
                transformOrigin: "top left",
                padding: "72px 68px",
                boxSizing: "border-box",
                fontFamily: "'Calibri', 'Segoe UI', Arial, sans-serif",
                color: "#111827",
                backgroundColor: "#ffffff",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ overflow: "hidden", flex: 1 }}>
                {currentLegacyLines.map((line, i) => {
                  if (!line.trim()) {
                    return <div key={i} style={{ height: 10 }} />;
                  }
                  const isHeading =
                    i === 0 ||
                    (line.length < 55 &&
                      !/[.,;:]$/.test(line) &&
                      /^[A-Z0-9]/.test(line) &&
                      line === line.toUpperCase());
                  return (
                    <p
                      key={i}
                      style={{
                        margin: "0 0 7px 0",
                        fontSize: isHeading ? 18 : 14,
                        fontWeight: isHeading ? 700 : 400,
                        lineHeight: 1.5,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                      }}
                    >
                      {line}
                    </p>
                  );
                })}
              </div>

              <div
                style={{
                  borderTop: "1px solid #e5e7eb",
                  paddingTop: 8,
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 11,
                  color: "#6b7280",
                }}
              >
                <span>{filename || "Document.doc"}</span>
                <span>
                  Page {safeLegacyIdx + 1} of {Math.max(1, legacyPages.length)}
                </span>
              </div>
            </div>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
