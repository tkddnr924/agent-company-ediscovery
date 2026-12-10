@echo off
chcp 65001 >nul
rem 에이전트 사무실 실행 (Windows). 탐색기에서 더블클릭하세요.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js가 없어요. https://nodejs.org 에서 22.18 이상을 설치해 주세요.
  pause
  exit /b 1
)

if not exist node_modules (
  echo 처음 실행이라 패키지를 설치해요...
  call npm install
  if errorlevel 1 (
    echo 설치에 실패했어요.
    pause
    exit /b 1
  )
)

call npm start
pause
