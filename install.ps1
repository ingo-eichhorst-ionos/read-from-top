# Installer for the read-from-top mod for Claude Code, for Windows.
#
# Checks what the mod needs, shows the result, and asks before each change.
# Every file it changes is backed up first. Run it again at any time: when all
# checks pass, it changes nothing.
#
#   powershell -ExecutionPolicy Bypass -File install.ps1           check and fix
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Check    only check
#
# Works in Windows PowerShell 5.1 and PowerShell 7. On macOS and Linux, and in
# WSL, use install.sh.

param([switch]$Check)

# Errors are handled where they can occur; native commands report by exit code.
$ErrorActionPreference = 'Continue'
$ModName = 'read-from-top'
$TestedVersion = [version]'2.1.347'
$ModDir = $PSScriptRoot
$ClaudeBin = if ($env:CLAUDE_BIN) { $env:CLAUDE_BIN } else { 'claude' }
$Settings = if ($env:CLAUDE_SETTINGS) { $env:CLAUDE_SETTINGS } else { Join-Path $HOME '.claude\settings.json' }

$script:Failed = $false
$script:Changed = $false
$script:NewBack = $null
$script:NewForward = $null

function Ok($text)   { Write-Host "  $([char]0x2714) $text" -ForegroundColor Green }
function Bad($text)  { Write-Host "  $([char]0x2718) $text" -ForegroundColor Red }
function Warn($text) { Write-Host "  ! $text" -ForegroundColor Yellow }
function Info($text) { Write-Host "    $text" -ForegroundColor DarkGray }
function Section($text) { Write-Host ''; Write-Host $text -ForegroundColor White }

function Ask($question) {
  if ($Check) { return $false }
  $answer = Read-Host "    $question [y/N]"
  return $answer -match '^[yYjJ]'
}

function Backup($path) {
  if (Test-Path -LiteralPath $path) {
    $copy = "$path.bak-$ModName-$(Get-Date -Format yyyyMMdd-HHmmss)"
    Copy-Item -LiteralPath $path -Destination $copy
    Info "Backup: $copy"
  }
}

# Reads settings.json; $null when it is missing, throws when it is not JSON.
function Read-Settings {
  if (-not (Test-Path -LiteralPath $Settings)) { return $null }
  $raw = [IO.File]::ReadAllText($Settings)
  if ($raw.Trim() -eq '') { return [pscustomobject]@{} }
  return $raw | ConvertFrom-Json -ErrorAction Stop
}

# Writes settings.json as UTF-8 without a byte order mark.
function Write-Settings($data) {
  $dir = Split-Path -Parent $Settings
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  $json = $data | ConvertTo-Json -Depth 100
  [IO.File]::WriteAllText($Settings, $json, (New-Object Text.UTF8Encoding $false))
}

# Sets $object.$name (adding the property when missing) and returns the value.
function Set-Prop($object, $name, $value) {
  if ($object.PSObject.Properties[$name]) { $object.$name = $value }
  else { $object | Add-Member -NotePropertyName $name -NotePropertyValue $value }
  return $object.$name
}

function Get-Child($object, $name) {
  $prop = $object.PSObject.Properties[$name]
  if ($prop -and $prop.Value -is [pscustomobject]) { return $prop.Value }
  return Set-Prop $object $name ([pscustomobject]@{})
}

function Test-Shortcut($text) {
  return $text.ToLower() -match '^((ctrl|control|shift|meta|alt|option|opt)\+)+([a-z0-9]|[^\w\s]|up|down|left|right|pageup|pgup|pagedown|pgdn|home|end|return|enter|tab|escape|esc|backspace|delete|space)$'
}

# True when one of the shortcuts given needs the Alt (Meta) key.
function Test-UsesMeta($back, $forward) {
  return ("$back`n$forward".ToLower() -match '(^|\+|\n)(meta|alt|option|opt)\+')
}

# True when one of the shortcuts is Alt alone and Up: the mod takes Ctrl+Up for
# it, as the VS Code terminal (and Cursor's) sends Alt+Up as Ctrl+Up.
function Test-TakesCtrlUp($back, $forward) {
  return ("$back`n$forward".ToLower() -replace ' ', '') -match '(^|\n)(meta|alt|option|opt)\+up($|\n)'
}

# Asks for one shortcut; Enter keeps $default.
function Read-Shortcut($label, $default) {
  while ($true) {
    $answer = Read-Host "    $label [$default]"
    if ($null -eq $answer) { return $default }
    $answer = ($answer -replace '\s', '').ToLower()
    if ($answer -eq '') { return $default }
    if (Test-Shortcut $answer) { return $answer }
    Bad "`"$answer`" is not a shortcut. Modifiers (ctrl, shift, alt) joined by +, then a key."
  }
}

# Asks for both shortcuts, Enter keeping the ones in brackets. Sets Back and
# Forward, and NewBack and NewForward when they differ from what is set.
function Choose-Shortcuts {
  while ($true) {
    $back = Read-Shortcut 'Jump back   ' $script:Back
    $forward = Read-Shortcut 'Jump forward' $script:Forward
    if ($back -ne $forward) { break }
    Bad "Both are ${back}: choose two different shortcuts."
  }
  $script:Back = $back
  $script:Forward = $forward
  if ($back -eq $script:CurBack -and $forward -eq $script:CurForward) {
    $script:NewBack = $null
    $script:NewForward = $null
    Ok "Shortcuts: $back / $forward"
  } else {
    $script:NewBack = $back
    $script:NewForward = $forward
    Ok "The mod will use $back / $forward (saved in step 4)."
  }
}

Write-Host 'read-from-top installer' -ForegroundColor White
Info "Mod folder: $ModDir"
if ($Check) { Info 'Check only: nothing is changed.' }

# ---------------------------------------------------------------- 1. Claude Code

Section '1. Claude Code'
if (-not (Get-Command $ClaudeBin -ErrorAction SilentlyContinue)) {
  Bad 'Claude Code (claude) is not on the PATH.'
  Info 'Install it first: https://docs.claude.com/en/docs/claude-code'
  exit 1
}
$versionText = (& $ClaudeBin --version 2>$null) -join ' '
if ($versionText -match '(\d+\.\d+\.\d+)') {
  $version = [version]$Matches[1]
  if ($version -ge $TestedVersion) { Ok "Claude Code $version (tested with $TestedVersion)" }
  else {
    Warn "Claude Code $version is older than $TestedVersion, the version the mod was tested with."
    Info 'It may work. If not, update with: claude update'
  }
} else {
  Warn 'Could not read the version of Claude Code.'
}

# ---------------------------------------------------------------- 2. Fullscreen

Section '2. Fullscreen mode'
$data = $null
$settingsOk = $true
try { $data = Read-Settings } catch {
  Bad "$Settings is not valid JSON. The installer does not touch it."
  Info 'Fix it by hand, then add: "tui": "fullscreen"'
  $settingsOk = $false
  $script:Failed = $true
}
if ($settingsOk) {
  $tui = if ($data -and $data.PSObject.Properties['tui']) { $data.tui } else { $null }
  if ($tui -eq 'fullscreen') {
    Ok "`"tui`": `"fullscreen`" is set in $Settings"
  } else {
    Bad 'Claude Code does not run in fullscreen mode.'
    Info 'Without it the mod shows no button and its shortcuts do nothing.'
    Info 'This changes how Claude Code looks in every session.'
    if (Ask "Set `"tui`": `"fullscreen`" in ${Settings}?") {
      Backup $Settings
      if (-not $data) { $data = [pscustomobject]@{} }
      [void](Set-Prop $data 'tui' 'fullscreen')
      Write-Settings $data
      Ok 'Fullscreen mode is set. It applies to sessions started from now on.'
      $script:Changed = $true
    } else {
      $script:Failed = $true
    }
  }
}

# ---------------------------------------------------------------- 3. Shortcuts

Section '3. Shortcuts'
# The mod's list entry, read here so the shortcuts it has now can be shown.
$installed = $null
try {
  $list = (& $ClaudeBin plugin list --json 2>$null) -join "`n" | ConvertFrom-Json -ErrorAction Stop
  # foreach enumerates the array in PowerShell 5.1 too, where the pipeline would not.
  foreach ($plugin in $list) {
    if ($plugin.id -like "$ModName@*") { $installed = $plugin; break }
  }
} catch { $installed = $null }
$script:CurBack = $null
$script:CurForward = $null
if ($installed -and $settingsOk -and $data) {
  $configs = $data.PSObject.Properties['pluginConfigs']
  if ($configs -and $configs.Value -is [pscustomobject]) {
    $entry = $configs.Value.PSObject.Properties[$installed.id]
    if ($entry -and $entry.Value.options) {
      $script:CurBack = [string]$entry.Value.options.backKey
      $script:CurForward = [string]$entry.Value.options.forwardKey
    }
  }
}
if (-not $script:CurBack -or -not (Test-Shortcut $script:CurBack)) { $script:CurBack = 'meta+up' }          # the mod's defaults
if (-not $script:CurForward -or -not (Test-Shortcut $script:CurForward)) { $script:CurForward = 'meta+down' }
$script:Back = $script:CurBack
$script:Forward = $script:CurForward

$interactive = -not $Check
try { [void][Console]::KeyAvailable } catch { $interactive = $false }
if (-not $interactive) {
  Ok "Shortcuts: $($script:Back) / $($script:Forward)"
  if (Test-UsesMeta $script:Back $script:Forward) {
    Warn 'Not tested whether Alt+Up arrives: that needs an interactive console (run without -Check).'
  }
} else {
  Info 'meta is the Alt key. Press Enter to keep a shortcut, or type another, such as ctrl+shift+up.'
  Choose-Shortcuts
  $keyFailed = $false
  if (Test-UsesMeta $script:Back $script:Forward) {
    Write-Host '    Test: press Alt+Up once, to see whether this terminal passes it on (Enter skips) ' -NoNewline
    while ([Console]::KeyAvailable) { [void][Console]::ReadKey($true) }
    $key = [Console]::ReadKey($true)   # waits as long as it takes; Ctrl+C stops the installer
    Write-Host ''
    if ($key.Key -eq [ConsoleKey]::Enter) {
      Warn 'Test skipped. In a session, press Alt+Up once and run /read-from-top to see it there.'
    } elseif ($key.Key -eq [ConsoleKey]::UpArrow -and ($key.Modifiers -band [ConsoleModifiers]::Alt)) {
      Ok 'Alt+Up arrives as Meta+Up.'
    } elseif ($key.Key -eq [ConsoleKey]::UpArrow -and $key.Modifiers -eq [ConsoleModifiers]::Control) {
      if (Test-TakesCtrlUp $script:Back $script:Forward) {
        Ok 'Alt+Up arrives as Ctrl+Up, as VS Code and Cursor send it. The mod takes that for Alt+Up.'
      } else {
        Bad 'Alt+Up arrives as Ctrl+Up, as VS Code and Cursor send it. The mod takes that only for alt+up.'
        $keyFailed = $true
      }
    } elseif ($key.Key -eq [ConsoleKey]::UpArrow -and $key.Modifiers -eq 0) {
      Bad 'Alt+Up arrives as a plain Up: something takes the Alt key.'
      $keyFailed = $true
    } else {
      Bad "Alt+Up arrives as something else ($($key.Modifiers) $($key.Key))."
      $keyFailed = $true
    }
  }
  if ($keyFailed) {
    Info 'Windows Terminal sends Alt+Up as it is, the VS Code terminal as Ctrl+Up. When neither arrives,'
    Info 'a key binding of the terminal, the IDE or another tool takes it: free the key there,'
    Info 'or choose other shortcuts.'
    Info 'Other shortcuts, without Alt (Enter keeps these; a key Windows takes for itself does not work either):'
    Choose-Shortcuts
    if (Test-UsesMeta $script:Back $script:Forward) { $script:Failed = $true }
  }
}

# ---------------------------------------------------------------- 4. Load the mod

Section '4. Load the mod automatically'
$justInstalled = $false
$modLoads = $false   # set once the mod is installed for the user and enabled

if (-not $settingsOk) {
  Bad "Claude Code cannot read $Settings, so it cannot tell whether the mod is installed and on."
  Info 'Fix it first, then run install.ps1 again.'
  $installed = $null
  $script:Failed = $true
} elseif ($installed -and $installed.scope -and $installed.scope -ne 'user') {
  Bad "Installed as $($installed.id) for one project only (scope: $($installed.scope))."
  Info "For every session: claude plugin install $($installed.id) --scope user"
  $script:Failed = $true
} elseif ($installed -and $installed.enabled -eq $false) {
  Bad "Installed as $($installed.id), but disabled."
  if (Ask 'Enable it?') {
    & $ClaudeBin plugin enable $installed.id
    if ($LASTEXITCODE -eq 0) { Ok 'Enabled.'; $script:Changed = $true; $modLoads = $true } else { Bad 'Could not enable it.'; $script:Failed = $true }
  } else { $script:Failed = $true }
} elseif ($installed) {
  Ok "Installed as $($installed.id)"
  $modLoads = $true
} else {
  Bad 'The mod is not installed, so it does not start with Claude Code.'
  Info "This adds $ModDir as a plugin marketplace and installs the mod from it (scope: user)."
  Info 'Claude Code then reads the mod from this folder: keep the folder where it is.'
  if (Ask 'Install it now?') {
    $installArgs = @('plugin', 'install', $ModName, '--marketplace', $ModDir)
    if ($script:NewBack) { $installArgs += @('--config', "backKey=$($script:NewBack)", '--config', "forwardKey=$($script:NewForward)") }
    & $ClaudeBin @installArgs
    if ($LASTEXITCODE -eq 0) {
      Ok 'Installed. It starts with every new Claude Code session.'
      Info 'A note that its options are not set yet is fine: the defaults apply.'
      $justInstalled = $true
      $modLoads = $true
      $script:Changed = $true
      $installed = [pscustomobject]@{ id = "$ModName@$ModName" }
    } else {
      Bad 'The install failed (see above).'
      $script:Failed = $true
    }
  } else {
    $script:Failed = $true
    Info "For one session only: claude --plugin-dir `"$ModDir`""
  }
}

if ($script:NewBack -and $installed -and -not $justInstalled -and $settingsOk) {
  Backup $Settings
  $data = Read-Settings
  if (-not $data) { $data = [pscustomobject]@{} }
  $options = Get-Child (Get-Child (Get-Child $data 'pluginConfigs') $installed.id) 'options'
  [void](Set-Prop $options 'backKey' $script:NewBack)
  [void](Set-Prop $options 'forwardKey' $script:NewForward)
  Write-Settings $data
  Ok "Shortcuts saved in $Settings."
  $script:Changed = $true
} elseif ($script:NewBack -and -not $installed) {
  Warn 'The shortcuts are not saved: the mod is not installed. Set them in /config: backKey and forwardKey.'
}
if ($modLoads) { Info 'Start Claude Code without --plugin-dir for this folder: the mod loads by itself.' }

# ---------------------------------------------------------------- Result

Section 'Result'
if (-not $script:Failed) {
  Ok 'Everything is in place.'
  if ($script:Changed) { Info "Start a new Claude Code session, then check with /plugin that $ModName is active." }
  Info 'In a session, /read-from-top checks the same from inside Claude Code.'
  exit 0
} else {
  Warn 'Not everything is in place (see the marks above). Run install.ps1 again after fixing it.'
  exit 2
}
