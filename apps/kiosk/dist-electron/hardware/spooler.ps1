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

if ($Mode -eq "list-printers") {
  $all = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  $result = @()
  foreach ($p in $all) {
    $resolved = Resolve-PrinterState -Printer $p -SpoolerRunning $spoolerRunning
    $isVirtual = Test-IsVirtualPrinter $p
    $jobs = @(Get-SafeSpoolerJobs -TargetPrinterName $p.Name)
    $caps = Get-PrinterCaps -TargetPrinterName $p.Name
    $result += [ordered]@{
      name = [string]$p.Name
      driverName = [string]$p.DriverName
      portName = [string]$p.PortName
      isDefault = [bool]$p.Default
      isVirtual = $isVirtual
      connection = $resolved.connection
      printerState = $resolved.printerState
      paperStatus = $resolved.paperStatus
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

  $resolved = Resolve-PrinterState -Printer $target -SpoolerRunning $spoolerRunning
  $isVirtual = Test-IsVirtualPrinter $target
  $jobs = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
  $caps = Get-PrinterCaps -TargetPrinterName $target.Name

  $payload = [ordered]@{
    printerName = [string]$target.Name
    driverName = [string]$target.DriverName
    portName = [string]$target.PortName
    isDefault = [bool]$target.Default
    isVirtual = $isVirtual
    spoolerServiceRunning = [bool]$spoolerRunning
    connection = $resolved.connection
    printerState = $resolved.printerState
    paperStatus = $resolved.paperStatus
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
    $ratioX = $bounds.Width / $bmp.Width
    $ratioY = $bounds.Height / $bmp.Height
    $ratio = [Math]::Min($ratioX, $ratioY)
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
    $spoolPct = 10 + [int](($script:pageCursor / [Math]::Max(1, $totalToSpool)) * 25)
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
    # Monitor real Windows Print Spooler queue & physical printer status until dispensing completes
    $expectedMinSeconds = 4.0 + ($totalPhysicalPages * 2.2)
    $maxWaitSeconds = [Math]::Max(120.0, $totalPhysicalPages * 20.0)
    $lastPct = 35
    $seenInQueue = $false
    $readyIdleStreak = 0

    while ($true) {
      Start-Sleep -Milliseconds 450
      $elapsed = ((Get-Date) - $printStartTime).TotalSeconds

      $jobsNow = @(Get-SafeSpoolerJobs -TargetPrinterName $target.Name)
      $matchedJob = $jobsNow | Where-Object { $_.documentName -eq $docName } | Select-Object -First 1
      if ($matchedJob) {
        $seenInQueue = $true
        $capturedJobId = $matchedJob.id
        $readyIdleStreak = 0

        if ($matchedJob.jobStatus -match "Error|Offline|PaperOut|Blocked|UserIntervention") {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer spooler reported fault '$($matchedJob.jobStatus)' for job #$capturedJobId.")
          exit 1
        }
      }

      $livePrinter = Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $target.Name } | Select-Object -First 1
      if ($livePrinter) {
        $liveState = Resolve-PrinterState -Printer $livePrinter -SpoolerRunning $true
        if ($liveState.connection -ne "ONLINE" -or $liveState.printerState -in @("OUT_OF_PAPER", "PAPER_JAM", "ERROR")) {
          [Console]::Out.WriteLine("SPOOL_ERROR:Printer '$($target.Name)' went $($liveState.connection) ($($liveState.printerState)).")
          exit 1
        }
        $printerBusy = ($liveState.printerState -eq "PRINTING")
      } else {
        $printerBusy = $false
      }

      $realPrinted = if ($matchedJob -and $matchedJob.pagesPrinted -gt 0) {
        [Math]::Min($totalPhysicalPages, [int]$matchedJob.pagesPrinted)
      } else {
        0
      }

      if ($realPrinted -gt 0) {
        $calcPct = 35 + [int](($realPrinted / [Math]::Max(1, $totalPhysicalPages)) * 62)
      } else {
        $timeRatio = [Math]::Min(1.0, $elapsed / [Math]::Max(1.0, $expectedMinSeconds))
        $calcPct = 35 + [int]($timeRatio * 62)
        $realPrinted = [Math]::Min($totalPhysicalPages, [Math]::Max(1, [int][Math]::Ceiling($timeRatio * $totalPhysicalPages)))
      }

      if ($calcPct -gt $lastPct) { $lastPct = [Math]::Min(97, $calcPct) }

      $jobStatusLabel = if ($matchedJob -and $matchedJob.jobStatus) { $matchedJob.jobStatus } elseif ($printerBusy) { "Printing" } else { "Dispensing" }

      [Console]::Out.WriteLine("SPOOL_PROGRESS:" + (ConvertTo-Json -InputObject ([ordered]@{
        phase = "PRINTING"
        printedPages = $realPrinted
        totalPages = $totalPhysicalPages
        percent = $lastPct
        spoolerJobId = $capturedJobId
        jobStatus = $jobStatusLabel
        printerName = [string]$target.Name
      }) -Compress))

      # Exit only when job has left OS spooler queue, printer isn't busy, AND physical dispense time reached
      $queueDone = (-not $matchedJob) -and (-not $printerBusy)
      if ($queueDone) {
        $readyIdleStreak++
      } else {
        $readyIdleStreak = 0
      }

      if ($queueDone -and $readyIdleStreak -ge 2 -and $elapsed -ge $expectedMinSeconds) {
        break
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
