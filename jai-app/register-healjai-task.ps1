# Registers the HealJaiServer scheduled task (needs elevation).
# Trigger: at logon + repeat every 5 min => starts at reboot/login and self-heals after a crash.
# Resolves to jai-watchdog.bat sitting next to this script — portable, no hardcoded path.
$bat = Join-Path $PSScriptRoot 'jai-watchdog.bat'
$action  = New-ScheduledTaskAction -Execute $bat
$trigger = New-ScheduledTaskTrigger -AtLogOn
$trigger.Repetition = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)).Repetition
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)
$user = "$env:USERDOMAIN\$env:USERNAME"
Register-ScheduledTask -TaskName 'HealJaiServer' -Action $action -Trigger $trigger -Settings $settings -User $user -RunLevel Limited -Description 'Keeps the Heal Jai (Jai) server online: starts at logon and self-heals every 5 min.' -Force | Out-Null
Write-Output 'HealJaiServer task registered OK.'
Start-Sleep -Seconds 1
