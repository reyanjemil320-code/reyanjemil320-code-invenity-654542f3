@echo off
REM ============================================
REM  INVENITY - one-click Turso migration (Windows)
REM
REM  Copies every table + row from the OLD deployment
REM  database (URL starts with dpl-) into your
REM  PERMANENT Turso database. Safe to re-run.
REM
REM  HOW TO USE:
REM   1. Put this file in your repo folder
REM      (the same folder as update.bat).
REM   2. Edit the four CHANGE-ME values below.
REM      - Turso console: https://app.turso.io
REM      - SOURCE = the OLD deployment database. In the
REM        Turso console, open your org's database list:
REM        it is a database whose URL starts with
REM        libsql://dpl-... (there may be several - use
REM        the one with the newest "Last update" time,
REM        or run this file once for each dpl- database;
REM        it merges safely). Open it - Tokens - Create
REM        token, and copy the URL and the token.
REM        NOTE: do NOT copy the SOURCE URL from Vercel
REM        environment variables - TURSO_DATABASE_URL
REM        there now points at your PERMANENT database.
REM      - TARGET = your permanent database. Open it
REM        - Tokens - Create token. Copy its URL too.
REM   3. Double-click this file.
REM ============================================
cd /d "%~dp0"

REM ============ EDIT THESE 4 LINES ============
set "SOURCE_DB_URL=libsql://dpl-CHANGE-ME.turso.io"
set "SOURCE_DB_TOKEN=CHANGE-ME-old-database-token"
set "TARGET_DB_URL=libsql://CHANGE-ME-your-db-your-org.turso.io"
set "TARGET_DB_TOKEN=CHANGE-ME-your-token"
REM ============================================

echo.
echo [1/4] Checking your values...

if "%SOURCE_DB_URL%"=="libsql://dpl-CHANGE-ME.turso.io" goto notfilled
if "%SOURCE_DB_TOKEN%"=="CHANGE-ME-old-database-token" goto notfilled
if "%TARGET_DB_URL%"=="libsql://CHANGE-ME-your-db-your-org.turso.io" goto notfilled
if "%TARGET_DB_TOKEN%"=="CHANGE-ME-your-token" goto notfilled

echo %TARGET_DB_URL% | findstr /C:"dpl-" >nul
if not errorlevel 1 (
  echo   ERROR: TARGET_DB_URL starts with dpl- . That is the OLD deployment
  echo   database. TARGET must be your PERMANENT database, not the dpl one.
  pause
  exit /b 1
)
if /I "%SOURCE_DB_URL%"=="%TARGET_DB_URL%" (
  echo   ERROR: SOURCE and TARGET are the same database - there is nothing
  echo   to migrate. SOURCE must be the OLD dpl- database: in the Turso
  echo   console ^(app.turso.io^) open your org's database list and pick the
  echo   one whose URL starts with libsql://dpl- . It is NOT in Vercel's
  echo   environment variables any more - TURSO_DATABASE_URL there now
  echo   points at your permanent database.
  pause
  exit /b 1
)
echo   Values filled in.

echo.
echo [2/4] Checking node and the migration script...
where node >nul 2>nul
if errorlevel 1 (
  echo   ERROR: node not found. Install Node.js from https://nodejs.org
  echo   then double-click this file again.
  pause
  exit /b 1
)
if not exist "scripts\migrate-turso.mjs" (
  echo   scripts\migrate-turso.mjs missing - fetching it from GitHub main...
  git fetch origin main
  git show origin/main:scripts/migrate-turso.mjs > "scripts\migrate-turso.mjs"
)
if not exist "scripts\migrate-turso.mjs" (
  echo   ERROR: could not get scripts\migrate-turso.mjs.
  echo   Run update.bat once, or download that file from GitHub into
  echo   the scripts folder, then try again.
  pause
  exit /b 1
)
echo   node OK, scripts\migrate-turso.mjs OK.

echo.
echo [3/4] Checking packages...
if not exist "node_modules\@libsql\client" (
  echo   Installing packages - this can take a minute...
  call npm install
)

echo.
echo [4/4] Running the migration...
echo   Source: %SOURCE_DB_URL%
echo   Target: %TARGET_DB_URL%
echo.
node scripts\migrate-turso.mjs
if errorlevel 1 (
  echo.
  echo   Migration FAILED. Copy this whole window and paste it back to me,
  echo   and I will tell you exactly what went wrong.
  pause
  exit /b 1
)
echo.
echo SUCCESS. The old data is now merged into your permanent database.
echo   1. Refresh the site with Ctrl+F5 - Leaderboard / Browse / Feed
echo      will show every inventor again.
echo   2. More dpl- databases in the Turso console? Fill in the next one
echo      and run this file again - merging is safe.
echo   3. If https://YOUR-SITE.vercel.app/api/health does not yet say
echo      "scope": "permanent", finish the Vercel steps in DB-FIX.md:
echo      disconnect database-violet-door, set TURSO_DATABASE_URL /
echo      TURSO_AUTH_TOKEN to this TARGET, then redeploy.
echo.
pause
exit /b 0

:notfilled
echo   ERROR: the four "set" lines at the top of this file still contain
echo   CHANGE-ME placeholders. Open this file in Notepad, fill in the four
echo   values, save it, then double-click it again.
echo.
pause
exit /b 1
