@echo off
title Le Cripte di Valnera - server
cd /d "%~dp0"
node server.js
if errorlevel 1 echo. & echo Serve Node.js: scaricalo da https://nodejs.org
pause
