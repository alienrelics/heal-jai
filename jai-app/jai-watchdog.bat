@echo off
rem ฮีลใจ watchdog — ensures the Jai server is running. Idempotent: starts it only if port 7333 is not listening.
rem Run at logon and on a repeating schedule so the server self-heals after a crash or reboot.
cd /d "%~dp0"
powershell -NoProfile -WindowStyle Hidden -Command "$c=New-Object Net.Sockets.TcpClient; try{$c.Connect('127.0.0.1',7333);$c.Close()}catch{Start-Process node -ArgumentList 'server.mjs' -WindowStyle Hidden -WorkingDirectory '%~dp0'}"
exit
