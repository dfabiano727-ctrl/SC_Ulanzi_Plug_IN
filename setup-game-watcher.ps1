$ErrorActionPreference = 'Stop'
try {
  $root = $PSScriptRoot
  try {
    $existingWatcher = [System.Threading.Mutex]::OpenExisting('Local\SCUlanziGameWatcher')
    $existingWatcher.Dispose()
    throw 'The watcher is already running. Sign out and sign back in after removing its Startup shortcut before changing its settings.'
  } catch [System.Threading.WaitHandleCannotBeOpenedException] { }
  $node = (Get-Command node.exe -ErrorAction Stop).Source
  if (-not (Test-Path -LiteralPath (Join-Path $root 'game-watcher.js'))) { throw 'game-watcher.js is missing.' }
  if (-not (Test-Path -LiteralPath (Join-Path $root 'telemetry-bridge.js'))) { throw 'telemetry-bridge.js is missing.' }
  $defaultSokren = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Git Projects\sc-telemetry-web.exe'
  Write-Host "Sokren executable (press Enter for $defaultSokren):"
  $sokren = Read-Host
  if (-not $sokren) { $sokren = $defaultSokren }
  $sokren = $sokren.Trim().Trim('"')
  if (-not (Test-Path -LiteralPath $sokren -PathType Leaf)) { throw 'Sokren executable not found. Run setup again with the correct path.' }
  $sokren = (Resolve-Path -LiteralPath $sokren).Path
  $token = Read-Host 'Paste your Sokren external token (input hidden)' -AsSecureString
  $key = Read-Host 'Paste the existing bridge key used in Ulanzi Studio (input hidden)' -AsSecureString
  if ($token.Length -eq 0 -or $key.Length -lt 24) { throw 'Token is empty or bridge key is shorter than 24 characters.' }
  $dir = Join-Path $env:LOCALAPPDATA 'SC-Ulanzi-Watcher'
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir | Out-Null
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = Get-Acl -LiteralPath $dir
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.SetAccessRule($rule)
    Set-Acl -LiteralPath $dir -AclObject $acl
  }
  $configPath = Join-Path $dir 'config.json'
  $startup = [Environment]::GetFolderPath('Startup')
  $shortcutPath = Join-Path $startup 'SC Ulanzi Game Watcher.lnk'
  $launcher = Join-Path $root 'start-game-watcher.ps1'
  if (-not (Test-Path -LiteralPath $launcher)) { throw 'start-game-watcher.ps1 is missing.' }
  $shell = New-Object -ComObject WScript.Shell
  if (Test-Path -LiteralPath $shortcutPath) {
    $oldShortcut = $shell.CreateShortcut($shortcutPath)
    if ($oldShortcut.Arguments -notlike "*`"$launcher`"*") {
      throw "A different shortcut already exists at $shortcutPath; it was not changed."
    }
  }
  if (Test-Path -LiteralPath $configPath) {
    $answer = Read-Host 'Existing watcher settings found. Replace them? Type YES to continue'
    if ($answer -cne 'YES') { throw 'Setup cancelled; existing settings were not changed.' }
  }
  $config = @{
    root = $root; node = $node; sokren = $sokren; telemetryUrl = 'http://127.0.0.1:8743'
    token = ConvertFrom-SecureString $token
    bridgeKey = ConvertFrom-SecureString $key
  }
  $config | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = Join-Path $PSHOME 'powershell.exe'
  $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcher`""
  $shortcut.WorkingDirectory = $root
  $shortcut.Description = 'Start the Star Citizen Ulanzi game watcher'
  $shortcut.Save()
  Start-Process -FilePath $shortcut.TargetPath -ArgumentList $shortcut.Arguments -WindowStyle Hidden
  Write-Host 'Setup complete. Watcher startup was requested; check the log to confirm it started.'
  Write-Host 'The watcher will also start at Windows sign-in.'
  Write-Host 'Keep this project folder and Sokren executable in their current locations.'
  Write-Host "Logs: $dir\watcher.log"
} catch {
  Write-Error $_
  exit 1
}
