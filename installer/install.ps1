# Installs, repairs or removes Architecture board for the person who runs it. No administrator rights needed.
# People start it with Install.cmd or Uninstall.cmd. Every place it touches is a parameter, so it can be tested safely.
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads other characters.
param(
  [switch]$Uninstall,
  [string]$InstallDir,
  [string]$Source = 'https://github.com/Lebowzz/architecture-board.git',
  [string]$StartMenu = [Environment]::GetFolderPath('Programs'),
  [string]$Desktop = [Environment]::GetFolderPath('Desktop'),
  [string]$Claude = 'claude',
  [string]$Winget = 'winget',
  # Where programs are right now. A window that was already open does not know what was installed since.
  [string]$FreshPath = ([Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User'))
)
$ErrorActionPreference = 'Stop'
$Name = 'Architecture board'
$Usual = Join-Path $env:LOCALAPPDATA 'Programs\architecture-board'
$Web = 'https://github.com/Lebowzz/architecture-board'

function Say([string]$text, [string]$color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Good([string]$text) { Say "  OK  $text" 'Green' }
function Stop-Here([string]$text) { Say ''; Say $text 'Yellow'; exit 1 }
# Without an answer (a closed window), nothing is agreed to.
function Ask([string]$question, [bool]$usual) {
  $hint = if ($usual) { '[Y/n]' } else { '[y/N]' }
  Write-Host "$question $hint " -NoNewline -ForegroundColor White
  $answer = [Console]::In.ReadLine()
  if ($null -eq $answer) { Write-Host ''; return $false }
  if (-not $answer.Trim()) { return $usual }
  return $answer -match '^\s*y'
}
# Runs a program and returns what it printed; its exit code is in $LASTEXITCODE.
function Get-Output([string]$program, [string[]]$with) {
  $ErrorActionPreference = 'Continue'
  # Programs print UTF-8. Without this, letters outside English in a path come out wrong.
  $was = [Console]::OutputEncoding
  try {
    [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
    return (& $program @with 2>&1 | Out-String).Trim()
  } finally { [Console]::OutputEncoding = $was }
}
function Find-Program([string]$program) { Get-Command $program -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source }
function Test-App([string]$folder) {
  $file = Join-Path $folder 'package.json'
  return (Test-Path -LiteralPath $file) -and ((Get-Content -LiteralPath $file -Raw) -match '"name":\s*"architecture-board"')
}
function Test-Clone([string]$folder) { return (Test-App $folder) -and (Test-Path -LiteralPath (Join-Path $folder '.git\HEAD')) }
function Test-Main([string]$folder) { return (Get-Content -LiteralPath (Join-Path $folder '.git\HEAD') -Raw).Trim() -eq 'ref: refs/heads/main' }

# ---- Which copy: this one when it was fetched with git, otherwise the usual place
if (-not $InstallDir) {
  $here = Split-Path $PSScriptRoot
  $InstallDir = if ((Test-Clone $here) -and ($Uninstall -or (Test-Main $here))) { $here } else { $Usual }
}
$InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir).TrimEnd('\')
$Mark = Join-Path $InstallDir '.git\architecture-board-installer'
$Mcp = (Join-Path $InstallDir 'mcp\index.mjs').Replace('\', '/')
$Boards = if ($env:ARCHBOARD_HOME) { $env:ARCHBOARD_HOME } else { Join-Path $env:USERPROFILE 'ArchitectureBoard' }

# ---- What Claude Code knows: '' for nothing, 'this' for this copy, 'other' for anything else
function Get-Connection([string]$program) {
  $about = Get-Output $program @('mcp', 'get', 'architecture-board')
  if ($LASTEXITCODE -ne 0) { return '' }
  if ($about.Replace('\', '/').IndexOf($Mcp, [StringComparison]::OrdinalIgnoreCase) -ge 0) { return 'this' }
  return 'other'
}

# ---- Shortcuts
$ShortcutCode = @'
using System; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes; using System.Text;
public static class ArchboardShortcut {
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
  [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int n, IntPtr d, uint g); void GetIDList(out IntPtr p); void SetIDList(IntPtr p);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
  }
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Key { public Guid Set; public uint Id; }
  [StructLayout(LayoutKind.Sequential)] struct Value { public ushort Type, A, B, C; public IntPtr Text, Rest; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPropertyStore {
    void GetCount(out uint n); void GetAt(uint i, out Key k); void GetValue(ref Key k, out Value v); void SetValue(ref Key k, ref Value v); void Commit();
  }
  static Key AppId = new Key { Set = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };
  public static void Make(string file, string target, string arguments, string folder, string icon, string about, string app) {
    var link = (IShellLinkW)new ShellLink();
    link.SetPath(target); link.SetArguments(arguments); link.SetWorkingDirectory(folder); link.SetIconLocation(icon, 0); link.SetDescription(about);
    if (!String.IsNullOrEmpty(app)) {
      var v = new Value { Type = 31, Text = Marshal.StringToCoTaskMemUni(app) };
      try { var s = (IPropertyStore)link; s.SetValue(ref AppId, ref v); s.Commit(); } finally { Marshal.FreeCoTaskMem(v.Text); }
    }
    ((IPersistFile)link).Save(file, true);
  }
  // Target, arguments, icon and taskbar name, one per line.
  public static string Read(string file) {
    var link = (IShellLinkW)new ShellLink(); ((IPersistFile)link).Load(file, 0);
    StringBuilder p = new StringBuilder(1024), a = new StringBuilder(4096), i = new StringBuilder(1024); int n; Value v;
    link.GetPath(p, 1024, IntPtr.Zero, 4); link.GetArguments(a, 4096); link.GetIconLocation(i, 1024, out n);
    ((IPropertyStore)link).GetValue(ref AppId, out v);
    return p + "\n" + a + "\n" + i + "\n" + (v.Type == 31 ? Marshal.PtrToStringUni(v.Text) : "");
  }
}
'@
function Add-ShortcutCode { if (-not ('ArchboardShortcut' -as [type])) { Add-Type -TypeDefinition $ShortcutCode } }
# The browser that server/index.mjs picks for the window. Both look in the same order.
function Find-Browser {
  foreach ($place in ${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) {
    if (-not $place) { continue }
    if (Test-Path -LiteralPath (Join-Path $place 'Microsoft\Edge\Application\msedge.exe')) { return 'MSEdge' }
    if (Test-Path -LiteralPath (Join-Path $place 'Google\Chrome\Application\chrome.exe')) { return 'Chrome' }
  }
}
function New-Shortcut([string]$file, [string]$target, [string]$arguments, [string]$about, [string]$app) {
  $null = New-Item -ItemType Directory -Force -Path (Split-Path $file)
  $icon = Join-Path $InstallDir 'installer\icon.ico'
  try { Add-ShortcutCode; [ArchboardShortcut]::Make($file, $target, $arguments, $env:USERPROFILE, $icon, $about, $app) }
  catch {
    # Some companies block Add-Type. The older way works too, only without joining the window and a pin on the taskbar.
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($file)
    $link.TargetPath = $target; $link.Arguments = $arguments; $link.WorkingDirectory = $env:USERPROFILE; $link.IconLocation = $icon; $link.Description = $about
    $link.Save()
  }
}
function New-AppShortcut([string]$folder) {
  $browser = Find-Browser
  # The name Edge and Chrome give the app's window on the taskbar. With the same name, a pin and the window are one button.
  $app = if ($browser) { "$browser.127.0.0.1_/" } else { '' }
  $start = Join-Path $InstallDir 'server\start.mjs'
  New-Shortcut (Join-Path $folder "$Name.lnk") (Join-Path $env:SystemRoot 'System32\conhost.exe') "--headless `"$script:Node`" `"$start`"" 'Draw how your software fits together' $app
}
# Only shortcuts that belong to this copy.
function Remove-Shortcut([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) { return }
  try { Add-ShortcutCode; $text = [ArchboardShortcut]::Read($file) }
  catch { $link = (New-Object -ComObject WScript.Shell).CreateShortcut($file); $text = $link.TargetPath + "`n" + $link.Arguments }
  if ($text.IndexOf("$InstallDir\", [StringComparison]::OrdinalIgnoreCase) -lt 0) { Say "  Left alone, it belongs to another copy: $file"; return }
  Remove-Item -LiteralPath $file -Force
  Good "Removed the shortcut $file"
}

# ---------------------------------------------------------------- remove
# Why the app's folder has to stay, or nothing when it can go.
function Get-Reason {
  if (-not (Test-Path -LiteralPath $Mark)) { return 'you fetched it yourself with git' }
  $full = [IO.Path]::GetFullPath($Boards).TrimEnd('\') + '\'
  if ($full.StartsWith("$InstallDir\", [StringComparison]::OrdinalIgnoreCase)) { return 'your boards are inside it' }
  if (Get-ChildItem -LiteralPath $InstallDir -Recurse -Force -Filter '*.board.json' -ErrorAction SilentlyContinue | Select-Object -First 1) { return 'there are boards inside it' }
  $git = Find-Program 'git'
  if (-not $git) { return 'Git is missing, so I could not check it for work of yours' }
  $about = @{
    'files in it were changed or added' = @('status', '--porcelain')
    'it holds changes that are not on GitHub' = @('log', '--oneline', '--branches', '--not', '--remotes')
    'it holds stashed changes' = @('stash', 'list')
  }
  foreach ($why in $about.Keys) {
    $found = Get-Output $git (@('-C', $InstallDir) + $about[$why])
    if ($LASTEXITCODE -ne 0 -or $found) { return $why }
  }
  if (([regex]::Matches((Get-Output $git @('-C', $InstallDir, 'worktree', 'list', '--porcelain')), '(?m)^worktree ')).Count -ne 1) { return 'other work folders depend on it' }
}
function Uninstall-App {
  Say "Remove $Name" 'Cyan'
  Say "From:         $InstallDir"
  Say "Your boards:  $Boards (these stay)"
  Say ''
  if ((Test-Path -LiteralPath $InstallDir) -and -not (Test-App $InstallDir)) { Stop-Here "$InstallDir is not $Name. Nothing was changed." }
  if (-not (Ask 'Remove the app?' $false)) { Say 'Nothing was changed.'; exit 0 }

  $server = Join-Path $InstallDir 'server\index.mjs'
  foreach ($p in Get-CimInstance Win32_Process -Filter "Name='node.exe'") {
    if ($p.CommandLine -and $p.CommandLine.IndexOf($server, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
      Wait-Process -Id $p.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
      Good 'Stopped the app'
    }
  }
  $program = Find-Program $Claude
  if ($program -and (Get-Connection $program) -eq 'this' -and (Ask 'Also remove the connection with Claude Code?' $true)) {
    $said = Get-Output $program @('mcp', 'remove', '--scope', 'user', 'architecture-board')
    if ($LASTEXITCODE -eq 0) { Good 'Removed the connection with Claude Code' } else { Say "  Claude Code said: $said" 'Yellow' }
  }
  Remove-Shortcut (Join-Path $StartMenu "$Name.lnk")
  Remove-Shortcut (Join-Path $StartMenu "Uninstall $Name.lnk")
  Remove-Shortcut (Join-Path $Desktop "$Name.lnk")

  if (Test-Path -LiteralPath $InstallDir) {
    $why = Get-Reason
    if ($why) { Say "  The app's folder stays, because $why`: $InstallDir" 'Yellow'; Say '  You can delete it yourself when you are sure.' }
    else {
      # rmdir never follows links out of the folder. The name goes in a variable, so no character in it can be misread.
      Set-Location -LiteralPath $env:SystemRoot
      $env:ARCHBOARD_REMOVE = $InstallDir
      cmd.exe /d /v:on /c 'rmdir /s /q "!ARCHBOARD_REMOVE!"'
      if (Test-Path -LiteralPath $InstallDir) { Stop-Here "Some files are still in use: $InstallDir`nClose the app's windows, then delete that folder." }
      Good 'Removed the app'
    }
  }
  Say ''
  Say "Done. Your boards are still in $Boards" 'Green'
  Say 'If the app is pinned to the taskbar, right-click it there and choose Unpin.'
}

# ---------------------------------------------------------------- install
function Get-NodeMajor {
  $script:Node = Find-Program 'node'
  if ($script:Node -and (Get-Output $script:Node @('--version')) -match '^v(\d+)\.') { return [int]$Matches[1] }
  return 0
}
# Installs one missing program with winget, but only when the person says yes.
function Get-Missing([string]$what, [string]$why, [string]$id, [string]$site, [scriptblock]$there) {
  if (& $there) { return }
  $env:Path = "$FreshPath;$env:Path"
  if (& $there) { return }
  Say ''; Say "$what is needed. $why" 'Yellow'
  $program = Find-Program $Winget
  if ($program) {
    Say "I can get it with winget, the installer that comes with Windows. It downloads $what from its makers, and Windows may ask for permission."
    if (Ask "Install $what now?" $false) {
      & $program install --id $id --exact --source winget | Out-Host
      $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ";$env:Path"
      if (& $there) { return }
      Stop-Here "$what is not ready yet. Close this window, and run the installer again."
    }
  }
  Stop-Here "Get $what from $site and run this installer again. The app was not installed."
}
function Install-App {
  $again = Test-Clone $InstallDir
  Say $(if ($again) { "Repair $Name" } else { "Install $Name" }) 'Cyan'
  Say "App:          $InstallDir"
  Say "Your boards:  $Boards (kept apart from the app)"
  Say ''
  if ($again -and -not (Test-Main $InstallDir)) { Stop-Here "This copy is not on the main branch, so it is a test version and gets no updates. Nothing was changed." }
  if ($InstallDir -match '[&%^!]') { Stop-Here "npm cannot work in a folder with one of these in its name: & % ^ !  Choose another one, for example:`n  Install.cmd -InstallDir C:\architecture-board`nNothing was changed." }
  if (-not $again -and (Test-Path -LiteralPath $InstallDir) -and (Get-ChildItem -LiteralPath $InstallDir -Force | Select-Object -First 1)) { Stop-Here "There is already something else in $InstallDir. Nothing was changed." }
  if (-not (Ask $(if ($again) { 'Set this copy up again?' } else { 'Install it there?' }) $true)) { Say 'Nothing was changed.'; exit 0 }

  Get-Missing 'Git' 'It downloads the app and its updates.' 'Git.Git' 'https://git-scm.com' { [bool](Find-Program 'git') }
  Get-Missing 'Node.js 22 or newer' 'It runs the app.' 'OpenJS.NodeJS.LTS' 'https://nodejs.org' { (Get-NodeMajor) -ge 22 }
  if (-not (Find-Program 'npm.cmd')) { Stop-Here 'npm is missing. It belongs to Node.js: install Node.js again from https://nodejs.org. The app was not installed.' }
  Good 'Git and Node.js are ready'
  if (-not (Find-Browser)) { Say '  Edge or Chrome was not found. The app will open as a tab in your usual browser instead of its own window.' 'Yellow' }

  $git = Find-Program 'git'
  if ($again) {
    # Puts back files that are gone. Files somebody changed are left alone.
    $gone = Get-Output $git @('-C', $InstallDir, '-c', 'core.quotepath=off', 'ls-files', '--deleted')
    if ($LASTEXITCODE -eq 0 -and $gone) { $null = Get-Output $git (@('-C', $InstallDir, 'checkout', '--') + ($gone -split '\r?\n')); Good 'Put missing files back' }
    if (Get-Output $git @('-C', $InstallDir, 'status', '--porcelain', '--untracked-files=no')) { Say '  Some of the app''s own files were changed on this computer. I left them alone, but the app cannot update until they are put back.' 'Yellow' }
  } else {
    Say ''
    Say 'Downloading the app. If GitHub asks you to sign in, use the account that has access.'
    $null = New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir)
    $ErrorActionPreference = 'Continue'
    & $git clone --quiet --branch main -- $Source $InstallDir | Out-Host
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { Stop-Here "The app could not be downloaded. Check your internet connection, and that your GitHub account can open`n$Web`nThen run this installer again." }
    Good 'Downloaded the app'
  }
  if (-not $again -or $InstallDir -eq $Usual) { Set-Content -LiteralPath $Mark -Value 'Made by the installer, so the uninstaller may remove this folder.' -Encoding ASCII }

  Say 'Preparing it. This can take a few minutes...'
  Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
  $env:ARCHBOARD_LOG = Join-Path ([IO.Path]::GetTempPath()) "architecture-board-install-$PID.log"
  Push-Location -LiteralPath $InstallDir
  cmd.exe /d /v:on /c 'npm ci --include=dev --no-audit --no-fund > "!ARCHBOARD_LOG!" 2>&1 < nul'
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $InstallDir 'dist\index.html'))) {
    Get-Content -LiteralPath $env:ARCHBOARD_LOG -Tail 15 | Out-Host
    Stop-Here "The app could not be prepared. Check your internet connection and run this installer again.`nAll details: $env:ARCHBOARD_LOG"
  }
  Remove-Item -LiteralPath $env:ARCHBOARD_LOG -Force -ErrorAction SilentlyContinue
  Good 'The app is ready'

  New-AppShortcut $StartMenu
  New-Shortcut (Join-Path $StartMenu "Uninstall $Name.lnk") (Join-Path $InstallDir 'Uninstall.cmd') '' "Remove $Name. Your boards stay." ''
  Good "Start menu: search for $Name"
  Say ''
  if (Ask 'Also put a shortcut on the desktop?' $false) { New-AppShortcut $Desktop; Good 'Desktop shortcut' }

  $add = "claude mcp add --scope user architecture-board -- node `"$Mcp`""
  $program = Find-Program $Claude
  if (-not $program) { Say "Claude Code was not found, which is fine. If you get it later, connect it with:`n  $add" }
  else {
    switch (Get-Connection $program) {
      'this' { Good 'Claude Code is already connected' }
      'other' { Say "Claude Code already has a connection called architecture-board to another copy. I left it as it is. To use this copy instead, run:`n  claude mcp remove architecture-board`n  $add" 'Yellow' }
      default {
        if (Ask 'Connect Claude Code, so Claude can work on your boards when you ask?' $true) {
          $said = Get-Output $program @('mcp', 'add', '--scope', 'user', 'architecture-board', '--', 'node', $Mcp)
          if ($LASTEXITCODE -eq 0) { Good 'Connected. Restart Claude Code sessions that are already open' } else { Say "Claude Code said: $said`nYou can try it yourself:`n  $add" 'Yellow' }
        } else { Say "You can do it later with:`n  $add" }
      }
    }
  }
  Say ''
  Say "Done. To open the app, press the Windows key and type $Name." 'Green'
  Say 'To keep it on the taskbar, right-click it in Start and choose Pin to taskbar.'
  if (Ask 'Open it now?' $true) { Start-Process -FilePath (Join-Path $StartMenu "$Name.lnk") }
}

if ($Uninstall) { Uninstall-App } else { Install-App }
exit 0
