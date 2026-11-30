@echo off
REM ============================================
REM  INVENITY one-click updater
REM  1. Pulls the latest code from GitHub
REM  2. Extracts the artwork zip if needed
REM  3. Installs any new packages
REM  4. Starts the dev server (http://localhost:8080)
REM  Just double-click this file.
REM ============================================
cd /d "%~dp0"

echo.
echo [1/4] Pulling latest code from GitHub...
git fetch --all --prune
git merge origin/icon-animation --no-edit
if errorlevel 1 (
  echo.
  echo   Merge failed. If git says "commit your changes", close this window,
  echo   run:  git stash   then double-click this file again.
  pause
  exit /b 1
)

echo.
echo [2/4] Checking artwork file...
if exist "public\invenity-bulb.png" (
  echo   Artwork already in place.
) else (
  if exist "%USERPROFILE%\Downloads\invenity-bulb.zip" (
    echo   Extracting invenity-bulb.png from Downloads\invenity-bulb.zip ...
    powershell -NoProfile -Command "Expand-Archive -Force '$env:USERPROFILE\Downloads\invenity-bulb.zip' 'public'"
    if exist "public\invenity-bulb.png" (
      echo   Artwork installed.
    ) else (
      echo   Could not find invenity-bulb.png inside the zip - artwork will be hidden.
    )
  ) else if exist "invenity-bulb.zip" (
    echo   Extracting invenity-bulb.zip from repo folder ...
    powershell -NoProfile -Command "Expand-Archive -Force 'invenity-bulb.zip' 'public'"
  ) else (
    echo   invenity-bulb.zip not found ^(Downloads folder^) - artwork will be hidden
    echo   until you download that zip and double-click this file again.
  )
)

echo.
echo [3/4] Installing packages if package.json changed...
git diff --quiet HEAD origin/icon-animation -- package.json
if errorlevel 1 (
  npm install
) else (
  echo   No dependency changes, skipping npm install.
)

echo.
echo [4/4] Starting the dev server at http://localhost:8080 ...
echo   (Close this window or press Ctrl+C to stop the site)
npm run dev
pause
