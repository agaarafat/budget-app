; Windows installer, compiled by build.mjs. It installs for the current user only, so Windows does not
; ask for an administrator. The data is in %LOCALAPPDATA%\Household Budget\data, apart from the program:
; updating and uninstalling leave it alone.
#define App "Household Budget"
#define Exe "Household Budget.exe"

[Setup]
AppId={{7C0B6C1E-52C9-4B5F-9C3E-1D0A6E4B7F21}
AppName={#App}
AppVersion={#Version}
AppVerName={#App} {#Version}
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\{#App}
PrivilegesRequired=lowest
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=no
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=app.ico
UninstallDisplayIcon={app}\{#Exe}
OutputDir={#Out}
OutputBaseFilename=HouseholdBudgetSetup

[InstallDelete]
; Program files of the version being replaced. The data is not in here.
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{userdesktop}\{#App}"; Filename: "{app}\{#Exe}"
Name: "{userprograms}\{#App}"; Filename: "{app}\{#Exe}"
Name: "{userprograms}\Reset {#App} password"; Filename: "{app}\{#Exe}"; Parameters: "--reset-login"

[Run]
Filename: "{app}\{#Exe}"; Description: "Open {#App} now"; Flags: postinstall nowait skipifsilent

[Code]
function CloseApp: Boolean;
var
  Code: Integer;
begin
  Result := True;
  if FileExists(ExpandConstant('{app}\{#Exe}')) then
    Result := Exec(ExpandConstant('{app}\{#Exe}'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  if not CloseApp then
    Result := 'Household Budget is still open. Right-click its icon next to the clock, choose Close, then try again.';
end;

function InitializeUninstall: Boolean;
begin
  Result := CloseApp;
  if not Result then
    SuppressibleMsgBox('Household Budget is still open. Right-click its icon next to the clock, choose Close, then try again.', mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if (Step = usPostUninstall) and DirExists(ExpandConstant('{localappdata}\{#App}\data')) then
    SuppressibleMsgBox('Household Budget was removed. Your budget data was kept, in case you install it again:' + #13#10#13#10 +
      ExpandConstant('{localappdata}\{#App}'), mbInformation, MB_OK, IDOK);
end;
