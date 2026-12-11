@echo off
chcp 65001 >nul
title SpecFit 서버
cd /d "%~dp0"

if "%PICKLE_API_KEY%"=="" (
  echo [오류] PICKLE_API_KEY 환경 변수가 설정되지 않았습니다.
  echo 키를 시스템 환경 변수에 등록한 뒤 다시 실행하세요.
  pause
  exit /b 1
)

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
npm start
pause
