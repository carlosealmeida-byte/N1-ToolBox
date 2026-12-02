; Instalador do N1 Toolbox (Inno Setup 6). Instala só para o usuário atual, sem precisar de administrador.
; Gerado pelo GitHub Actions: iscc /DVersao=2026.12.7 instalador\n1toolbox.iss

#ifndef Versao
  #define Versao "0.0.0"
#endif

[Setup]
AppId={{6E1F4C2B-6B0B-4F0E-9E4D-6A1B2C3D4E5F}
AppName=N1 Toolbox
AppVersion={#Versao}
AppPublisher=Suporte N1 Plugg.to
DefaultDirName={localappdata}\Programs\N1 Toolbox
DefaultGroupName=N1 Toolbox
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=N1Toolbox-Setup
SetupIconFile=..\assets\icone.ico
UninstallDisplayIcon={app}\N1 Toolbox.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=force
RestartApplications=no

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
; config\consultas.json guarda configuração local: não é sobrescrito numa atualização.
Source: "..\dist\N1 Toolbox\*"; DestDir: "{app}"; Excludes: "config\consultas.json"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\dist\N1 Toolbox\config\consultas.json"; DestDir: "{app}\config"; Flags: onlyifdoesntexist

[Icons]
Name: "{userprograms}\N1 Toolbox"; Filename: "{app}\N1 Toolbox.exe"
Name: "{userdesktop}\N1 Toolbox"; Filename: "{app}\N1 Toolbox.exe"

[Run]
; Primeira instalação: oferece abrir. Atualização silenciosa: reabre o app sozinho.
Filename: "{app}\N1 Toolbox.exe"; Description: "Abrir o N1 Toolbox"; Flags: nowait postinstall skipifsilent
Filename: "{app}\N1 Toolbox.exe"; Flags: nowait; Check: WizardSilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
