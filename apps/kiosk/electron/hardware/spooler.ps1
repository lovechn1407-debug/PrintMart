
param(
  [Parameter(Mandatory=$true)]
  [ValidateSet("list-printers", "telemetry", "get-queue", "cancel-job", "reset-spooler", "test-print-bw", "print-file")]
  [string]$Mode,
  [string]$PrinterName = "",
  [string]$FilePath = "",
  [string]$JobId = "",
  [int]$Copies = 1,
  [string]$Color = "false",
  [string]$Duplex = "false",
  [string]$PageRange = "",
  [string]$PaperSize = "A4",
  [string]$MachineId = "",
  [string]$MachineName = "PrintMart Kiosk",
  [int]$SpoolerJobId = 0,
  [string]$OutputDir = "$env:TEMP\printmart_spool_out"
)

$ErrorActionPreference = "Stop"

function Test-IsVirtualPrinter {
  param($Printer)
  if (-not $Printer) { return $false }
  $port = [string]$Printer.PortName
  $driver = [string]$Printer.DriverName
  $name = [string]$Printer.Name
  if ($port -match "^(PORTPROMPT|SHRFAX|NUL|FILE):") { return $true }
  if ($driver -match "OneNote|XPS|Print To PDF|Fax|Send To OneNote") { return $true }
  if ($name -match "OneNote|XPS|Print to PDF|Fax") { return $true }
  return $false
}

function Resolve-PrinterState {
  param($Printer, $SpoolerRunning)
  if (-not $SpoolerRunning) {
    return @{
      connection = "DISCONNECTED"
      printerState = "ERROR"
      paperStatus = "NOT_SUPPORTED"
    }
  }
  if (-not $Printer) {
    return @{
      connection = "DISCONNECTED"
      printerState = "ERROR"
      paperStatus = "NOT_SUPPORTED"
    }
  }

  $workOffline = [bool]$Printer.WorkOffline
  $pStatus = [int]$Printer.PrinterStatus
  $errState = [int]$Printer.DetectedErrorState
  $pState = [int]$Printer.PrinterState

  $connection = "ONLINE"
  $state = "READY"
  $paper = "OK"

  # Win32_Printer PrinterState bitmask checks
  if ($workOffline -or (($pState -band 0x80) -ne 0) -or (($pState -band 0x400000) -ne 0)) {
    $connection = "OFFLINE"
    $state = "ERROR"
  }

  if ($errState -eq 4 -or (($pState -band 0x10) -ne 0)) {
    $paper = "EMPTY"
    $state = "OUT_OF_PAPER"
  } elseif ($errState -eq 5 -or (($pState -band 0x08) -ne 0)) {
    $paper = "EMPTY"
    $state = "PAPER_JAM"
  } elseif ($errState -in @(6, 7) -or (($pState -band 0x20000) -ne 0)) {
    $state = "TONER_LOW"
  } elseif ($errState -eq 8 -or (($pState -band 0x40000) -ne 0)) {
    $state = "ERROR"
  } elseif ($pStatus -eq 4 -or $pStatus -eq 5 -or (($pState -band 0x400) -ne 0)) {
    $state = "PRINTING"
  } elseif ($pStatus -eq 1 -or $pStatus -eq 2 -or $pStatus -eq 7 -or $errState -in @(3, 9, 10, 11)) {
    $state = "ERROR"
  } elseif ($pStatus -eq 3 -and $connection -eq "ONLINE") {
    $state = "READY"
  }

  return @{
    connection = $connection
    printerState = $state
    paperStatus = $paper
  }
}

function Get-SafeSpoolerJobs {
  param([string]$TargetPrinterName)
  $jobs = @()
  try {
    $rawJobs = if ($TargetPrinterName) {
      Get-PrintJob -PrinterName $TargetPrinterName -ErrorAction SilentlyContinue
    } else {
      $allPrinters = Get-Printer -ErrorAction SilentlyContinue
      $list = @()
      foreach ($pr in $allPrinters) {
        $pj = Get-PrintJob -PrinterName $pr.Name -ErrorAction SilentlyContinue
        if ($pj) { $list += $pj }
      }
      $list
    }
    foreach ($j in $rawJobs) {
      if ($null -eq $j) { continue }
      $jobs += [ordered]@{
        id = [int]$j.Id
        printerName = [string]$j.PrinterName
        documentName = [string]$j.DocumentName
        jobStatus = [string]$j.JobStatus
        pagesPrinted = [int]$j.PagesPrinted
        totalPages = [int]$j.TotalPages
        sizeBytes = [long]$j.Size
        userName = [string]$j.UserName
        submittedTime = if ($j.SubmittedTime) { $j.SubmittedTime.ToString("o") } else { "" }
      }
    }
  } catch {}
  return $jobs
}

function Get-PrinterCaps {
  param([string]$TargetPrinterName)
  $supportsColor = $true
  $supportsDuplex = $false
  try {
    $cfg = Get-PrintConfiguration -PrinterName $TargetPrinterName -ErrorAction SilentlyContinue
    if ($cfg) {
      $supportsColor = [bool]$cfg.Color
    }
    Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
    $ps = New-Object System.Drawing.Printing.PrinterSettings
    $ps.PrinterName = $TargetPrinterName
    $supportsColor = [bool]$ps.SupportsColor
    $supportsDuplex = [bool]$ps.CanDuplex
  } catch {}
  return @{
    supportsColor = $supportsColor
    supportsDuplex = $supportsDuplex
  }
}

function Get-TargetPrinter {
  param([string]$RequestedName)
  $all = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  if ($all.Count -eq 0) { return $null }

  if ($RequestedName) {
    $exact = $all | Where-Object { $_.Name -eq $RequestedName } | Select-Object -First 1
    if ($exact) { return $exact }
    $like = $all | Where-Object { $_.Name -like "*$RequestedName*" } | Select-Object -First 1
    if ($like) { return $like }
    return $null
  }

  # Prefer default physical printer, then any physical printer, then Windows default
  $defaultPrinter = $all | Where-Object { $_.Default -eq $true } | Select-Object -First 1
  if ($defaultPrinter -and -not (Test-IsVirtualPrinter $defaultPrinter)) {
    return $defaultPrinter
  }
  $physical = $all | Where-Object { -not (Test-IsVirtualPrinter $_) } | Select-Object -First 1
  if ($physical) { return $physical }
  if ($defaultPrinter) { return $defaultPrinter }
  return $all | Select-Object -First 1
}

$spoolerService = Get-Service -Name Spooler -ErrorAction SilentlyContinue
$spoolerRunning = ($spoolerService -and $spoolerService.Status -eq "Running")

$usbProbeCs = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public class PrintMartUsbHardwareProbe {
    static readonly Guid GUID_DEVINTERFACE_USBPRINT = new Guid("28d78fad-5a12-11d1-ae5b-0000f803a8c2");
    const uint IOCTL_USBPRINT_GET_LPT_STATUS = 0x00220030;
    const uint IOCTL_USBPRINT_GET_1284_ID = 0x00220034;

    [StructLayout(LayoutKind.Sequential)]
    struct SP_DEVICE_INTERFACE_DATA {
        public int cbSize;
        public Guid InterfaceClassGuid;
        public int Flags;
        public IntPtr Reserved;
    }

    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr SetupDiGetClassDevs(ref Guid ClassGuid, IntPtr Enumerator, IntPtr hwndParent, uint Flags);
    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInterfaces(IntPtr DeviceInfoSet, IntPtr DeviceInfoData, ref Guid InterfaceClassGuid, uint MemberIndex, ref SP_DEVICE_INTERFACE_DATA DeviceInterfaceData);
    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr DeviceInfoSet, ref SP_DEVICE_INTERFACE_DATA DeviceInterfaceData, IntPtr DeviceInterfaceDetailData, uint DeviceInterfaceDetailDataSize, out uint RequiredSize, IntPtr DeviceInfoData);
    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiDestroyDeviceInfoList(IntPtr DeviceInfoSet);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFile(string lpFileName, uint dwDesiredAccess, uint dwShareMode, IntPtr lpSecurityAttributes, uint dwCreationDisposition, uint dwFlagsAndAttributes, IntPtr hTemplateFile);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(IntPtr hDevice, uint dwIoControlCode, IntPtr lpInBuffer, uint nInBufferSize, byte[] lpOutBuffer, uint nOutBufferSize, out uint lpBytesReturned, IntPtr lpOverlapped);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool WriteFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToWrite, out uint lpNumberOfBytesWritten, IntPtr lpOverlapped);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool ReadFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr hObject);

    public class UsbProbeResult {
        public string DevicePath = "";
        public bool HandleOpened = false;
        public int LptStatusRaw = -1;
        public bool PaperEmpty = false;
        public bool Selected = false;
        public bool NoError = true;
        public string DeviceId1284 = "";
        public string Manufacturer1284 = "";
        public string Model1284 = "";
        public string PjlId = "";
        public int PjlCode = -1;
        public string PjlDisplay = "";
        public string PjlOnline = "";
        public long LifetimePageCount = -1;
        public string TrayPaperSize = "";
    }

    static string ExtractTag(string id1284, string key) {
        if (string.IsNullOrEmpty(id1284)) return "";
        var m = Regex.Match(id1284, @"(?:^|;)\s*" + key + @"\s*:\s*([^;]+)", RegexOptions.IgnoreCase);
        return m.Success ? m.Groups[1].Value.Trim() : "";
    }

    static void ParsePjlResponse(string raw, UsbProbeResult item) {
        if (string.IsNullOrEmpty(raw)) return;
        string cleaned = raw.Replace("\x0c", "\n").Replace("\r\n", "\n").Replace("\r", "\n");
        string[] lines = cleaned.Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
        string section = "";
        foreach (string rawLine in lines) {
            string line = rawLine.Trim();
            if (line.Length == 0) continue;
            if (line.StartsWith("@PJL ", StringComparison.OrdinalIgnoreCase)) {
                string upper = line.ToUpperInvariant();
                if (upper.Contains("INFO ID")) section = "ID";
                else if (upper.Contains("INFO STATUS")) section = "STATUS";
                else if (upper.Contains("INFO PAGECOUNT")) section = "PAGECOUNT";
                else if (upper.Contains("INTRAY2SIZE")) section = "TRAYSIZE";
                else section = "OTHER";
                continue;
            }
            if (line == "?" || line == "\"?\"") continue;

            if (section == "ID" && string.IsNullOrEmpty(item.PjlId)) {
                item.PjlId = line.Trim('"').Trim();
            } else if (section == "STATUS") {
                var mc = Regex.Match(line, @"^CODE\s*=\s*(\d+)", RegexOptions.IgnoreCase);
                if (mc.Success) {
                    int codeVal;
                    if (int.TryParse(mc.Groups[1].Value, out codeVal)) item.PjlCode = codeVal;
                }
                var md = Regex.Match(line, "^DISPLAY\\s*=\\s*\"?(.*?)\"?$", RegexOptions.IgnoreCase);
                if (md.Success) {
                    item.PjlDisplay = md.Groups[1].Value.Trim().Trim('"');
                }
                var mo = Regex.Match(line, @"^ONLINE\s*=\s*(TRUE|FALSE)", RegexOptions.IgnoreCase);
                if (mo.Success) {
                    item.PjlOnline = mo.Groups[1].Value.ToUpperInvariant();
                }
            } else if (section == "PAGECOUNT" && item.LifetimePageCount < 0) {
                var mp = Regex.Match(line, @"^(?:PAGECOUNT\s*=\s*)?(\d+)$", RegexOptions.IgnoreCase);
                if (mp.Success) {
                    long cnt;
                    if (long.TryParse(mp.Groups[1].Value, out cnt)) item.LifetimePageCount = cnt;
                }
            } else if (section == "TRAYSIZE" && string.IsNullOrEmpty(item.TrayPaperSize)) {
                item.TrayPaperSize = line.Trim('"').Trim();
            }
        }
    }

    public static UsbProbeResult[] QueryAll(bool queryPjl) {
        var results = new List<UsbProbeResult>();
        Guid guid = GUID_DEVINTERFACE_USBPRINT;
        IntPtr hInfo = SetupDiGetClassDevs(ref guid, IntPtr.Zero, IntPtr.Zero, 0x12);
        if (hInfo == new IntPtr(-1)) return results.ToArray();

        try {
            uint idx = 0;
            while (true) {
                SP_DEVICE_INTERFACE_DATA did = new SP_DEVICE_INTERFACE_DATA();
                did.cbSize = Marshal.SizeOf(did);
                if (!SetupDiEnumDeviceInterfaces(hInfo, IntPtr.Zero, ref guid, idx, ref did)) break;

                uint reqSize = 0;
                SetupDiGetDeviceInterfaceDetail(hInfo, ref did, IntPtr.Zero, 0, out reqSize, IntPtr.Zero);
                if (reqSize > 0) {
                    IntPtr detailBuf = Marshal.AllocHGlobal((int)reqSize);
                    try {
                        Marshal.WriteInt32(detailBuf, IntPtr.Size == 8 ? 8 : 6);
                        if (SetupDiGetDeviceInterfaceDetail(hInfo, ref did, detailBuf, reqSize, out reqSize, IntPtr.Zero)) {
                            string devPath = Marshal.PtrToStringUni(IntPtr.Add(detailBuf, 4)) ?? "";
                            var item = new UsbProbeResult { DevicePath = devPath };

                            bool rwOpened = true;
                            IntPtr hDev = CreateFile(devPath, 0x80000000 | 0x40000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
                            if (hDev == new IntPtr(-1)) {
                                rwOpened = false;
                                hDev = CreateFile(devPath, 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
                            }

                            if (hDev != new IntPtr(-1)) {
                                item.HandleOpened = true;
                                try {
                                    byte[] statusBuf = new byte[4];
                                    uint ret = 0;
                                    if (DeviceIoControl(hDev, IOCTL_USBPRINT_GET_LPT_STATUS, IntPtr.Zero, 0, statusBuf, (uint)statusBuf.Length, out ret, IntPtr.Zero)) {
                                        byte s = statusBuf[0];
                                        item.LptStatusRaw = s;
                                        item.PaperEmpty = (s & 0x20) != 0;
                                        item.Selected = (s & 0x10) != 0;
                                        item.NoError = (s & 0x08) != 0;
                                    }

                                    byte[] idBuf = new byte[1024];
                                    if (DeviceIoControl(hDev, IOCTL_USBPRINT_GET_1284_ID, IntPtr.Zero, 0, idBuf, (uint)idBuf.Length, out ret, IntPtr.Zero) && ret > 0) {
                                        int start = (ret >= 2 && idBuf[0] == 0) ? 2 : 0;
                                        string id1284 = Encoding.ASCII.GetString(idBuf, start, Math.Max(0, (int)ret - start)).TrimEnd('\0').Trim();
                                        item.DeviceId1284 = id1284;
                                        item.Manufacturer1284 = ExtractTag(id1284, "MFG");
                                        item.Model1284 = ExtractTag(id1284, "MDL");
                                    }

                                    if (queryPjl && rwOpened) {
                                        string uel = "\x1b%-12345X";
                                        string cmd = uel +
                                            "@PJL\r\n" +
                                            "@PJL INFO ID\r\n" +
                                            "@PJL INFO STATUS\r\n" +
                                            "@PJL INFO PAGECOUNT\r\n" +
                                            "@PJL DINQUIRE INTRAY2SIZE\r\n" +
                                            uel;
                                        byte[] outBytes = Encoding.ASCII.GetBytes(cmd);
                                        uint written = 0;
                                        if (WriteFile(hDev, outBytes, (uint)outBytes.Length, out written, IntPtr.Zero)) {
                                            var sb = new StringBuilder();
                                            object sync = new object();
                                            long lastDataTicks = 0;
                                            bool done = false;
                                            var readerThread = new Thread(() => {
                                                byte[] buf = new byte[4096];
                                                while (!done) {
                                                    uint read = 0;
                                                    bool ok = ReadFile(hDev, buf, (uint)buf.Length, out read, IntPtr.Zero);
                                                    if (ok && read > 0) {
                                                        string chunk = Encoding.ASCII.GetString(buf, 0, (int)read);
                                                        lock (sync) {
                                                            sb.Append(chunk);
                                                            lastDataTicks = DateTime.UtcNow.Ticks;
                                                        }
                                                    } else {
                                                        Thread.Sleep(25);
                                                    }
                                                }
                                            });
                                            readerThread.IsBackground = true;
                                            readerThread.Start();

                                            long startTicks = DateTime.UtcNow.Ticks;
                                            while (true) {
                                                Thread.Sleep(35);
                                                double elapsedMs = (DateTime.UtcNow.Ticks - startTicks) / 10000.0;
                                                string cur;
                                                long lastTicksCopy;
                                                lock (sync) {
                                                    cur = sb.ToString();
                                                    lastTicksCopy = lastDataTicks;
                                                }
                                                if (cur.IndexOf("INTRAY2SIZE", StringComparison.OrdinalIgnoreCase) >= 0 && cur.EndsWith("\x0c")) {
                                                    break;
                                                }
                                                if (lastTicksCopy > 0 && ((DateTime.UtcNow.Ticks - lastTicksCopy) / 10000.0) > 220) {
                                                    break;
                                                }
                                                if (elapsedMs > 1100) {
                                                    break;
                                                }
                                            }
                                            done = true;
                                            string finalRaw;
                                            lock (sync) { finalRaw = sb.ToString(); }
                                            ParsePjlResponse(finalRaw, item);
                                        }
                                    }
                                } finally {
                                    CloseHandle(hDev);
                                }
                            }
                            results.Add(item);
                        }
                    } finally {
                        Marshal.FreeHGlobal(detailBuf);
                    }
                }
                idx++;
            }
        } finally {
            SetupDiDestroyDeviceInfoList(hInfo);
        }
        return results.ToArray();
    }
}
"@

if (-not ("PrintMartUsbHardwareProbe" -as [type])) {
  Add-Type -TypeDefinition $usbProbeCs -ErrorAction SilentlyContinue | Out-Null
}

function Get-UsbProbesSafe {
  param([bool]$QueryPjl = $false)
  try {
    return @([PrintMartUsbHardwareProbe]::QueryAll($QueryPjl))
  } catch {
    return @()
  }
}

function Find-MatchingUsbProbe {
  param($Printer, [array]$UsbProbes, [int]$TotalUsbQueues = 1)
  if (-not $UsbProbes -or $UsbProbes.Count -eq 0) { return $null }
  $drv = [string]$Printer.DriverName
  $pname = [string]$Printer.Name
  $port = [string]$Printer.PortName

  foreach ($u in $UsbProbes) {
    $mdl = [string]$u.Model1284
    if (-not [string]::IsNullOrWhiteSpace($mdl)) {
      $mdlShort = ($mdl -replace '\s+series$', '').Trim()
      if (($drv -like "*$mdlShort*") -or ($pname -like "*$mdlShort*")) {
        return $u
      }
    }
  }

  if (($port -match '^USB\d+') -and $UsbProbes.Count -eq 1 -and $TotalUsbQueues -le 1) {
    return $UsbProbes[0]
  }
  return $null
}

function Merge-HardwareTelemetry {
  param($Printer, $Resolved, $UsbProbe, [int]$JobCount = 0)
  $port = [string]$Printer.PortName
  $isUsbPort = $port -match '^USB\d+'
  $isVirtual = Test-IsVirtualPrinter $Printer

  if ($null -eq $UsbProbe) {
    if ($isUsbPort -and -not $isVirtual) {
      return [ordered]@{
        connection = "DISCONNECTED"
        printerState = "UNKNOWN"
        paperStatus = "NOT_SUPPORTED"
        paperEmpty = $null
        tonerStatus = "UNKNOWN"
        hardwareDisplay = "Printer Disconnected"
        hardwareCode = $null
        lifetimePageCount = $null
        modelFirmware = $null
        trayPaperSize = $null
        usbConnected = $false
      }
    }
    return [ordered]@{
      connection = $Resolved.connection
      printerState = $Resolved.printerState
      paperStatus = $Resolved.paperStatus
      paperEmpty = $null
      tonerStatus = "UNKNOWN"
      hardwareDisplay = $null
      hardwareCode = $null
      lifetimePageCount = $null
      modelFirmware = $null
      trayPaperSize = $null
      usbConnected = $null
    }
  }

  $disp = if ([string]::IsNullOrWhiteSpace($UsbProbe.PjlDisplay)) { $null } else { [string]$UsbProbe.PjlDisplay }
  $code = if ($UsbProbe.PjlCode -ge 0) { [int]$UsbProbe.PjlCode } else { $null }
  $paperEmpty = [bool]$UsbProbe.PaperEmpty
  if ($disp -and ($disp -match '(?i)(no paper|out of paper|load paper|paper empty)')) {
    $paperEmpty = $true
  }
  if ($code -in @(41200, 41201, 41202, 41203)) {
    $paperEmpty = $true
  }

  $tonerStatus = "UNKNOWN"
  if ($disp) {
    if ($disp -match '(?i)(replace toner|toner empty|toner ended|no toner)') {
      $tonerStatus = "EMPTY"
    } elseif ($disp -match '(?i)(toner low|low toner)') {
      $tonerStatus = "LOW"
    } else {
      $tonerStatus = "OK"
    }
  }

  $paperStatus = if ($paperEmpty) { "EMPTY" } else { "OK" }
  $printerState = $Resolved.printerState
  if (($disp -and ($disp -match '(?i)(jam|paper jam)')) -or ($Resolved.printerState -eq "PAPER_JAM")) {
    $printerState = "PAPER_JAM"
  } elseif ($paperEmpty) {
    $printerState = "OUT_OF_PAPER"
  } elseif ($disp -and ($disp -match '(?i)(cover open|fuser|service|drum error|replace toner|toner empty|error)')) {
    $printerState = "ERROR"
  } elseif ($UsbProbe.HandleOpened -and -not $UsbProbe.NoError) {
    $printerState = "ERROR"
  } elseif ($JobCount -gt 0 -and $Resolved.printerState -eq "PRINTING") {
    $printerState = "PRINTING"
  } elseif ($tonerStatus -eq "LOW") {
    $printerState = "TONER_LOW"
  } else {
    $printerState = "READY"
  }

  $hwDisplayOut = $disp
  if (-not $hwDisplayOut) {
    if ($JobCount -gt 0) { $hwDisplayOut = "Printing" }
    elseif ($paperEmpty) { $hwDisplayOut = "No Paper" }
    elseif ($UsbProbe.HandleOpened -and $UsbProbe.NoError) { $hwDisplayOut = "Ready (USB)" }
  }

  $fw = if (-not [string]::IsNullOrWhiteSpace($UsbProbe.PjlId)) { [string]$UsbProbe.PjlId } elseif (-not [string]::IsNullOrWhiteSpace($UsbProbe.Model1284)) { [string]$UsbProbe.Model1284 } else { $null }
  $tray = if ([string]::IsNullOrWhiteSpace($UsbProbe.TrayPaperSize)) { $null } else { [string]$UsbProbe.TrayPaperSize }
  $pages = if ($UsbProbe.LifetimePageCount -ge 0) { [int64]$UsbProbe.LifetimePageCount } else { $null }

  return [ordered]@{
    connection = "ONLINE"
    printerState = $printerState
    paperStatus = $paperStatus
    paperEmpty = $paperEmpty
    tonerStatus = $tonerStatus
    hardwareDisplay = $hwDisplayOut
    hardwareCode = $code
    lifetimePageCount = $pages
    modelFirmware = $fw
    trayPaperSize = $tray
    usbConnected = $true
  }
}

if ($Mode -eq "list-printers") {
  $all = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  $usbProbes = @(Get-UsbProbesSafe -QueryPjl $false)
  $usbQueueCount = @($all | Where-Object { ([string]$_.PortName -match '^USB\d+') -and -not (Test-IsVirtualPrinter $_) }).Count
  $result = @()
  foreach ($p in $all) {
    $resolved = Resolve-PrinterState -Printer $p -SpoolerRunning $spoolerRunning
    $isVirtual = Test-IsVirtualPrinter $p
    $jobs = @(Get-SafeSpoolerJobs -TargetPrinterName $p.Name)
    $caps = Get-PrinterCaps -TargetPrinterName $p.Name
    $matchedUsb = if (-not $isVirtual) { Find-MatchingUsbProbe -Printer $p -UsbProbes $usbProbes -TotalUsbQueues $usbQueueCount } else { $null }
    $hw = Merge-HardwareTelemetry -Printer $p -Resolved $resolved -UsbProbe $matchedUsb -JobCount $jobs.Count
    $result += [ordered]@{
      name = [string]$p.Name
      driverName = [string]$p.DriverName
      portName = [string]$p.PortName
      isDefault = [bool]$p.Default
      isVirtual = $isVirtual
      connection = $hw.connection
      printerState = $hw.printerState
      paperStatus = $hw.paperStatus
      paperEmpty = $hw.paperEmpty
      tonerStatus = $hw.tonerStatus
      hardwareDisplay = $hw.hardwareDisplay
      usbConnected = $hw.usbConnected
      workOffline = [bool]$p.WorkOffline
      supportsColor = $caps.supportsColor
      supportsDuplex = $caps.supportsDuplex
      spoolerJobCount = $jobs.Count
    }
  }
  ConvertTo-Json -InputObject @($result) -Depth 5 -Compress
  exit 0
}

if ($Mode -eq "telemetry") {
  $target = Get-TargetPrinter -RequestedName $PrinterName
  if (-not $target) {
    $payload = [ordered]@{
      printerName = if ($PrinterName) { $PrinterName } else { "No Printer Connected" }
      driverName = ""
      portName = ""
      isDefault = $false
      isVirtual = $false
      spoolerServiceRunning = [bool]$spoolerRunning
      connection = "DISCONNECTED"
      printerState = "ERROR"
      paperStatus = "NOT_SUPPORTED"
      paperEmpty = $null
      tonerStatus = "UNKNOWN"
      hardwareDisplay = $null
      hardwareCode = $null
      lifetimePageCount = $null
      modelFirmware = $null
      trayPaperSize = $null
      usbConnected = $false
      supportsColor = $false
      supportsDuplex = $false
      tonerLevels = [ordered]@{
        blackPercent = $null
        cyanPercent = $null
        magentaPercent = $null
        yellowPercent = $null
      }
      spoolerQueueCount = 0
      activeJobs = @()
      isSimulator = $false
      updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    ConvertTo-Json -InputObject $payload -Depth 6 -Compress
    exit 0
  }

  $allPrinters = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  $usbQueueCount = @($allPrinters | Where-Object { ([string]$_.PortName -match '^USB\d+') -and -not (Test-IsVirtualPrinter $_) }).Count
  $resolved = Resolve-PrinterState -Printer $target -SpoolerRunning $spoolerRunning
  $isVirtual = Test-IsVirtualPrinter $target
  $jobs = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
  $caps = Get-PrinterCaps -TargetPrinterName $target.Name
  $shouldQueryPjl = (-not $isVirtual) -and ($jobs.Count -eq 0)
  $usbProbes = if (-not $isVirtual) { @(Get-UsbProbesSafe -QueryPjl $shouldQueryPjl) } else { @() }
  $matchedUsb = if (-not $isVirtual) { Find-MatchingUsbProbe -Printer $target -UsbProbes $usbProbes -TotalUsbQueues $usbQueueCount } else { $null }
  $hw = Merge-HardwareTelemetry -Printer $target -Resolved $resolved -UsbProbe $matchedUsb -JobCount $jobs.Count

  $payload = [ordered]@{
    printerName = [string]$target.Name
    driverName = [string]$target.DriverName
    portName = [string]$target.PortName
    isDefault = [bool]$target.Default
    isVirtual = $isVirtual
    spoolerServiceRunning = [bool]$spoolerRunning
    connection = $hw.connection
    printerState = $hw.printerState
    paperStatus = $hw.paperStatus
    paperEmpty = $hw.paperEmpty
    tonerStatus = $hw.tonerStatus
    hardwareDisplay = $hw.hardwareDisplay
    hardwareCode = $hw.hardwareCode
    lifetimePageCount = $hw.lifetimePageCount
    modelFirmware = $hw.modelFirmware
    trayPaperSize = $hw.trayPaperSize
    usbConnected = $hw.usbConnected
    supportsColor = $caps.supportsColor
    supportsDuplex = $caps.supportsDuplex
    tonerLevels = [ordered]@{
      blackPercent = $null
      cyanPercent = $null
      magentaPercent = $null
      yellowPercent = $null
    }
    spoolerQueueCount = $jobs.Count
    activeJobs = @($jobs)
    isSimulator = $false
    updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  }
  ConvertTo-Json -InputObject $payload -Depth 6 -Compress
  exit 0
}

if ($Mode -eq "get-queue") {
  $jobs = @(Get-SafeSpoolerJobs -TargetPrinterName $PrinterName)
  ConvertTo-Json -InputObject @($jobs) -Depth 5 -Compress
  exit 0
}

if ($Mode -eq "cancel-job") {
  if (-not $PrinterName -or $SpoolerJobId -le 0) {
    ConvertTo-Json -InputObject ([ordered]@{ success = $false; error = "PrinterName and SpoolerJobId required" }) -Compress
    exit 1
  }
  Remove-PrintJob -PrinterName $PrinterName -ID $SpoolerJobId -ErrorAction Stop
  ConvertTo-Json -InputObject ([ordered]@{ success = $true; cancelledJobId = $SpoolerJobId }) -Compress
  exit 0
}

if ($Mode -eq "reset-spooler") {
  $target = Get-TargetPrinter -RequestedName $PrinterName
  $removedCount = 0
  if ($target) {
    $jobs = Get-PrintJob -PrinterName $target.Name -ErrorAction SilentlyContinue
    foreach ($j in $jobs) {
      if ($j.JobStatus -match "Error|Paused|Offline|PaperOut") {
        Remove-PrintJob -PrinterName $target.Name -ID $j.Id -ErrorAction SilentlyContinue
        $removedCount++
      }
    }
  }
  ConvertTo-Json -InputObject ([ordered]@{
    success = $true
    printerName = if ($target) { [string]$target.Name } else { "" }
    clearedErrorJobs = $removedCount
    spoolerRunning = [bool]$spoolerRunning
  }) -Compress
  exit 0
}

if ($Mode -eq "test-print-bw") {
  $target = Get-TargetPrinter -RequestedName $PrinterName
  if (-not $target) {
    ConvertTo-Json -InputObject ([ordered]@{ success = $false; error = "No printer found in Windows Print Spooler." }) -Compress
    exit 1
  }
  $resolved = Resolve-PrinterState -Printer $target -SpoolerRunning $spoolerRunning
  if ($resolved.connection -ne "ONLINE") {
    ConvertTo-Json -InputObject ([ordered]@{ success = $false; error = "Printer '$($target.Name)' is $($resolved.connection) (State: $($resolved.printerState))." }) -Compress
    exit 1
  }

  Add-Type -AssemblyName System.Drawing
  $docName = "PrintMart_TestPage_BW_" + (Get-Date -Format "yyyyMMdd_HHmmss")
  $printDoc = New-Object System.Drawing.Printing.PrintDocument
  $printDoc.DocumentName = $docName
  $printDoc.PrinterSettings.PrinterName = [string]$target.Name
  $printDoc.PrinterSettings.Copies = 1
  $printDoc.DefaultPageSettings.Color = $false

  $savedOutputPath = ""
  if ([string]$target.PortName -match "^PORTPROMPT:") {
    if (-not (Test-Path $OutputDir)) {
      New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    }
    $ext = if ($target.Name -match "XPS") { "xps" } else { "pdf" }
    $savedOutputPath = Join-Path $OutputDir "$docName.$ext"
    $printDoc.PrinterSettings.PrintToFile = $true
    $printDoc.PrinterSettings.PrintFileName = $savedOutputPath
  }

  $targetNameStr = [string]$target.Name
  $driverStr = [string]$target.DriverName
  $portStr = [string]$target.PortName
  $timeStr = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")

  $printDoc.add_PrintPage({
    param($sender, $ev)
    $g = $ev.Graphics
    $bounds = $ev.MarginBounds
    if ($bounds.Width -lt 100) { $bounds = $ev.PageBounds }

    $penBlack = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 2)
    $penThin = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1)
    $brushBlack = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::Black)
    $brushGray = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(80, 80, 80))

    $fontHeader = New-Object System.Drawing.Font("Arial", 20, [System.Drawing.FontStyle]::Bold)
    $fontSub = New-Object System.Drawing.Font("Arial", 11, [System.Drawing.FontStyle]::Bold)
    $fontMono = New-Object System.Drawing.Font("Consolas", 10)
    $fontSmall = New-Object System.Drawing.Font("Arial", 8)

    # Outer alignment border
    $g.DrawRectangle($penThin, 40, 40, ($ev.PageBounds.Width - 80), ($ev.PageBounds.Height - 80))

    # Corner registration crosshairs
    $g.DrawLine($penThin, 25, 40, 55, 40)
    $g.DrawLine($penThin, 40, 25, 40, 55)

    $y = 65
    $g.DrawString("PRINTMART KIOSK - B&W DIAGNOSTIC TEST PAGE", $fontHeader, $brushBlack, 60, $y)
    $y += 38
    $g.DrawLine($penBlack, 60, $y, ($ev.PageBounds.Width - 60), $y)
    $y += 18

    $lines = @(
      "Terminal Name   : $MachineName",
      "Machine ID      : $MachineId",
      "Windows Printer : $targetNameStr",
      "Driver          : $driverStr",
      "Port            : $portStr",
      "Print Mode      : BLACK & WHITE (MONOCHROME / GRAYSCALE)",
      "Spooler Time    : $timeStr"
    )
    foreach ($ln in $lines) {
      $g.DrawString($ln, $fontMono, $brushBlack, 60, $y)
      $y += 20
    }

    $y += 18
    $g.DrawString("GRAYSCALE CALIBRATION TEST (MONOCHROME ONLY)", $fontSub, $brushBlack, 60, $y)
    $y += 24
    $shades = @(0, 51, 102, 153, 204, 235)
    $labels = @("100%", "80%", "60%", "40%", "20%", "10%")
    for ($i = 0; $i -lt $shades.Count; $i++) {
      $x = 60 + ($i * 95)
      $shadeVal = $shades[$i]
      $shBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($shadeVal, $shadeVal, $shadeVal))
      $g.FillRectangle($shBrush, $x, $y, 82, 42)
      $g.DrawRectangle($penThin, $x, $y, 82, 42)
      $g.DrawString($labels[$i], $fontSmall, $brushBlack, $x + 25, $y + 46)
      $shBrush.Dispose()
    }

    $y += 85
    $g.DrawString("TEXT CLARITY VERIFICATION", $fontSub, $brushBlack, 60, $y)
    $y += 22
    foreach ($pt in @(7, 9, 11, 14, 18)) {
      $f = New-Object System.Drawing.Font("Arial", $pt)
      $g.DrawString("${pt}pt: The quick brown fox jumps over the lazy dog - 0123456789", $f, $brushBlack, 60, $y)
      $y += [int]($pt * 1.8) + 4
      $f.Dispose()
    }

    $g.DrawString("Status: Windows Print Spooler Test Completed Successfully", $fontSub, $brushGray, 60, ($ev.PageBounds.Height - 95))

    $penBlack.Dispose()
    $penThin.Dispose()
    $brushBlack.Dispose()
    $brushGray.Dispose()
    $fontHeader.Dispose()
    $fontSub.Dispose()
    $fontMono.Dispose()
    $fontSmall.Dispose()

    $ev.HasMorePages = $false
  })

  $printDoc.Print()
  $printDoc.Dispose()

  $capturedJobId = $null
  $jobsNow = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
  $matchedJob = $jobsNow | Where-Object { $_.documentName -eq $docName } | Select-Object -First 1
  if ($matchedJob) { $capturedJobId = $matchedJob.id }

  ConvertTo-Json -InputObject ([ordered]@{
    success = $true
    printerName = [string]$target.Name
    driverName = [string]$target.DriverName
    portName = [string]$target.PortName
    isVirtual = (Test-IsVirtualPrinter $target)
    documentName = $docName
    spoolerJobId = $capturedJobId
    savedOutputPath = $savedOutputPath
  }) -Compress
  exit 0
}

if ($Mode -eq "print-file") {
  if (-not $FilePath -or -not (Test-Path $FilePath)) {
    [Console]::Out.WriteLine("SPOOL_ERROR:File does not exist at $FilePath")
    exit 1
  }

  $target = Get-TargetPrinter -RequestedName $PrinterName
  if (-not $target) {
    [Console]::Out.WriteLine("SPOOL_ERROR:No printer found in Windows Print Spooler.")
    exit 1
  }

  $resolved = Resolve-PrinterState -Printer $target -SpoolerRunning $spoolerRunning
  if ($resolved.connection -ne "ONLINE") {
    [Console]::Out.WriteLine("SPOOL_ERROR:Printer '$($target.Name)' is $($resolved.connection) (State: $($resolved.printerState)).")
    exit 1
  }
  if ($resolved.printerState -eq "OUT_OF_PAPER" -or $resolved.printerState -eq "PAPER_JAM") {
    [Console]::Out.WriteLine("SPOOL_ERROR:Printer '$($target.Name)' hardware fault: $($resolved.printerState).")
    exit 1
  }

  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Runtime.WindowsRuntime

  $isColorBool = ($Color -eq "true" -or $Color -eq "1" -or $Color -eq "color")
  $isDuplexBool = ($Duplex -eq "true" -or $Duplex -eq "1" -or $Duplex -eq "duplex")
  $copiesInt = [Math]::Max(1, $Copies)

  $ext = [System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()
  $isPdf = ($ext -eq ".pdf")
  if (-not $isPdf) {
    # Check magic bytes just in case cached file has no extension
    $bytes = [System.IO.File]::ReadAllBytes($FilePath)
    if ($bytes.Length -ge 4 -and $bytes[0] -eq 0x25 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x44 -and $bytes[3] -eq 0x46) {
      $isPdf = $true
    }
  }

  $pagesToPrint = New-Object System.Collections.Generic.List[int]
  $pdfDoc = $null
  $totalDocPages = 1

  if ($isPdf) {
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    $asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
    })[0]

    function AwaitOp($WinRtTask, $ResultType) {
      $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
      $netTask = $asTask.Invoke($null, @($WinRtTask))
      $netTask.Wait(-1) | Out-Null
      return $netTask.Result
    }
    function AwaitAction($WinRtTask) {
      $netTask = $asTaskAction.Invoke($null, @($WinRtTask))
      $netTask.Wait(-1) | Out-Null
    }

    [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] | Out-Null
    [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null

    $absPath = (Resolve-Path $FilePath).Path
    $storageFile = AwaitOp ([Windows.Storage.StorageFile]::GetFileFromPathAsync($absPath)) ([Windows.Storage.StorageFile])
    $pdfDoc = AwaitOp ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($storageFile)) ([Windows.Data.Pdf.PdfDocument])
    $totalDocPages = [int]$pdfDoc.PageCount

    if ($PageRange -and $PageRange.Trim().ToLower() -ne "all") {
      $seen = New-Object System.Collections.Generic.HashSet[int]
      foreach ($part in ($PageRange -split ",")) {
        $p = $part.Trim()
        if ($p -match "^(\d+)-(\d+)$") {
          $startP = [int]$Matches[1]
          $endP = [int]$Matches[2]
          if ($startP -gt $endP) { $tmp = $startP; $startP = $endP; $endP = $tmp }
          for ($k = $startP; $k -le $endP; $k++) {
            if ($k -ge 1 -and $k -le $totalDocPages -and $seen.Add($k)) {
              $pagesToPrint.Add($k - 1)
            }
          }
        } elseif ($p -match "^\d+$") {
          $singleP = [int]$p
          if ($singleP -ge 1 -and $singleP -le $totalDocPages -and $seen.Add($singleP)) {
            $pagesToPrint.Add($singleP - 1)
          }
        }
      }
    }

    if ($pagesToPrint.Count -eq 0) {
      for ($i = 0; $i -lt $totalDocPages; $i++) {
        $pagesToPrint.Add($i)
      }
    }
  } else {
    $pagesToPrint.Add(0)
  }

  $totalToSpool = $pagesToPrint.Count
  $totalPhysicalPages = $totalToSpool * $copiesInt
  $isVirtualTarget = Test-IsVirtualPrinter $target
  [Console]::Out.WriteLine("SPOOL_INFO:" + (ConvertTo-Json -InputObject ([ordered]@{ totalPages = $totalPhysicalPages; pagesPerCopy = $totalToSpool; copies = $copiesInt; printerName = [string]$target.Name; isVirtual = $isVirtualTarget }) -Compress))

  $docName = if ($JobId) { "PrintMart_$JobId" } else { "PrintMart_Job_" + (Get-Date -Format "yyyyMMdd_HHmmss") }
  $printDoc = New-Object System.Drawing.Printing.PrintDocument
  $printDoc.DocumentName = $docName
  $printDoc.PrinterSettings.PrinterName = [string]$target.Name
  $printDoc.PrinterSettings.Copies = [int16]$copiesInt
  $printDoc.DefaultPageSettings.Color = $isColorBool

  if ($isDuplexBool -and $printDoc.PrinterSettings.CanDuplex) {
    $printDoc.PrinterSettings.Duplex = [System.Drawing.Printing.Duplex]::Vertical
  } else {
    $printDoc.PrinterSettings.Duplex = [System.Drawing.Printing.Duplex]::Simplex
  }

  $savedOutputPath = ""
  if ([string]$target.PortName -match "^PORTPROMPT:") {
    if (-not (Test-Path $OutputDir)) {
      New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    }
    $outExt = if ($target.Name -match "XPS") { "xps" } else { "pdf" }
    $savedOutputPath = Join-Path $OutputDir "$docName.$outExt"
    $printDoc.PrinterSettings.PrintToFile = $true
    $printDoc.PrinterSettings.PrintFileName = $savedOutputPath
  }

  $allPrintersForPrint = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  $usbQueueCountForPrint = @($allPrintersForPrint | Where-Object { ([string]$_.PortName -match '^USB\d+') -and -not (Test-IsVirtualPrinter $_) }).Count
  $isUsbPhysical = (-not $isVirtualTarget) -and ([string]$target.PortName -match '^USB\d+')
  $baselinePageCount = -1
  if ($isUsbPhysical) {
    $preJobs = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
    if ($preJobs.Count -eq 0) {
      $preProbes = @(Get-UsbProbesSafe -QueryPjl $true)
      $preMatch = Find-MatchingUsbProbe -Printer $target -UsbProbes $preProbes -TotalUsbQueues $usbQueueCountForPrint
      if ($preMatch -and $preMatch.LifetimePageCount -ge 0) {
        $baselinePageCount = [int64]$preMatch.LifetimePageCount
      }
    }
  }

  $script:pageCursor = 0
  $script:currentBmp = $null

  function Load-CurrentPageBitmap {
    param([int]$cursor)
    if ($script:currentBmp) {
      $script:currentBmp.Dispose()
      $script:currentBmp = $null
    }
    if ($isPdf) {
      $pageIdx = $pagesToPrint[$cursor]
      $pdfPage = $pdfDoc.GetPage([uint32]$pageIdx)
      $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
      $renderOpts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      # Render at crisp ~300 DPI equivalent width (approx 2480px for A4)
      $size = $pdfPage.Size
      if ($size.Width -gt $size.Height) {
        $renderOpts.DestinationWidth = 2480
      } else {
        $renderOpts.DestinationWidth = 2100
      }
      AwaitAction ($pdfPage.RenderToStreamAsync($stream, $renderOpts))
      $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
      $rawImg = [System.Drawing.Image]::FromStream($netStream)
      $script:currentBmp = New-Object System.Drawing.Bitmap($rawImg)
      $rawImg.Dispose()
      $netStream.Dispose()
      $stream.Dispose()
      $pdfPage.Dispose()
    } else {
      $rawImg = [System.Drawing.Image]::FromFile((Resolve-Path $FilePath).Path)
      $script:currentBmp = New-Object System.Drawing.Bitmap($rawImg)
      $rawImg.Dispose()
    }
  }

  $printDoc.add_QueryPageSettings({
    param($sender, $ev)
    if ($script:pageCursor -lt $totalToSpool) {
      Load-CurrentPageBitmap -cursor $script:pageCursor
      if ($script:currentBmp -and $script:currentBmp.Width -gt $script:currentBmp.Height) {
        $ev.PageSettings.Landscape = $true
      } else {
        $ev.PageSettings.Landscape = $false
      }
    }
  })

  $printDoc.add_PrintPage({
    param($sender, $ev)
    $g = $ev.Graphics
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

    if (-not $script:currentBmp) {
      Load-CurrentPageBitmap -cursor $script:pageCursor
    }

    $bmp = $script:currentBmp
    $bounds = $ev.PageBounds
    if ($isPdf) {
      $ratioX = $bounds.Width / $bmp.Width
      $ratioY = $bounds.Height / $bmp.Height
      $ratio = [Math]::Min($ratioX, $ratioY)
    } else {
      # Keep clean margins around uploaded photos and never upscale small photos past natural DPI size
      $padX = [int]($bounds.Width * 0.07)
      $padY = [int]($bounds.Height * 0.07)
      $availW = [Math]::Max(50, $bounds.Width - (2 * $padX))
      $availH = [Math]::Max(50, $bounds.Height - (2 * $padY))
      $fitRatio = [Math]::Min(($availW / $bmp.Width), ($availH / $bmp.Height))
      $dpiX = if ($bmp.HorizontalResolution -ge 72) { [double]$bmp.HorizontalResolution } else { 96.0 }
      $natUnits = ($bmp.Width / $dpiX) * 100.0
      $natRatio = $natUnits / [Math]::Max(1, $bmp.Width)
      $ratio = [Math]::Min($fitRatio, $natRatio)
      if ($ratio -le 0) { $ratio = $fitRatio }
    }
    $drawW = [int]($bmp.Width * $ratio)
    $drawH = [int]($bmp.Height * $ratio)
    $drawX = [int](($bounds.Width - $drawW) / 2)
    $drawY = [int](($bounds.Height - $drawH) / 2)
    $destRect = New-Object System.Drawing.Rectangle($drawX, $drawY, $drawW, $drawH)

    if (-not $isColorBool) {
      # Apply grayscale ColorMatrix for true B&W output
      $cm = New-Object System.Drawing.Imaging.ColorMatrix
      $cm.Matrix00 = 0.299; $cm.Matrix01 = 0.299; $cm.Matrix02 = 0.299
      $cm.Matrix10 = 0.587; $cm.Matrix11 = 0.587; $cm.Matrix12 = 0.587
      $cm.Matrix20 = 0.114; $cm.Matrix21 = 0.114; $cm.Matrix22 = 0.114
      $imgAttr = New-Object System.Drawing.Imaging.ImageAttributes
      $imgAttr.SetColorMatrix($cm)
      $g.DrawImage($bmp, $destRect, 0, 0, $bmp.Width, $bmp.Height, [System.Drawing.GraphicsUnit]::Pixel, $imgAttr)
      $imgAttr.Dispose()
    } else {
      $g.DrawImage($bmp, $destRect)
    }

    $bmp.Dispose()
    $script:currentBmp = $null

    $script:pageCursor++
    $spoolPct = 10 + [int](($script:pageCursor / [Math]::Max(1, $totalToSpool)) * 15)
    [Console]::Out.WriteLine("SPOOL_PROGRESS:" + (ConvertTo-Json -InputObject ([ordered]@{
      phase = "SPOOLING"
      printedPages = 0
      spooledPages = $script:pageCursor
      totalPages = $totalPhysicalPages
      percent = $spoolPct
      printerName = [string]$target.Name
    }) -Compress))

    if ($script:pageCursor -lt $totalToSpool) {
      $ev.HasMorePages = $true
    } else {
      $ev.HasMorePages = $false
    }
  })

  $printStartTime = Get-Date
  $printDoc.Print()
  $printDoc.Dispose()

  $capturedJobId = $null

  if (-not $isVirtualTarget) {
    $hasHwCounter = ($isUsbPhysical -and $baselinePageCount -ge 0)
    $minExpectedEngineCount = if ($isDuplexBool -and $totalPhysicalPages -gt 1) {
      [int][Math]::Ceiling($totalPhysicalPages / 2.0)
    } else {
      $totalPhysicalPages
    }
    $fallbackMinSeconds = 8.0 + ($totalPhysicalPages * 3.5)
    $maxWaitSeconds = [Math]::Max(120.0, 35.0 + ($totalPhysicalPages * 20.0))

    $lastPct = 26
    $seenInQueue = $false
    $sawPrinterBusy = $false
    $sawCounterMove = $false
    $readyIdleStreak = 0
    $deltaPages = 0

    while ($true) {
      Start-Sleep -Milliseconds 450
      $elapsed = ((Get-Date) - $printStartTime).TotalSeconds

      $jobsNow = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
      $matchedJob = $jobsNow | Where-Object { $_.documentName -eq $docName } | Select-Object -First 1
      if ($matchedJob) {
        $seenInQueue = $true
        $sawPrinterBusy = $true
        $capturedJobId = $matchedJob.id
        $readyIdleStreak = 0

        if ($matchedJob.jobStatus -match "Error|Offline|PaperOut|Blocked|UserIntervention") {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer spooler reported fault '$($matchedJob.jobStatus)' for job #$capturedJobId.")
          exit 1
        }
      }

      $livePrinter = Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $target.Name } | Select-Object -First 1
      $printerBusy = $false
      if ($livePrinter) {
        $liveState = Resolve-PrinterState -Printer $livePrinter -SpoolerRunning $true
        if ($liveState.connection -ne "ONLINE" -or $liveState.printerState -in @("OUT_OF_PAPER", "PAPER_JAM", "ERROR")) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer '$($target.Name)' went $($liveState.connection) ($($liveState.printerState)).")
          exit 1
        }
        $printerBusy = ($liveState.printerState -eq "PRINTING")
        if ($printerBusy) { $sawPrinterBusy = $true }
      }

      $hwDisplay = $null
      $engineIdle = (-not $matchedJob) -and ($jobsNow.Count -eq 0) -and (-not $printerBusy)

      if ($isUsbPhysical) {
        # Only query raw PJL over USB when OS spooler queue finished handing print bytes to the printer
        $queryPjlNow = ($jobsNow.Count -eq 0)
        $usbProbes = @(Get-UsbProbesSafe -QueryPjl $queryPjlNow)
        $usbMatch = Find-MatchingUsbProbe -Printer $target -UsbProbes $usbProbes -TotalUsbQueues $usbQueueCountForPrint

        if ($null -eq $usbMatch) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer '$($target.Name)' disconnected from USB during print.")
          exit 1
        }

        if (-not [string]::IsNullOrWhiteSpace($usbMatch.PjlDisplay)) {
          $hwDisplay = [string]$usbMatch.PjlDisplay
        }

        if ($hwDisplay -and ($hwDisplay -match '(?i)(jam|paper jam)')) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Paper jam detected on printer ($hwDisplay).")
          exit 1
        }
        if ($usbMatch.PaperEmpty -or ($hwDisplay -and ($hwDisplay -match '(?i)(no paper|out of paper|load paper|paper empty)'))) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Paper tray is empty (No Paper). Please load paper.")
          exit 1
        }
        if ($hwDisplay -and ($hwDisplay -match '(?i)(cover open|fuser|service|drum error|replace toner|toner empty|error)')) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer hardware error ($hwDisplay).")
          exit 1
        }

        if ($queryPjlNow) {
          if ($usbMatch.LifetimePageCount -ge $baselinePageCount -and $baselinePageCount -ge 0) {
            $deltaPages = [int]($usbMatch.LifetimePageCount - $baselinePageCount)
            if ($deltaPages -gt 0) {
              $sawCounterMove = $true
            }
          }

          $isDispIdle = $hwDisplay -and ($hwDisplay -match '^(?i)(Ready|Sleep|Deep Sleep|Standby)$')
          $isDispBusy = $hwDisplay -and (-not $isDispIdle)
          if ($isDispBusy) {
            $sawPrinterBusy = $true
          }
          $engineIdle = (-not $matchedJob) -and ($jobsNow.Count -eq 0) -and (-not $printerBusy) -and ($isDispIdle -or [string]::IsNullOrWhiteSpace($hwDisplay))
        } else {
          $engineIdle = $false
        }
      }

      if ($hasHwCounter) {
        $realPrinted = [Math]::Min($totalPhysicalPages, $deltaPages)
        if ($isDuplexBool -and $deltaPages -ge $minExpectedEngineCount -and $engineIdle) {
          $realPrinted = $totalPhysicalPages
        }

        if ($realPrinted -gt 0) {
          $calcPct = 46 + [int](($realPrinted / [Math]::Max(1, $totalPhysicalPages)) * 51)
        } else {
          # Wait honestly while warming up / printing sheet 1 (never jump past 44% before sheet 1 exits)
          $warmupRatio = if ($jobsNow.Count -gt 0) { 0.2 } else { [Math]::Min(1.0, $elapsed / 16.0) }
          $calcPct = 26 + [int]($warmupRatio * 18)
        }
      } else {
        $realPrinted = if ($matchedJob -and $matchedJob.pagesPrinted -gt 0) {
          [Math]::Min($totalPhysicalPages, [int]$matchedJob.pagesPrinted)
        } else {
          0
        }
        if ($realPrinted -gt 0) {
          $calcPct = 35 + [int](($realPrinted / [Math]::Max(1, $totalPhysicalPages)) * 62)
        } else {
          $timeRatio = [Math]::Min(1.0, $elapsed / [Math]::Max(1.0, $fallbackMinSeconds))
          $calcPct = 28 + [int]($timeRatio * 65)
          $realPrinted = [Math]::Min($totalPhysicalPages, [int][Math]::Floor($timeRatio * $totalPhysicalPages))
        }
      }

      if ($calcPct -gt $lastPct) { $lastPct = [Math]::Min(97, $calcPct) }

      $jobStatusLabel = if ($hwDisplay -and $hwDisplay -notmatch '^(?i)(Ready|Sleep|Deep Sleep)$') {
        $hwDisplay
      } elseif ($jobsNow.Count -gt 0 -or ($matchedJob -and $matchedJob.jobStatus)) {
        if ($matchedJob.jobStatus) { $matchedJob.jobStatus } else { "Spooling to Printer" }
      } elseif ($printerBusy) {
        "Printing"
      } elseif ($deltaPages -gt 0) {
        "Printing ($deltaPages/$totalPhysicalPages)"
      } else {
        "Warming Up"
      }

      [Console]::Out.WriteLine("SPOOL_PROGRESS:" + (ConvertTo-Json -InputObject ([ordered]@{
        phase = "PRINTING"
        printedPages = $realPrinted
        totalPages = $totalPhysicalPages
        percent = $lastPct
        spoolerJobId = $capturedJobId
        jobStatus = $jobStatusLabel
        printerName = [string]$target.Name
      }) -Compress))

      if ($engineIdle) {
        $readyIdleStreak++
      } else {
        $readyIdleStreak = 0
      }

      if ($hasHwCounter) {
        $allSheetsDone = ($deltaPages -ge $minExpectedEngineCount)
        $safetySeconds = [Math]::Max(45.0, 22.0 + ($totalPhysicalPages * 12.0))
        if ($allSheetsDone -and $engineIdle -and $readyIdleStreak -ge 2) {
          break
        }
        if ($sawCounterMove -and $sawPrinterBusy -and $engineIdle -and $readyIdleStreak -ge 4 -and $elapsed -ge 4.0) {
          break
        }
        if ($elapsed -ge $safetySeconds -and $engineIdle -and $readyIdleStreak -ge 4) {
          break
        }
      } else {
        if ($engineIdle -and $readyIdleStreak -ge 2 -and $elapsed -ge $fallbackMinSeconds) {
          break
        }
      }

      if ($elapsed -ge $maxWaitSeconds) {
        break
      }
    }
  } else {
    $jobsNow = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
    $matchedJob = $jobsNow | Where-Object { $_.documentName -eq $docName } | Select-Object -First 1
    if ($matchedJob) { $capturedJobId = $matchedJob.id }
  }

  [Console]::Out.WriteLine("SPOOL_PROGRESS:" + (ConvertTo-Json -InputObject ([ordered]@{
    phase = "COMPLETED"
    printedPages = $totalPhysicalPages
    totalPages = $totalPhysicalPages
    percent = 100
    spoolerJobId = $capturedJobId
    jobStatus = "Completed"
    printerName = [string]$target.Name
  }) -Compress))

  [Console]::Out.WriteLine("SPOOL_RESULT:" + (ConvertTo-Json -InputObject ([ordered]@{
    success = $true
    printerName = [string]$target.Name
    documentName = $docName
    totalPages = $totalPhysicalPages
    copies = $copiesInt
    spoolerJobId = $capturedJobId
    savedOutputPath = $savedOutputPath
  }) -Compress))
  exit 0
}
