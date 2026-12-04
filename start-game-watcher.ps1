$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'SC-Ulanzi-Watcher'
$log = Join-Path $dir 'watcher.log'
$created = $false
$mutex = [System.Threading.Mutex]::new($true, 'Local\SCUlanziGameWatcher', [ref]$created)
if (-not $created) { $mutex.Dispose(); exit 0 }
try {
  $config = Get-Content -LiteralPath (Join-Path $dir 'config.json') -Raw | ConvertFrom-Json
  function Unprotect([string]$encrypted) {
    $secure = ConvertTo-SecureString $encrypted
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  }
  $env:SC_TELEMETRY_TOKEN = Unprotect $config.token
  $env:SC_BRIDGE_KEY = Unprotect $config.bridgeKey
  $env:SC_TELEMETRY_URL = $config.telemetryUrl
  $env:SC_SOKREN_EXE = $config.sokren
  & $config.node (Join-Path $config.root 'game-watcher.js') *>> $log
  if ($LASTEXITCODE -ne 0) { throw "Watcher exited with code $LASTEXITCODE. See $log." }
} catch {
  $message = "SC Ulanzi watcher failed: $($_.Exception.Message)"
  Add-Content -LiteralPath $log -Value ("{0} {1}" -f (Get-Date -Format o), $message)
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($message, 'SC Ulanzi Watcher') | Out-Null
} finally {
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
