import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export interface WifiStatus {
  supported: boolean;
  connected: boolean;
  ssid: string;
  signal: string;
  state: string;
  error?: string;
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function runNetsh(args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      return resolve({ ok: false, stdout: "", stderr: "Wi-Fi management is Windows-only." });
    }
    execFile("netsh", args, { windowsHide: true, timeout: 10000 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ""),
        stderr: String(stderr || (err ? err.message : "")),
      });
    });
  });
}

export async function getWifiStatus(): Promise<WifiStatus> {
  if (process.platform !== "win32") {
    return { supported: false, connected: false, ssid: "", signal: "", state: "unsupported" };
  }
  const res = await runNetsh(["wlan", "show", "interfaces"]);
  if (!res.ok) {
    return {
      supported: true,
      connected: false,
      ssid: "",
      signal: "",
      state: "error",
      error: res.stderr || "Could not read Wi-Fi interfaces",
    };
  }

  const lines = res.stdout.split(/\r?\n/);
  let state = "";
  let ssid = "";
  let signal = "";

  for (const raw of lines) {
    const line = raw.trim();
    const stateMatch = line.match(/^State\s*:\s*(.+)$/i);
    if (stateMatch) state = stateMatch[1].trim();
    const ssidMatch = line.match(/^SSID\s*:\s*(.+)$/i);
    if (ssidMatch && !line.toLowerCase().startsWith("bssid")) ssid = ssidMatch[1].trim();
    const signalMatch = line.match(/^Signal\s*:\s*(.+)$/i);
    if (signalMatch) signal = signalMatch[1].trim();
  }

  const connected = state.toLowerCase() === "connected";
  return {
    supported: true,
    connected,
    ssid: connected ? ssid : "",
    signal: connected ? signal : "",
    state: state || "disconnected",
  };
}

export async function saveAutoConnectWifiProfile(
  ssid: string,
  password?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanSsid = String(ssid || "").trim();
  if (!cleanSsid) return { success: false, error: "Wi-Fi SSID is required." };
  if (process.platform !== "win32") {
    return { success: false, error: "Wi-Fi profile setup is supported on Windows only." };
  }

  // If password omitted, only update existing profile to auto-connect
  if (!password) {
    const upd = await runNetsh([
      "wlan",
      "set",
      "profileparameter",
      `name=${cleanSsid}`,
      "connectionmode=auto",
    ]);
    if (!upd.ok) {
      return {
        success: false,
        error: upd.stdout || upd.stderr || "Profile not found. Enter Wi-Fi password to create it.",
      };
    }
    return { success: true };
  }

  const xmlSsid = escapeXml(cleanSsid);
  const xmlPass = escapeXml(password);
  const hexSsid = Buffer.from(cleanSsid, "utf8").toString("hex").toUpperCase();

  const profileXml = `<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
  <name>${xmlSsid}</name>
  <SSIDConfig>
    <SSID>
      <hex>${hexSsid}</hex>
      <name>${xmlSsid}</name>
    </SSID>
    <nonBroadcast>false</nonBroadcast>
  </SSIDConfig>
  <connectionType>ESS</connectionType>
  <connectionMode>auto</connectionMode>
  <autoSwitch>false</autoSwitch>
  <MSM>
    <security>
      <authEncryption>
        <authentication>WPA2PSK</authentication>
        <encryption>AES</encryption>
        <useOneX>false</useOneX>
      </authEncryption>
      <sharedKey>
        <keyType>passPhrase</keyType>
        <protected>false</protected>
        <keyMaterial>${xmlPass}</keyMaterial>
      </sharedKey>
    </security>
  </MSM>
</WLANProfile>`;

  const tmpPath = path.join(os.tmpdir(), `pm-wifi-${Date.now()}.xml`);
  try {
    fs.writeFileSync(tmpPath, profileXml, "utf8");
    const addRes = await runNetsh(["wlan", "add", "profile", `filename=${tmpPath}`, "user=all"]);
    if (!addRes.ok) {
      return {
        success: false,
        error: (addRes.stdout || addRes.stderr || "Failed to add Wi-Fi profile.").trim(),
      };
    }
    await runNetsh([
      "wlan",
      "set",
      "profileparameter",
      `name=${cleanSsid}`,
      "connectionmode=auto",
    ]);
    return { success: true };
  } finally {
    // Immediately remove temp XML containing keyMaterial
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

export async function connectToWifi(ssid: string): Promise<{ success: boolean; error?: string }> {
  const cleanSsid = String(ssid || "").trim();
  if (!cleanSsid) return { success: false, error: "No Wi-Fi SSID configured." };
  if (process.platform !== "win32") {
    return { success: false, error: "Wi-Fi connect is Windows-only." };
  }
  const res = await runNetsh(["wlan", "connect", `name=${cleanSsid}`]);
  if (!res.ok) {
    return { success: false, error: (res.stdout || res.stderr || "Wi-Fi connect failed.").trim() };
  }
  return { success: true };
}
