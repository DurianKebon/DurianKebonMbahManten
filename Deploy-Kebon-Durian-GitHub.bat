@echo off
setlocal enabledelayedexpansion
title Kebon Durian Mbah Manten - GitHub OAuth & Deploy Launcher
color 0A

cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Git belum terpasang di laptop ini.
    echo Silakan install Git dari https://git-scm.com/downloads lalu jalankan ulang.
    pause
    exit /b 1
)

:LOAD_CONFIG
set "GH_USER="
set "GH_EMAIL="
set "GH_REPO="
set "REMOTE_URL="
if exist ".git" (
    for /f "delims=" %%i in ('git config --local user.name 2^>nul') do set "GH_USER=%%i"
    for /f "delims=" %%i in ('git config --local user.email 2^>nul') do set "GH_EMAIL=%%i"
    for /f "delims=" %%i in ('git config --local mbahmanten.repo 2^>nul') do set "GH_REPO=%%i"
    for /f "delims=" %%i in ('git remote get-url origin 2^>nul') do set "REMOTE_URL=%%i"
)

:MENU
cls
echo ============================================================================
echo   KEBON DURIAN MBAH MANTEN - GITHUB OAUTH ^& DEPLOY CENTER
echo   Folder : %CD%
echo ============================================================================
if defined GH_USER (
    echo   Akun Lokal : !GH_USER! ^(!GH_EMAIL!^)
    echo   Repository : https://github.com/!GH_USER!/!GH_REPO!
) else (
    echo   Status     : Belum terhubung ke GitHub Durian ^(Pilih menu 1 dulu^)
)
echo ============================================================================
echo.
echo   [1] LOGIN OAUTH KE GITHUB DULU ^(Setup Akun ^& Login Browser^)
echo   [2] DEPLOY / PUSH WEBSITE KE GITHUB PAGES
echo   [3] BUKA PENGATURAN GITHUB PAGES DI BROWSER
echo   [4] PREVIEW WEBSITE LOKAL DI BROWSER
echo   [5] GANTI AKUN / RESET LOGIN OAUTH KHUSUS FOLDER INI
echo   [0] KELUAR
echo.
set /p PILIH="Pilih menu (0-5): "

if "%PILIH%"=="1" goto LOGIN_OAUTH
if "%PILIH%"=="2" goto DEPLOY_NOW
if "%PILIH%"=="3" goto OPEN_PAGES
if "%PILIH%"=="4" goto PREVIEW_LOCAL
if "%PILIH%"=="5" goto RESET_OAUTH
if "%PILIH%"=="0" exit /b 0
goto MENU

:LOGIN_OAUTH
cls
echo ============================================================================
echo   STEP 1: LOGIN OAUTH KE GITHUB (KHUSUS AKUN DURIAN MBAH MANTEN)
echo ============================================================================
echo.
if not exist ".git" (
    git init -b main >nul
)

if not defined GH_USER (
    echo Masukkan data akun GitHub KHUSUS Kebon Durian Mbah Manten:
    set /p GH_USER="  - Username GitHub (contoh: kebondurianmbahmanten): "
    set /p GH_EMAIL="  - Email GitHub khusus durian: "
    set /p GH_REPO="  - Nama Repository baru di GitHub (contoh: kebon-durian-mbah-manten): "

    if "!GH_USER!"=="" (
        echo [ERROR] Username tidak boleh kosong.
        pause
        goto LOAD_CONFIG
    )
    if "!GH_EMAIL!"=="" (
        echo [ERROR] Email tidak boleh kosong.
        pause
        goto LOAD_CONFIG
    )
    if "!GH_REPO!"=="" set "GH_REPO=kebon-durian-mbah-manten"

    git config --local user.name "!GH_USER!"
    git config --local user.email "!GH_EMAIL!"
    git config --local mbahmanten.repo "!GH_REPO!"
    git config --local credential.helper manager
    git config --local credential.useHttpPath true
    git config --local credential.interactive always

    set "REMOTE_URL=https://!GH_USER!@github.com/!GH_USER!/!GH_REPO!.git"
    git remote remove origin >nul 2>nul
    git remote add origin "!REMOTE_URL!"
)

echo.
echo Membuka jendela Login OAuth GitHub...
echo - Pilih "Sign in with your browser"
echo - Pastikan login memakai akun email KHUSUS DURIAN (bukan Sindu Corp)
echo.

git credential-manager github login >nul 2>nul
if errorlevel 1 (
    (
        echo protocol=https
        echo host=github.com
        echo username=!GH_USER!
        echo path=!GH_USER!/!GH_REPO!.git
        echo.
    ) | git credential fill >nul
)

echo.
echo Memverifikasi koneksi ke https://github.com/!GH_USER!/!GH_REPO!.git ...
git ls-remote origin >nul 2>nul
if errorlevel 1 (
    echo.
    echo [INFO] Sesi OAuth sudah dipicu, namun repo "https://github.com/!GH_USER!/!GH_REPO!"
    echo        belum ditemukan atau belum dibuat.
    echo        Pastikan Anda sudah membuat repo kosong bernama "!GH_REPO!" di GitHub,
    echo        lalu lanjut pilih menu [2] untuk Deploy!
) else (
    echo.
    echo [SUKSES] Login OAuth GitHub BERHASIL ^& Repository terhubung!
    echo          Sekarang Anda bisa pilih menu [2] untuk langsung Deploy Website.
)
echo.
pause
goto LOAD_CONFIG

:DEPLOY_NOW
cls
echo ============================================================================
echo   STEP 2: DEPLOY / PUSH WEBSITE KE GITHUB PAGES
echo ============================================================================
echo.
if not defined GH_USER (
    echo [PERHATIAN] Anda belum login OAuth GitHub.
    echo             Silakan pilih menu [1] Login OAuth ke GitHub dulu.
    echo.
    pause
    goto MENU
)

echo [1/3] Menyiapkan seluruh file website...
git add -A

git diff --cached --quiet
if errorlevel 1 (
    set "COMMIT_MSG=Deploy website Kebon Durian Mbah Manten (%date% %time:~0,5%)"
    echo [2/3] Menyimpan perubahan: !COMMIT_MSG!
    git commit -m "!COMMIT_MSG!"
) else (
    set "COMMIT_MSG=Trigger redeploy GitHub Pages (%date% %time:~0,5%)"
    echo [2/3] Memicu deploy ulang ke GitHub Pages...
    git commit --allow-empty -m "!COMMIT_MSG!"
)

echo [3/3] Mengirim ke GitHub (!GH_USER!/!GH_REPO!)...
git push -u origin main

if errorlevel 1 (
    echo.
    echo [GAGAL] Push belum berhasil. Pastikan:
    echo   1. Anda sudah jalankan menu [1] Login OAuth pakai akun GitHub Durian.
    echo   2. Repository "!GH_REPO!" sudah dibuat di GitHub (kosong tanpa README).
    echo.
    pause
    goto MENU
)

echo.
echo ============================================================================
echo   DEPLOY BERHASIL!
echo   URL Website Anda nanti:
echo   https://!GH_USER!.github.io/!GH_REPO!/
echo ============================================================================
echo   (Untuk deploy pertama kali, pilih menu [3] untuk mengaktifkan GitHub Actions)
echo.
pause
goto MENU

:OPEN_PAGES
if not defined GH_USER (
    echo Silakan pilih menu [1] dulu untuk set Username ^& Repo GitHub.
    pause
    goto MENU
)
start "" "https://github.com/!GH_USER!/!GH_REPO!/settings/pages"
goto MENU

:PREVIEW_LOCAL
start "" "%CD%\index.html"
goto MENU

:RESET_OAUTH
cls
echo Menghapus sesi OAuth ^& config lokal KHUSUS folder Kebon Durian Mbah Manten...
if defined GH_USER (
    (
        echo protocol=https
        echo host=github.com
        echo username=!GH_USER!
        echo path=!GH_USER!/!GH_REPO!.git
        echo.
    ) | git credential-manager erase >nul 2>nul
)
if exist ".git" rmdir /s /q ".git"
echo [OK] Sesi lama folder ini sudah direset (akun Sindu Corp tetap aman).
echo      Silakan pilih menu [1] untuk Login OAuth dengan akun GitHub baru.
echo.
pause
goto LOAD_CONFIG
