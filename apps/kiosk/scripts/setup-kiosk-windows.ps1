<#
.SYNOPSIS
  PrintMart Kiosk Balanced Windows Setup Script
  - Auto-connects Wi-Fi (optional prompt) & disables Wi-Fi power saving
  - Auto-launches PrintMart Kiosk.exe via Task Scheduler (keeps explorer.exe intact!)
  - Suppresses Windows Update popups/reboots, toasts, tips, Edge/OneDrive popups, AutoPlay, Sticky Keys
  - Disables Sleep / Hibernate / Display turn-off
  - Keeps Windows Defender & Task Manager enabled for maintenance
#>

# Auto-elevate to Administrator (triggers Windows UAC Yes/No prompt)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList @(
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-File", "`"$PSCommandPath`""
    )
    exit
}

$ErrorActionPreference = "Continue"
Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "   PrintMart Kiosk - Balanced Windows Setup" -ForegroundColor Green
Write-Host "   (Explorer stays intact, auto-start + lockdown)" -ForegroundColor DarkGreen
Write-Host "=====================================================" -ForegroundColor Green
Write-Host ""

# 1. Optional Wi-Fi Auto-Connect Profile
$wifiSsid = Read-Host "Enter Wi-Fi SSID for auto-connect (or press Enter to skip)"
if (-not [string]::IsNullOrWhiteSpace($wifiSsid)) {
    $wifiPassSecure = Read-Host "Enter Wi-Fi Password for '$wifiSsid' (leave empty if profile already saved)" -AsSecureString
    $wifiPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($wifiPassSecure)
    )

    if (-not [string]::IsNullOrWhiteSpace($wifiPass)) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($wifiSsid)
        $hexSsid = ($bytes | ForEach-Object { $_.ToString("X2") }) -join ""
        $xmlSsid = [System.Security.SecurityElement]::Escape($wifiSsid)
        $xmlPass = [System.Security.SecurityElement]::Escape($wifiPass)

        $xml = @"
<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
  <name>$xmlSsid</name>
  <SSIDConfig>
    <SSID>
      <hex>$hexSsid</hex>
      <name>$xmlSsid</name>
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
        <keyMaterial>$xmlPass</keyMaterial>
      </sharedKey>
    </security>
  </MSM>
</WLANProfile>
"@
        $tmpXml = Join-Path $env:TEMP "printmart-wifi-$([guid]::NewGuid().ToString('N')).xml"
        try {
            Set-Content -Path $tmpXml -Value $xml -Encoding UTF8
            netsh wlan add profile filename="$tmpXml" user=all | Out-Host
            netsh wlan set profileparameter name="$wifiSsid" connectionmode=auto | Out-Host
            netsh wlan connect name="$wifiSsid" | Out-Host
            Write-Host "[OK] Wi-Fi profile '$wifiSsid' configured for auto-connect." -ForegroundColor Green
        } finally {
            Remove-Item -Path $tmpXml -Force -ErrorAction SilentlyContinue
        }
    } else {
        netsh wlan set profileparameter name="$wifiSsid" connectionmode=auto | Out-Host
        Write-Host "[OK] Existing Wi-Fi profile '$wifiSsid' set to auto-connect." -ForegroundColor Green
    }

    # Disable Wi-Fi adapter power saving
    Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match "Wi-Fi|Wireless|802\.11" } | ForEach-Object {
        Disable-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue
        Write-Host "[OK] Disabled power saving on Wi-Fi adapter: $($_.Name)" -ForegroundColor Green
    }
}

# 2. Task Scheduler Auto-Run (with auto-restart on crash, NO explorer replacement)
$defaultExe = Join-Path $PSScriptRoot "..\release\win-unpacked\PrintmartKiosk.exe"
if (-not (Test-Path $defaultExe)) {
    $defaultExe = ""
}
$promptExe = if ($defaultExe) { "Path to PrintmartKiosk.exe [Enter = $defaultExe]" } else { "Full path to PrintmartKiosk.exe (or Enter to skip)" }
$inputExe = Read-Host $promptExe
$exePath = if ([string]::IsNullOrWhiteSpace($inputExe)) { $defaultExe } else { $inputExe.Trim('"') }

if (-not [string]::IsNullOrWhiteSpace($exePath) -and (Test-Path $exePath)) {
    $taskName = "PrintMartKioskAutoStart"
    $workingDir = Split-Path -Parent $exePath
    $action = New-ScheduledTaskAction -Execute $exePath -WorkingDirectory $workingDir
    $trigger = New-ScheduledTaskTrigger -AtLogOn
    $settings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -RestartCount 999 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -MultipleInstances IgnoreNew
    $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
    Write-Host "[OK] Registered Task Scheduler logon auto-start: $taskName -> $exePath" -ForegroundColor Green
} else {
    Write-Host "[SKIP] Skipped Task Scheduler auto-start (no valid EXE path)." -ForegroundColor Yellow
}

# Helper for registry values
function Set-RegVal {
    param([string]$Path, [string]$Name, $Value, [string]$Type = "DWord")
    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
}

# 3. Disable Windows Update Automatic Popups & Forced Reboots (Balanced)
$wuPath = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU"
Set-RegVal $wuPath "NoAutoUpdate" 1
Set-RegVal $wuPath "AUOptions" 2
Set-RegVal $wuPath "NoAutoRebootWithLoggedOnUsers" 1
$uxPath = "HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings"
Set-RegVal $uxPath "FlightSettingsMaxPauseDays" 365
Set-RegVal "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate" "SetDisableUXWUAccess" 1
Write-Host "[OK] Suppressed Windows Update popups and forced reboots." -ForegroundColor Green

# 4. Disable Toast Notifications, Tips, Welcome Experience, Action Center banners
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\PushNotifications" "ToastEnabled" 0
Set-RegVal "HKCU:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\PushNotifications" "NoToastApplicationNotification" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Notifications\Settings" "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" 0
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SubscribedContent-310093Enabled" 0
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SubscribedContent-338389Enabled" 0
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SoftLandingEnabled" 0
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\UserProfileEngagement" "ScoobeSystemSettingEnabled" 0
Write-Host "[OK] Disabled Windows toast notifications, tips, and welcome popups." -ForegroundColor Green

# 5. Disable AutoPlay (USB insert popup), Sticky/Filter/Toggle Keys popups
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\AutoplayHandlers" "DisableAutoplay" 1
Set-RegVal "HKCU:\Control Panel\Accessibility\StickyKeys" "Flags" "506" "String"
Set-RegVal "HKCU:\Control Panel\Accessibility\Keyboard Response" "Flags" "122" "String"
Set-RegVal "HKCU:\Control Panel\Accessibility\ToggleKeys" "Flags" "58" "String"
Write-Host "[OK] Disabled AutoPlay and Sticky/Filter/Toggle Keys popups." -ForegroundColor Green

# 6. Disable Edge Startup Boost / Background Mode & OneDrive Auto-Run
Set-RegVal "HKLM:\SOFTWARE\Policies\Microsoft\Edge" "StartupBoostEnabled" 0
Set-RegVal "HKLM:\SOFTWARE\Policies\Microsoft\Edge" "BackgroundModeEnabled" 0
Remove-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run" -Name "OneDrive" -ErrorAction SilentlyContinue
Write-Host "[OK] Disabled Edge background launch and OneDrive auto-run." -ForegroundColor Green

# 7. Disable Sleep, Hibernate, and Screen Turn-Off
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change standby-timeout-dc 0 | Out-Null
powercfg /change monitor-timeout-ac 0 | Out-Null
powercfg /change monitor-timeout-dc 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
powercfg /hibernate off | Out-Null
Set-RegVal "HKCU:\Control Panel\Desktop" "ScreenSaveActive" "0" "String"
Write-Host "[OK] Disabled Sleep, Hibernate, Monitor Timeout, and Screen Saver." -ForegroundColor Green

# 8. Optional Reminder: Auto-Logon
Write-Host ""
Write-Host "Setup Complete! (Windows Defender & Task Manager remain enabled.)" -ForegroundColor Green
Write-Host "Optional: Run 'netplwiz' or Sysinternals Autologon if you want Windows to sign in automatically at boot." -ForegroundColor Cyan
Write-Host "To undo these changes anytime, run: restore-windows.ps1" -ForegroundColor Cyan
Write-Host ""
