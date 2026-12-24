; KOMA Launcher — Official Inno Setup Installer Script (Inno Setup 6.3+ / 7.x)
; Fixed AppId ensures upgrades install cleanly over previous versions while
; preserving all user data, worlds, mods, and settings in %APPDATA%\KomaLauncher.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#ifndef AppSourceDir
  #define AppSourceDir "..\build\jpackage\app-image\KOMA Launcher"
#endif

#ifndef OutputDirPath
  #define OutputDirPath "..\build\installer"
#endif

[Setup]
AppId={{8E5F7B42-3C1A-4D9E-B2F6-9A4C1E7D5B30}
AppName=KOMA Launcher
AppVersion={#AppVersion}
AppVerName=KOMA Launcher {#AppVersion}
AppPublisher=KOMA Launcher
DefaultDirName={autopf}\KOMA Launcher
DefaultGroupName=KOMA Launcher
DisableProgramGroupPage=yes
OutputDir={#OutputDirPath}
OutputBaseFilename=KOMA-Launcher-Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
CloseApplicationsFilter=KOMA Launcher.exe
RestartApplications=no
SetupIconFile=koma-icon.ico
UninstallDisplayIcon={app}\KOMA Launcher.exe
UninstallDisplayName=KOMA Launcher

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#AppSourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\KOMA Launcher"; Filename: "{app}\KOMA Launcher.exe"
Name: "{group}\Uninstall KOMA Launcher"; Filename: "{uninstallexe}"
Name: "{autodesktop}\KOMA Launcher"; Filename: "{app}\KOMA Launcher.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\KOMA Launcher.exe"; Description: "{cm:LaunchProgram,KOMA Launcher}"; Flags: nowait postinstall skipifsilent
