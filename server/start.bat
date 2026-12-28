@echo off
cd /d "%~dp0"
set PARALLEL=1
set MODEL=qwen/qwen3.5-9b
set "PATH=%PATH%;%USERPROFILE%\.lmstudio\bin;%ProgramFiles%\Tailscale;%ProgramFiles%\nodejs"

where lms >nul 2>&1 || (echo Ouvrez LM Studio une fois, puis relancez. & pause & exit /b 1)
where node >nul 2>&1 || winget install -e --id OpenJS.NodeJS.LTS
where tailscale >nul 2>&1 || winget install -e --id Tailscale.Tailscale
where node >nul 2>&1 || (echo Fermez cette fenetre et relancez le fichier. & pause & exit /b 1)

echo --- Modele ---
lms ls | findstr /i "qwen3.5-9b" >nul || lms get %MODEL% --yes
lms server start --port 1234
lms ps | findstr /i /c:"orion" >nul || lms load %MODEL% --identifier orion --context-length 16384 --gpu max --yes
lms ps | findstr /i /c:"orion" >nul || (echo Le modele n'a pas pu etre charge. & pause & exit /b 1)

echo --- Tailscale : ouvrez le lien affiche pour lier votre compte ---
tailscale up || (echo Connexion impossible. & pause & exit /b 1)
tailscale funnel --bg 8787 || (echo Activez Funnel avec le lien affiche, puis relancez. & pause & exit /b 1)

if not exist cle.txt powershell -NoProfile -Command "$b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Set-Content -Encoding ascii cle.txt (-join($b|ForEach-Object{$_.ToString('x2')}))"
powershell -NoProfile -Command "$u='https://'+(tailscale status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.'); Write-Host ''; Write-Host ('ORION_URL = '+$u) -ForegroundColor Yellow; Write-Host ('ORION_KEY = '+(Get-Content cle.txt)) -ForegroundColor Yellow"
echo Copiez ces deux valeurs dans GitHub. Ne les publiez nulle part ailleurs.
node server.js
pause
