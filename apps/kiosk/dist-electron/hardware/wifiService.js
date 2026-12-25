"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWifiStatus = getWifiStatus;
exports.saveAutoConnectWifiProfile = saveAutoConnectWifiProfile;
exports.connectToWifi = connectToWifi;
const child_process_1 = require("child_process");
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
function escapeXml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}
function runNetsh(args) {
    return new Promise((resolve) => {
        if (process.platform !== "win32") {
            return resolve({ ok: false, stdout: "", stderr: "Wi-Fi management is Windows-only." });
        }
        (0, child_process_1.execFile)("netsh", args, { windowsHide: true, timeout: 10000 }, (err, stdout, stderr) => {
            resolve({
                ok: !err,
                stdout: String(stdout || ""),
                stderr: String(stderr || (err ? err.message : "")),
            });
        });
    });
}
async function getWifiStatus() {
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
        if (stateMatch)
            state = stateMatch[1].trim();
        const ssidMatch = line.match(/^SSID\s*:\s*(.+)$/i);
        if (ssidMatch && !line.toLowerCase().startsWith("bssid"))
            ssid = ssidMatch[1].trim();
        const signalMatch = line.match(/^Signal\s*:\s*(.+)$/i);
        if (signalMatch)
            signal = signalMatch[1].trim();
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
async function saveAutoConnectWifiProfile(ssid, password) {
    const cleanSsid = String(ssid || "").trim();
    if (!cleanSsid)
        return { success: false, error: "Wi-Fi SSID is required." };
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
    const tmpPath = path_1.default.join(os_1.default.tmpdir(), `pm-wifi-${Date.now()}.xml`);
    try {
        fs_1.default.writeFileSync(tmpPath, profileXml, "utf8");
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
    }
    finally {
        // Immediately remove temp XML containing keyMaterial
        try {
            if (fs_1.default.existsSync(tmpPath))
                fs_1.default.unlinkSync(tmpPath);
        }
        catch { }
    }
}
async function connectToWifi(ssid) {
    const cleanSsid = String(ssid || "").trim();
    if (!cleanSsid)
        return { success: false, error: "No Wi-Fi SSID configured." };
    if (process.platform !== "win32") {
        return { success: false, error: "Wi-Fi connect is Windows-only." };
    }
    const res = await runNetsh(["wlan", "connect", `name=${cleanSsid}`]);
    if (!res.ok) {
        return { success: false, error: (res.stdout || res.stderr || "Wi-Fi connect failed.").trim() };
    }
    return { success: true };
}
