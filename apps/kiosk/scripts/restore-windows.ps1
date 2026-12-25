#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Reverts changes made by setup-kiosk-windows.ps1 back to normal Windows defaults.
#>

$ErrorActionPreference = "Continue"
Write-Host ""
Write-Host "Restoring Windows settings from PrintMart Kiosk lockdown..." -ForegroundColor Yellow

# 1. Remove Task Scheduler auto-start task
Unregister-ScheduledTask -TaskName "PrintMartKioskAutoStart" -Confirm:$false -ErrorAction SilentlyContinue
Write-Host "[OK] Removed Task Scheduler task: PrintMartKioskAutoStart" -ForegroundColor Green

# 2. Re-enable Windows Update defaults
$wuPath = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU"
Remove-ItemProperty -Path $wuPath -Name "NoAutoUpdate","AUOptions","NoAutoRebootWithLoggedOnUsers" -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate" -Name "SetDisableUXWUAccess" -ErrorAction SilentlyContinue
Write-Host "[OK] Restored Windows Update policy defaults." -ForegroundColor Green

# 3. Re-enable Toast Notifications & Tips
New-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\PushNotifications" -Name "ToastEnabled" -Value 1 -PropertyType DWord -Force | Out-Null
Remove-ItemProperty -Path "HKCU:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\PushNotifications" -Name "NoToastApplicationNotification" -ErrorAction SilentlyContinue
New-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Notifications\Settings" -Name "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\AutoplayHandlers" -Name "DisableAutoplay" -Value 0 -PropertyType DWord -Force | Out-Null
Write-Host "[OK] Restored notifications and AutoPlay." -ForegroundColor Green

# 4. Restore Sticky/Filter/Toggle Keys flags
New-ItemProperty -Path "HKCU:\Control Panel\Accessibility\StickyKeys" -Name "Flags" -Value "510" -PropertyType String -Force | Out-Null
New-ItemProperty -Path "HKCU:\Control Panel\Accessibility\Keyboard Response" -Name "Flags" -Value "126" -PropertyType String -Force | Out-Null
New-ItemProperty -Path "HKCU:\Control Panel\Accessibility\ToggleKeys" -Name "Flags" -Value "62" -PropertyType String -Force | Out-Null

# 5. Restore Edge defaults
Remove-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Edge" -Name "StartupBoostEnabled","BackgroundModeEnabled" -ErrorAction SilentlyContinue

# 6. Restore reasonable power timeouts
powercfg /change standby-timeout-ac 30 | Out-Null
powercfg /change monitor-timeout-ac 15 | Out-Null
powercfg /hibernate on | Out-Null

Write-Host "[OK] Windows settings restored. Reboot recommended." -ForegroundColor Green
Write-Host ""
