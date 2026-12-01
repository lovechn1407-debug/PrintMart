import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { processHardwareFaultIncident } from "@/lib/incidentService";
import { HardwareFaultType } from "@printmart/shared";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...corsHeaders,
      "Access-Control-Max-Age": "86400",
    },
  });
}

function jsonResponse(data: any, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: corsHeaders,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      jobId,
      machineId,
      preparationStatus,
      preparationError,
      printingStatus,
      printedPages,
      spoolerJobId,
      failureReason,
      printerName,
      completedAt,
    } = body as {
      jobId: string;
      machineId?: string;
      preparationStatus?: string;
      preparationError?: string | null;
      printingStatus?: string;
      printedPages?: number;
      spoolerJobId?: number | null;
      failureReason?: string | null;
      printerName?: string;
      completedAt?: number | null;
    };

    if (!jobId) {
      return jsonResponse({ error: "Missing jobId" }, 400);
    }

    const jobSnap = await adminDb.ref(`printJobs/${jobId}`).get();
    if (!jobSnap.exists()) {
      return jsonResponse({ error: "Job not found" }, 404);
    }

    const job = jobSnap.val();
    const now = Date.now();
    const updates: Record<string, any> = {
      [`printJobs/${jobId}/updatedAt`]: now,
    };

    if (machineId) {
      updates[`printJobs/${jobId}/machineId`] = machineId;
    }

    if (preparationStatus) {
      updates[`printJobs/${jobId}/preparation/status`] = preparationStatus;
      if (preparationStatus === "READY") {
        updates[`printJobs/${jobId}/preparation/preloadCompletedAt`] = now;
        updates[`printJobs/${jobId}/preparation/errorMessage`] = null;
      } else if (preparationError !== undefined) {
        updates[`printJobs/${jobId}/preparation/errorMessage`] = preparationError;
      }
    }

    if (printingStatus) {
      updates[`printJobs/${jobId}/printing/status`] = printingStatus;
      if (printingStatus === "SPOOLING" || printingStatus === "PRINTING") {
        if (!job.printing?.startedAt) {
          updates[`printJobs/${jobId}/printing/startedAt`] = now;
        }
      }
      if (printingStatus === "COMPLETED") {
        updates[`printJobs/${jobId}/printing/completedAt`] = completedAt || now;
        updates[`printJobs/${jobId}/printing/failureReason`] = null;
      }
      if (printingStatus === "FAILED") {
        updates[`printJobs/${jobId}/printing/failureReason`] =
          failureReason || "Windows Print Spooler error";
      }
    }

    if (typeof printedPages === "number") {
      updates[`printJobs/${jobId}/printing/printedPages`] = printedPages;
    }

    if (spoolerJobId !== undefined) {
      updates[`printJobs/${jobId}/printing/spoolerJobId`] = spoolerJobId;
    }

    if (printerName) {
      updates[`printJobs/${jobId}/printing/printerName`] = printerName;
    }

    if (failureReason !== undefined && !printingStatus) {
      updates[`printJobs/${jobId}/printing/failureReason`] = failureReason;
    }

    await adminDb.ref().update(updates);

    // If kiosk reported FAILED mid-job, automatically log & notify Admin + Customer
    if (printingStatus === "FAILED") {
      const reason = String(failureReason || "Printer hardware failure during printing");
      let faultType: HardwareFaultType = "PRINTER_ERROR";
      let faultTitle = "Print Job Failed";
      if (/jam/i.test(reason)) {
        faultType = "PAPER_JAM";
        faultTitle = "Paper Jam Detected";
      } else if (/no paper|out of paper|empty/i.test(reason)) {
        faultType = "OUT_OF_PAPER";
        faultTitle = "Paper Tray Empty";
      } else if (/toner|ink/i.test(reason)) {
        faultType = "NO_INK";
        faultTitle = "No Ink / Toner Empty";
      }
      await processHardwareFaultIncident({
        machineId: machineId || job.machineId || "UNKNOWN",
        fault: {
          faultType,
          faultTitle,
          faultDescription: reason,
          severity: "CRITICAL",
          errorCode: `JOB_FAIL_${faultType}`,
          checkAffectedUsers: true,
        },
        forcedJobId: jobId,
        createErrorLog: true,
        now,
      }).catch((e) => console.warn("Failed-job incident notification warning:", e));
    }

    return jsonResponse({
      success: true,
      jobId,
      updatedAt: now,
    });
  } catch (error: any) {
    console.error("Update job status error:", error);
    return jsonResponse(
      { error: error.message || "Failed to update print job status" },
      500
    );
  }
}
