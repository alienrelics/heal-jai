' Silent launcher for jai-watchdog.bat — runs the watchdog with no visible window.
' Window style 0 = hidden, second arg True = wait for completion.
Dim sh, here
Set sh = CreateObject("WScript.Shell")
here = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
sh.CurrentDirectory = here
sh.Run "cmd /c """ & here & "jai-watchdog.bat""", 0, True
