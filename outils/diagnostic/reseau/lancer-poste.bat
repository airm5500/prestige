@echo off
rem Surveillance continue du reseau (voir LISEZMOI.md). Sur la caisse : lancer-poste.bat ; sur le SERVEUR : lancer-echo.bat
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0surveiller-reseau.ps1" -Mode Poste %*
