@echo off
setlocal
cd /d "%~dp0"

rem N1 Toolbox: aplicativo unico do suporte (interface + motor do SyncHub). Este e o unico arquivo para abrir.

rem 0) Se uma atualizacao trouxe uma versao nova deste .bat, troca e reabre (bloco unico: seguro com o .bat em uso).
if exist "%~f0.novo" ( move /y "%~f0.novo" "%~f0" >nul & start "" "%~f0" & exit /b 0 )

rem 1) uv: gerenciador que baixa o Python e as bibliotecas. Instalado so na primeira vez, sem administrador.
set "UV=uv"
where uv >nul 2>nul
if errorlevel 1 set "UV=%USERPROFILE%\.local\bin\uv.exe"
if not "%UV%"=="uv" if not exist "%UV%" (
    echo Instalando o uv - apenas na primeira vez...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex" || goto erro_uv
)
if not "%UV%"=="uv" if not exist "%UV%" goto erro_uv

rem 2) Ambiente na pasta .venv. Na primeira vez o uv tambem baixa o Python.
if not exist ".venv\Scripts\pythonw.exe" (
    echo Preparando o N1 Toolbox pela primeira vez. Isso pode levar alguns minutos, nao feche esta janela...
    "%UV%" venv .venv || goto erro
)
rem Atualizacao automatica: baixa a versao nova do GitHub, se houver (sem internet, segue com a atual).
if not defined N1_SEM_ATUALIZACAO ".venv\Scripts\python.exe" -m synchub.atualizar
if exist "%~f0.novo" ( move /y "%~f0.novo" "%~f0" >nul & start "" "%~f0" & exit /b 0 )

rem Garante as bibliotecas de requirements.txt. Rapido quando ja instaladas; tambem aplica as de versoes novas.
"%UV%" pip install --quiet --python .venv\Scripts\python.exe -r requirements.txt || goto erro

rem 3) Atalho "N1 Toolbox" na Area de Trabalho. O atalho antigo "SyncHub" e removido: agora e tudo um app so.
if not defined N1_SEM_ATALHO call :atalho

start "" ".venv\Scripts\pythonw.exe" -m synchub.ponte
exit /b 0

:atalho
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); Remove-Item (Join-Path $d 'SyncHub.lnk') -ErrorAction SilentlyContinue; $a=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'N1 Toolbox.lnk')); $a.TargetPath='%~dp0Abrir N1 Toolbox.bat'; $a.WorkingDirectory='%~dp0'; $a.IconLocation='%~dp0assets\icone.ico'; $a.WindowStyle=7; $a.Description='N1 Toolbox - Plugg.to'; $a.Save()" >nul 2>nul
exit /b 0

:erro_uv
echo.
echo Nao foi possivel instalar o uv automaticamente.
echo Verifique a internet/VPN ou peca ao TI para liberar https://astral.sh e https://pypi.org.
echo Instalacao manual: https://docs.astral.sh/uv/getting-started/installation/
pause
exit /b 1

:erro
echo.
echo Nao consegui preparar o N1 Toolbox. Verifique a conexao com a internet e tente novamente.
echo Se o erro continuar, envie uma foto desta janela para o responsavel pelo N1 Toolbox.
pause
exit /b 1
