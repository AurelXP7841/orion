@echo off
cd /d "%~dp0"
set PARALLEL=1
set "PATH=%PATH%;%USERPROFILE%\.lmstudio\bin;%ProgramFiles%\Tailscale;%ProgramFiles%\nodejs"

where lms >nul 2>&1 || (echo Ouvrez LM Studio une fois, puis relancez. & pause & exit /b 1)
where node >nul 2>&1 || winget install -e --id OpenJS.NodeJS.LTS
where tailscale >nul 2>&1 || winget install -e --id Tailscale.Tailscale
where node >nul 2>&1 || (echo Fermez cette fenetre et relancez le fichier. & pause & exit /b 1)

echo --- Voix ---
where python >nul 2>&1 || winget install -e --id Python.Python.3.12
python -c "import edge_tts" >nul 2>&1 || python -m pip install edge-tts
python -c "import edge_tts" >nul 2>&1 || echo Voix indisponible : installez Python puis relancez. Le reste fonctionne.

echo --- Modele ---
lms server start --port 1234
rem Cherche le nom exact du Qwen 3.5 9B Uncensored deja telecharge : aucune liste a choisir
set "NAME="
for /f "usebackq delims=" %%m in (`powershell -NoProfile -Command "(lms ls --json | ConvertFrom-Json) | Where-Object { ($_.modelKey + ' ' + $_.path) -match 'qwen3\.5-9b-uncensored-hauhaucs-aggressive' } | Select-Object -First 1 -ExpandProperty modelKey"`) do set "NAME=%%m"
if not defined NAME (echo Modele Uncensored introuvable. Telechargez-le dans LM Studio puis relancez. & pause & exit /b 1)
lms ps | findstr /i /c:"orion" >nul || lms load "%NAME%" --identifier orion --context-length 16384 --gpu max --yes
lms ps | findstr /i /c:"orion" >nul || (echo Le modele n'a pas pu etre charge. & pause & exit /b 1)
lms ps | findstr /i /c:"uncensored" >nul || (echo Un autre modele utilise deja le nom orion. Ejectez-le dans LM Studio puis relancez. & pause & exit /b 1)

echo --- Tailscale : ouvrez le lien affiche pour lier votre compte ---
tailscale up || (echo Connexion impossible. & pause & exit /b 1)
tailscale funnel --bg 8787 || (echo Activez Funnel avec le lien affiche, puis relancez. & pause & exit /b 1)

if not exist cle.txt powershell -NoProfile -Command "$b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Set-Content -Encoding ascii cle.txt (-join($b|ForEach-Object{$_.ToString('x2')}))"
powershell -NoProfile -Command "$u='https://'+(tailscale status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.'); Write-Host ''; Write-Host ('ORION_URL = '+$u) -ForegroundColor Yellow; Write-Host ('ORION_KEY = '+(Get-Content cle.txt)) -ForegroundColor Yellow"
echo Copiez ces deux valeurs dans GitHub. Ne les publiez nulle part ailleurs.
node server.js
pause
