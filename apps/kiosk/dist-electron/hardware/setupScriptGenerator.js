"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateSetupKioskPs1 = generateSetupKioskPs1;
exports.generateRestoreWindowsPs1 = generateRestoreWindowsPs1;
/** Escapes a string safely for a PowerShell single-quoted literal */
function psSingleQuote(value) {
    return `'${String(value ?? "").replace(/'/g, "''")}'`;
}
function generateSetupKioskPs1(opts) {
    const exePath = String(opts.exePath || "").trim();
    const username = String(opts.username || "").trim();
    const wifiSsid = String(opts.wifiSsid || "").trim();
    const wifiPassword = String(opts.wifiPassword || "");
    const lines = [
        "<#",
        ".SYNOPSIS",
        "  PrintMart Kiosk - Auto-Generated Windows Setup Script",
        "  Generated from the PrintMart Kiosk Staff Mode panel (zero CMD prompts).",
        "#>",
        "",
        "# Auto-elevate to Administrator (triggers Windows UAC Yes/No prompt)",
        "$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(",
        "    [Security.Principal.WindowsBuiltInRole]::Administrator",
        ")",
        "if (-not $isAdmin) {",
        '    Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList @(',
        '        "-NoProfile",',
        '        "-ExecutionPolicy", "Bypass",',
        '        "-File", "`"$PSCommandPath`""',
        "    )",
        "    exit",
        "}",
        "",
        '$ErrorActionPreference = "Continue"',
        'Write-Host ""',
        'Write-Host "=====================================================" -ForegroundColor Green',
        'Write-Host "   PrintMart Kiosk - Windows Setup Script" -ForegroundColor Green',
        'Write-Host "   (Explorer stays intact, zero manual prompts)" -ForegroundColor DarkGreen',
        'Write-Host "=====================================================" -ForegroundColor Green',
        'Write-Host ""',
        "",
        "function Set-RegVal {",
        '    param([string]$Path, [string]$Name, $Value, [string]$Type = "DWord")',
        "    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }",
        "    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null",
        "}",
        "",
    ];
    // 1. Wi-Fi Auto-Connect
    if (opts.includeWifi && wifiSsid) {
        lines.push("# 1. Auto-Connect Wi-Fi (pre-configured from Kiosk Staff Mode)");
        lines.push(`$wifiSsid = ${psSingleQuote(wifiSsid)}`);
        if (wifiPassword) {
            lines.push(`$wifiPass = ${psSingleQuote(wifiPassword)}`);
            lines.push('$bytes = [System.Text.Encoding]::UTF8.GetBytes($wifiSsid)');
            lines.push('$hexSsid = ($bytes | ForEach-Object { $_.ToString("X2") }) -join ""');
            lines.push("$xmlSsid = [System.Security.SecurityElement]::Escape($wifiSsid)");
            lines.push("$xmlPass = [System.Security.SecurityElement]::Escape($wifiPass)");
            lines.push('$xml = @"');
            lines.push('<?xml version="1.0"?>');
            lines.push('<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">');
            lines.push("  <name>$xmlSsid</name>");
            lines.push("  <SSIDConfig>");
            lines.push("    <SSID>");
            lines.push("      <hex>$hexSsid</hex>");
            lines.push("      <name>$xmlSsid</name>");
            lines.push("    </SSID>");
            lines.push("    <nonBroadcast>false</nonBroadcast>");
            lines.push("  </SSIDConfig>");
            lines.push("  <connectionType>ESS</connectionType>");
            lines.push("  <connectionMode>auto</connectionMode>");
            lines.push("  <autoSwitch>false</autoSwitch>");
            lines.push("  <MSM>");
            lines.push("    <security>");
            lines.push("      <authEncryption>");
            lines.push("        <authentication>WPA2PSK</authentication>");
            lines.push("        <encryption>AES</encryption>");
            lines.push("        <useOneX>false</useOneX>");
            lines.push("      </authEncryption>");
            lines.push("      <sharedKey>");
            lines.push("        <keyType>passPhrase</keyType>");
            lines.push("        <protected>false</protected>");
            lines.push("        <keyMaterial>$xmlPass</keyMaterial>");
            lines.push("      </sharedKey>");
            lines.push("    </security>");
            lines.push("  </MSM>");
            lines.push("</WLANProfile>");
            lines.push('"@');
            lines.push('$tmpXml = Join-Path $env:TEMP "printmart-wifi-$([guid]::NewGuid().ToString(\'N\')).xml"');
            lines.push("try {");
            lines.push("    Set-Content -Path $tmpXml -Value $xml -Encoding UTF8");
            lines.push('    netsh wlan add profile filename="$tmpXml" user=all | Out-Host');
            lines.push('    netsh wlan set profileparameter name="$wifiSsid" connectionmode=auto | Out-Host');
            lines.push('    netsh wlan connect name="$wifiSsid" | Out-Host');
            lines.push("    Write-Host \"[OK] Wi-Fi profile '$wifiSsid' configured for auto-connect.\" -ForegroundColor Green");
            lines.push("} finally {");
            lines.push("    Remove-Item -Path $tmpXml -Force -ErrorAction SilentlyContinue");
            lines.push("}");
        }
        else {
            lines.push('netsh wlan set profileparameter name="$wifiSsid" connectionmode=auto | Out-Host');
            lines.push('netsh wlan connect name="$wifiSsid" | Out-Host');
            lines.push("Write-Host \"[OK] Existing Wi-Fi profile '$wifiSsid' set to auto-connect.\" -ForegroundColor Green");
        }
        lines.push('Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match "Wi-Fi|Wireless|802\\.11" } | ForEach-Object {');
        lines.push("    Disable-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue");
        lines.push('    Write-Host "[OK] Disabled power saving on Wi-Fi adapter: $($_.Name)" -ForegroundColor Green');
        lines.push("}");
        lines.push("");
    }
    // 2. Task Scheduler Auto-Start (keeps explorer.exe intact)
    if (opts.includeAutoStart && exePath) {
        lines.push("# 2. Task Scheduler Auto-Start (auto-detected EXE, keeps explorer.exe intact)");
        lines.push(`$exePath = ${psSingleQuote(exePath)}`);
        lines.push(`$targetUser = if (${psSingleQuote(username)}) { ${psSingleQuote(username)} } else { $env:USERNAME }`);
        lines.push("if (Test-Path $exePath) {");
        lines.push('    $taskName = "PrintMartKioskAutoStart"');
        lines.push("    $workingDir = Split-Path -Parent $exePath");
        lines.push("    $action = New-ScheduledTaskAction -Execute $exePath -WorkingDirectory $workingDir");
        lines.push("    $trigger = New-ScheduledTaskTrigger -AtLogOn");
        lines.push("    $settings = New-ScheduledTaskSettingsSet `");
        lines.push("        -AllowStartIfOnBatteries `");
        lines.push("        -DontStopIfGoingOnBatteries `");
        lines.push("        -StartWhenAvailable `");
        lines.push("        -RestartCount 999 `");
        lines.push("        -RestartInterval (New-TimeSpan -Minutes 1) `");
        lines.push("        -ExecutionTimeLimit ([TimeSpan]::Zero) `");
        lines.push("        -MultipleInstances IgnoreNew");
        lines.push("    $principal = New-ScheduledTaskPrincipal -UserId $targetUser -LogonType Interactive -RunLevel Limited");
        lines.push("    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null");
        lines.push('    Write-Host "[OK] Auto-start registered: $taskName -> $exePath (User: $targetUser)" -ForegroundColor Green');
        lines.push("} else {");
        lines.push('    Write-Host "[WARN] EXE path not found: $exePath" -ForegroundColor Yellow');
        lines.push("}");
        lines.push("");
    }
    // 3. Windows Update popups & forced reboots
    if (opts.includeUpdates) {
        lines.push("# 3. Suppress Windows Update Popups & Forced Reboots (Balanced)");
        lines.push('$wuPath = "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU"');
        lines.push('Set-RegVal $wuPath "NoAutoUpdate" 1');
        lines.push('Set-RegVal $wuPath "AUOptions" 2');
        lines.push('Set-RegVal $wuPath "NoAutoRebootWithLoggedOnUsers" 1');
        lines.push('Set-RegVal "HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" "FlightSettingsMaxPauseDays" 365');
        lines.push('Set-RegVal "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate" "SetDisableUXWUAccess" 1');
        lines.push('Write-Host "[OK] Suppressed Windows Update popups and forced reboots." -ForegroundColor Green');
        lines.push("");
    }
    // 4. Toast notifications, Tips, AutoPlay, Sticky Keys
    if (opts.includeNotifications) {
        lines.push("# 4. Disable Toast Notifications, Tips, AutoPlay & Sticky/Filter/Toggle Keys");
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\PushNotifications" "ToastEnabled" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CurrentVersion\\PushNotifications" "NoToastApplicationNotification" 1');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings" "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SubscribedContent-310093Enabled" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SubscribedContent-338389Enabled" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SoftLandingEnabled" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\UserProfileEngagement" "ScoobeSystemSettingEnabled" 0');
        lines.push('Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\AutoplayHandlers" "DisableAutoplay" 1');
        lines.push('Set-RegVal "HKCU:\\Control Panel\\Accessibility\\StickyKeys" "Flags" "506" "String"');
        lines.push('Set-RegVal "HKCU:\\Control Panel\\Accessibility\\Keyboard Response" "Flags" "122" "String"');
        lines.push('Set-RegVal "HKCU:\\Control Panel\\Accessibility\\ToggleKeys" "Flags" "58" "String"');
        lines.push('Write-Host "[OK] Disabled toast notifications, tips, AutoPlay, and Sticky Keys popups." -ForegroundColor Green');
        lines.push("");
    }
    // 5. Edge background boost & OneDrive auto-run
    if (opts.includeBackgroundApps) {
        lines.push("# 5. Disable Edge Background Launch & OneDrive Auto-Run");
        lines.push('Set-RegVal "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge" "StartupBoostEnabled" 0');
        lines.push('Set-RegVal "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge" "BackgroundModeEnabled" 0');
        lines.push('Remove-ItemProperty -Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run" -Name "OneDrive" -ErrorAction SilentlyContinue');
        lines.push('Write-Host "[OK] Disabled Edge background launch and OneDrive auto-run." -ForegroundColor Green');
        lines.push("");
    }
    // 6. Sleep / Hibernate / Screen Saver
    if (opts.includePower) {
        lines.push("# 6. Disable Sleep, Hibernate, Monitor Timeout & Screen Saver");
        lines.push("powercfg /change standby-timeout-ac 0 | Out-Null");
        lines.push("powercfg /change standby-timeout-dc 0 | Out-Null");
        lines.push("powercfg /change monitor-timeout-ac 0 | Out-Null");
        lines.push("powercfg /change monitor-timeout-dc 0 | Out-Null");
        lines.push("powercfg /change hibernate-timeout-ac 0 | Out-Null");
        lines.push("powercfg /hibernate off | Out-Null");
        lines.push('Set-RegVal "HKCU:\\Control Panel\\Desktop" "ScreenSaveActive" "0" "String"');
        lines.push('Write-Host "[OK] Disabled Sleep, Hibernate, Monitor Timeout, and Screen Saver." -ForegroundColor Green');
        lines.push("");
    }
    lines.push('Write-Host ""');
    lines.push('Write-Host "Setup Complete! (Windows Defender & Task Manager remain enabled.)" -ForegroundColor Green');
    lines.push('Write-Host "To undo these changes anytime, run restore-windows.ps1 as Administrator." -ForegroundColor Cyan');
    lines.push('Write-Host ""');
    lines.push('Read-Host "Press Enter to close this window"');
    lines.push("");
    return "\uFEFF" + lines.join("\r\n");
}
function generateRestoreWindowsPs1(wifiSsid) {
    const cleanSsid = String(wifiSsid || "").trim();
    const lines = [
        "<#",
        ".SYNOPSIS",
        "  PrintMart Kiosk - Complete Windows Restore Script",
        "  Reverts EVERY change made by setup-kiosk-windows.ps1 back to normal Windows defaults.",
        "#>",
        "",
        "# Auto-elevate to Administrator (triggers Windows UAC Yes/No prompt)",
        "$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(",
        "    [Security.Principal.WindowsBuiltInRole]::Administrator",
        ")",
        "if (-not $isAdmin) {",
        '    Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList @(',
        '        "-NoProfile",',
        '        "-ExecutionPolicy", "Bypass",',
        '        "-File", "`"$PSCommandPath`""',
        "    )",
        "    exit",
        "}",
        "",
        '$ErrorActionPreference = "Continue"',
        'Write-Host ""',
        'Write-Host "=====================================================" -ForegroundColor Yellow',
        'Write-Host "   PrintMart Kiosk - Restoring Windows to Normal" -ForegroundColor Yellow',
        'Write-Host "=====================================================" -ForegroundColor Yellow',
        'Write-Host ""',
        "",
        "function Set-RegVal {",
        '    param([string]$Path, [string]$Name, $Value, [string]$Type = "DWord")',
        "    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }",
        "    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null",
        "}",
        "",
        "# 1. Remove Task Scheduler auto-start task",
        'Unregister-ScheduledTask -TaskName "PrintMartKioskAutoStart" -Confirm:$false -ErrorAction SilentlyContinue',
        'Write-Host "[OK] Removed Task Scheduler task: PrintMartKioskAutoStart" -ForegroundColor Green',
        "",
        "# 2. Restore Wi-Fi adapter power management (and optional auto-connect toggle)",
        'Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match "Wi-Fi|Wireless|802\\.11" } | ForEach-Object {',
        "    Enable-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue",
        '    Write-Host "[OK] Restored power management on Wi-Fi adapter: $($_.Name)" -ForegroundColor Green',
        "}",
    ];
    if (cleanSsid) {
        lines.push(`$wifiSsid = ${psSingleQuote(cleanSsid)}`, '# Keep profile saved, but set to manual only if you want (commented out by default so internet stays working):', '# netsh wlan set profileparameter name="$wifiSsid" connectionmode=manual | Out-Host', 'Write-Host "[INFO] Wi-Fi profile \'$wifiSsid\' kept intact so internet stays connected." -ForegroundColor Cyan');
    }
    lines.push("", "# 3. Re-enable Windows Update defaults", '$wuPath = "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU"', 'Remove-ItemProperty -Path $wuPath -Name "NoAutoUpdate","AUOptions","NoAutoRebootWithLoggedOnUsers" -ErrorAction SilentlyContinue', 'Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate" -Name "SetDisableUXWUAccess" -ErrorAction SilentlyContinue', 'Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" -Name "FlightSettingsMaxPauseDays" -ErrorAction SilentlyContinue', 'Write-Host "[OK] Restored Windows Update policy defaults." -ForegroundColor Green', "", "# 4. Re-enable Toast Notifications, Sounds, Tips, Welcome Screen & AutoPlay", 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\PushNotifications" "ToastEnabled" 1', 'Remove-ItemProperty -Path "HKCU:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CurrentVersion\\PushNotifications" -Name "NoToastApplicationNotification" -ErrorAction SilentlyContinue', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings" "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" 1', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SubscribedContent-310093Enabled" 1', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SubscribedContent-338389Enabled" 1', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" "SoftLandingEnabled" 1', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\UserProfileEngagement" "ScoobeSystemSettingEnabled" 1', 'Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\AutoplayHandlers" "DisableAutoplay" 0', 'Write-Host "[OK] Restored notifications, sounds, tips, welcome screen, and AutoPlay." -ForegroundColor Green', "", "# 5. Restore Sticky Keys, Filter Keys, and Toggle Keys defaults", 'Set-RegVal "HKCU:\\Control Panel\\Accessibility\\StickyKeys" "Flags" "510" "String"', 'Set-RegVal "HKCU:\\Control Panel\\Accessibility\\Keyboard Response" "Flags" "126" "String"', 'Set-RegVal "HKCU:\\Control Panel\\Accessibility\\ToggleKeys" "Flags" "62" "String"', 'Write-Host "[OK] Restored accessibility key popup defaults." -ForegroundColor Green', "", "# 6. Restore Edge defaults & OneDrive auto-start (if installed)", 'Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge" -Name "StartupBoostEnabled","BackgroundModeEnabled" -ErrorAction SilentlyContinue', '$oneDriveExe = Join-Path $env:LOCALAPPDATA "Microsoft\\OneDrive\\OneDrive.exe"', "if (Test-Path $oneDriveExe) {", '    Set-RegVal "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run" "OneDrive" "`"$oneDriveExe`" /background" "String"', '    Write-Host "[OK] Restored OneDrive auto-start." -ForegroundColor Green', "}", 'Write-Host "[OK] Restored Microsoft Edge policy defaults." -ForegroundColor Green', "", "# 7. Restore Sleep, Hibernate, Monitor Timeout & Screen Saver", "powercfg /change standby-timeout-ac 30 | Out-Null", "powercfg /change standby-timeout-dc 15 | Out-Null", "powercfg /change monitor-timeout-ac 15 | Out-Null", "powercfg /change monitor-timeout-dc 10 | Out-Null", "powercfg /change hibernate-timeout-ac 180 | Out-Null", "powercfg /hibernate on | Out-Null", 'Set-RegVal "HKCU:\\Control Panel\\Desktop" "ScreenSaveActive" "1" "String"', 'Write-Host "[OK] Restored power, sleep, hibernate, and screen saver settings." -ForegroundColor Green', "", 'Write-Host ""', 'Write-Host "Restore Complete! Please restart Windows to apply all defaults." -ForegroundColor Green', 'Write-Host ""', 'Read-Host "Press Enter to close this window"', "");
    return "\uFEFF" + lines.join("\r\n");
}
