<#
.SYNOPSIS
  PrintMart Kiosk - Complete Windows Restore Script
  Reverts EVERY change made by setup-kiosk-windows.ps1 back to normal Windows defaults.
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
Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host "   PrintMart Kiosk - Restoring Windows to Normal" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host ""

function Set-RegVal {
    param([string]$Path, [string]$Name, $Value, [string]$Type = "DWord")
    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
}

# 1. Remove Task Scheduler auto-start task
Unregister-ScheduledTask -TaskName "PrintMartKioskAutoStart" -Confirm:$false -ErrorAction SilentlyContinue
Write-Host "[OK] Removed Task Scheduler task: PrintMartKioskAutoStart" -ForegroundColor Green

# 2. Restore Wi-Fi adapter power management
Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match "Wi-Fi|Wireless|802\.11" } | ForEach-Object {
    Enable-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue
    Write-Host "[OK] Restored power management on Wi-Fi adapter: $($_.Name)" -ForegroundColor Green
}

# 3. Re-enable Windows Update defaults
$wuPath = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU"
Remove-ItemProperty -Path $wuPath -Name "NoAutoUpdate","AUOptions","NoAutoRebootWithLoggedOnUsers" -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate" -Name "SetDisableUXWUAccess" -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" -Name "FlightSettingsMaxPauseDays" -ErrorAction SilentlyContinue
Write-Host "[OK] Restored Windows Update policy defaults." -ForegroundColor Green

# 4. Re-enable Toast Notifications, Sounds, Tips, Welcome Screen & AutoPlay
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\PushNotifications" "ToastEnabled" 1
Remove-ItemProperty -Path "HKCU:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\PushNotifications" -Name "NoToastApplicationNotification" -ErrorAction SilentlyContinue
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Notifications\Settings" "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SubscribedContent-310093Enabled" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SubscribedContent-338389Enabled" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\ContentDeliveryManager" "SoftLandingEnabled" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\UserProfileEngagement" "ScoobeSystemSettingEnabled" 1
Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\AutoplayHandlers" "DisableAutoplay" 0
Write-Host "[OK] Restored notifications, sounds, tips, welcome screen, and AutoPlay." -ForegroundColor Green

# 5. Restore Sticky Keys, Filter Keys, and Toggle Keys defaults
Set-RegVal "HKCU:\Control Panel\Accessibility\StickyKeys" "Flags" "510" "String"
Set-RegVal "HKCU:\Control Panel\Accessibility\Keyboard Response" "Flags" "126" "String"
Set-RegVal "HKCU:\Control Panel\Accessibility\ToggleKeys" "Flags" "62" "String"
Write-Host "[OK] Restored accessibility key popup defaults." -ForegroundColor Green

# 6. Restore Edge defaults & OneDrive auto-start (if installed)
Remove-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Edge" -Name "StartupBoostEnabled","BackgroundModeEnabled" -ErrorAction SilentlyContinue
$oneDriveExe = Join-Path $env:LOCALAPPDATA "Microsoft\OneDrive\OneDrive.exe"
if (Test-Path $oneDriveExe) {
    Set-RegVal "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run" "OneDrive" "`"$oneDriveExe`" /background" "String"
    Write-Host "[OK] Restored OneDrive auto-start." -ForegroundColor Green
}
Write-Host "[OK] Restored Microsoft Edge policy defaults." -ForegroundColor Green

# 7. Restore Sleep, Hibernate, Monitor Timeout & Screen Saver
powercfg /change standby-timeout-ac 30 | Out-Null
powercfg /change standby-timeout-dc 15 | Out-Null
powercfg /change monitor-timeout-ac 15 | Out-Null
powercfg /change monitor-timeout-dc 10 | Out-Null
powercfg /change hibernate-timeout-ac 180 | Out-Null
powercfg /hibernate on | Out-Null
Set-RegVal "HKCU:\Control Panel\Desktop" "ScreenSaveActive" "1" "String"
Write-Host "[OK] Restored power, sleep, hibernate, and screen saver settings." -ForegroundColor Green

Write-Host ""
Write-Host "Restore Complete! Please restart Windows to apply all defaults." -ForegroundColor Green
Write-Host ""
Read-Host "Press Enter to close this window"
