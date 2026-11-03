@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem This installer does not invoke PowerShell.
for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
set "RUNTIME_ROOT=%PROJECT_ROOT%\runtime"
set "STAGING=%RUNTIME_ROOT%\.install-node"
set "DESTINATION=%RUNTIME_ROOT%\node"
set "OWNS_STAGING="
set "NODE_VERSION="
set /p NODE_VERSION=<"%PROJECT_ROOT%\.node-version"
set NODE_VERSION| "%SystemRoot%\System32\findstr.exe" /r /x "NODE_VERSION=[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*" >nul
if errorlevel 1 goto invalid_version
set "CPU=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "CPU=%PROCESSOR_ARCHITEW6432%"
set "ARCHITECTURE="
if /i "%CPU%"=="AMD64" set "ARCHITECTURE=x64"
if /i "%CPU%"=="ARM64" set "ARCHITECTURE=arm64"
if not defined ARCHITECTURE goto unsupported
for %%T in (curl.exe certutil.exe tar.exe) do if not exist "%SystemRoot%\System32\%%T" (
    echo Required Windows tool is missing: %%T 1>&2
    exit /b 1
)
if exist "%DESTINATION%" (
    echo runtime/node already exists. Move it elsewhere before reinstalling. 1>&2
    exit /b 1
)
if not exist "%RUNTIME_ROOT%" mkdir "%RUNTIME_ROOT%"
mkdir "%STAGING%" 2>nul
if errorlevel 1 (
    echo Cannot create runtime/.install-node. Check permissions or another installation. 1>&2
    exit /b 1
)
set "OWNS_STAGING=1"
set "ARCHIVE_NAME=node-v%NODE_VERSION%-win-%ARCHITECTURE%.zip"
set "BASE_URL=https://nodejs.org/download/release/v%NODE_VERSION%"
echo Downloading Node.js v%NODE_VERSION% ^(Windows %ARCHITECTURE%^) ...
"%SystemRoot%\System32\curl.exe" --fail --location --proto =https --proto-redir =https --connect-timeout 30 --max-time 600 --output "%STAGING%\SHASUMS256.txt" "%BASE_URL%/SHASUMS256.txt"
if errorlevel 1 goto failed
set "EXPECTED_HASH="
for /f "usebackq tokens=1,2" %%H in ("%STAGING%\SHASUMS256.txt") do if "%%I"=="%ARCHIVE_NAME%" set "EXPECTED_HASH=%%H"
if not defined EXPECTED_HASH goto failed
"%SystemRoot%\System32\curl.exe" --fail --location --proto =https --proto-redir =https --connect-timeout 30 --max-time 600 --output "%STAGING%\%ARCHIVE_NAME%" "%BASE_URL%/%ARCHIVE_NAME%"
if errorlevel 1 goto failed
"%SystemRoot%\System32\certutil.exe" -hashfile "%STAGING%\%ARCHIVE_NAME%" SHA256 >"%STAGING%\hash.txt"
if errorlevel 1 goto failed
"%SystemRoot%\System32\findstr.exe" /i /x /c:"%EXPECTED_HASH%" "%STAGING%\hash.txt" >nul
if errorlevel 1 (
    echo SHA-256 verification failed. 1>&2
    goto failed
)
"%SystemRoot%\System32\tar.exe" -xf "%STAGING%\%ARCHIVE_NAME%" -C "%STAGING%"
if errorlevel 1 goto failed
"%STAGING%\node-v%NODE_VERSION%-win-%ARCHITECTURE%\node.exe" --version >"%STAGING%\version.txt"
if errorlevel 1 goto failed
"%SystemRoot%\System32\findstr.exe" /x /l /c:"v%NODE_VERSION%" "%STAGING%\version.txt" >nul
if errorlevel 1 goto failed
move "%STAGING%\node-v%NODE_VERSION%-win-%ARCHITECTURE%" "%DESTINATION%" >nul
if errorlevel 1 goto failed
call :cleanup
if errorlevel 1 exit /b 1
echo Installed Node.js v%NODE_VERSION% at %DESTINATION%
exit /b 0

:invalid_version
echo Invalid or missing .node-version. 1>&2
exit /b 1

:unsupported
echo Unsupported Windows architecture: %CPU% 1>&2
exit /b 1

:failed
echo Runtime installation failed. 1>&2
call :cleanup
exit /b 1

:cleanup
if not defined OWNS_STAGING exit /b 0
rem Canonicalize and check the exact project-local target before recursive deletion.
for %%I in ("%STAGING%") do set "CLEANUP_TARGET=%%~fI"
if /i not "%CLEANUP_TARGET%"=="%PROJECT_ROOT%\runtime\.install-node" exit /b 1
rmdir /s /q "%CLEANUP_TARGET%"
if exist "%CLEANUP_TARGET%" exit /b 1
exit /b 0