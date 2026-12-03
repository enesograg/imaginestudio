@echo off
rem Double-click this file to open the site admin.
rem It starts the site on this computer and opens the admin in your browser.
rem Leave this window open while you work. Close it when you are done.
cd /d "%~dp0"
if not exist node_modules call npm install
node scripts/dev.mjs --open
pause
