@echo off
rem ฮีลใจ launcher — starts the local Jai server (Max-plan backed) and opens a clean app window.
cd /d "%~dp0"

rem Start the server only if port 7333 isn't already listening.
powershell -NoProfile -Command "$c=New-Object Net.Sockets.TcpClient; try{$c.Connect('127.0.0.1',7333);$c.Close()}catch{Start-Process node -ArgumentList 'server.mjs' -WindowStyle Hidden -WorkingDirectory '%~dp0'}"

rem Wait (up to ~12s) until the server accepts connections.
powershell -NoProfile -Command "foreach($i in 1..48){$c=New-Object Net.Sockets.TcpClient; try{$c.Connect('127.0.0.1',7333);$c.Close();break}catch{Start-Sleep -Milliseconds 250}}"

rem Open the warm chat window. Prefer Edge app-mode (frameless); fall back to default browser.
start "" msedge --app=http://127.0.0.1:7333 --window-size=470,800 --window-position=160,60 2>nul
if errorlevel 1 start "" http://127.0.0.1:7333
exit
