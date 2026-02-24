@echo off
title Servidor NEXUS POS
color 0A
cls
echo ====================================================
echo    INICIANDO SERVIDOR NEXUS POS (LAN)
echo ====================================================
echo.
echo Espere mientras se conecta la base de datos...
echo.

:: Cambiar al directorio actual donde esta este archivo
cd /d "%~dp0"

:: Iniciar el servidor
node server.js

:: Si falla, pausar para ver el error
pause
