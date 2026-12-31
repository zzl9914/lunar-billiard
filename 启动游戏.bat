@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Lunar Billiard
chcp 936 >nul

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
  where py >nul 2>nul && set "PY=py -3"
)
if not defined PY (
  echo 未找到 Python。请先安装 Python，并勾选 Add to PATH。
  pause
  exit /b 1
)

set "PORT=8765"
:findport
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  set /a PORT+=1
  if !PORT! GTR 8790 (
    echo 没有可用端口。
    pause
    exit /b 1
  )
  goto findport
)

%PY% "%~dp0asset-version.py"
if errorlevel 1 (
  echo Asset version generation failed.
  pause
  exit /b 1
)

echo 正在启动 Lunar Billiard
echo 地址：http://127.0.0.1:%PORT%/
echo 关闭本窗口即可停止游戏。
echo.

start "" cmd /c "ping -n 2 127.0.0.1 >nul & start http://127.0.0.1:%PORT%/"
%PY% -m http.server %PORT% --bind 127.0.0.1
if errorlevel 1 (
  echo 启动失败。
  pause
)
