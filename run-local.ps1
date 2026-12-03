$ErrorActionPreference = 'Stop'

$repoRoot = $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$frontendRoot = Join-Path $repoRoot 'frontend'
$runtimeRoot = Join-Path $env:TEMP 'education-erp-local'
$pidFile = Join-Path $runtimeRoot 'processes.json'

New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$env:DJANGO_DEBUG = '1'

Push-Location $backendRoot
try {
    python manage.py migrate --noinput
    if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
    python manage.py seed_wadia --if-empty
    if ($LASTEXITCODE -ne 0) { throw 'Demo data setup failed.' }
}
finally {
    Pop-Location
}

$started = [System.Collections.Generic.List[object]]::new()
$health = $null
try { $health = Invoke-RestMethod 'http://127.0.0.1:8012/healthz' -TimeoutSec 8 } catch {}
if (-not $health.ready) {
    $backend = Start-Process -FilePath 'python' `
        -ArgumentList @('manage.py', 'runserver', '127.0.0.1:8012', '--noreload') `
        -WorkingDirectory $backendRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot 'backend.log') `
        -RedirectStandardError (Join-Path $runtimeRoot 'backend-error.log')
    $started.Add(@{ id = $backend.Id; name = 'backend' })
}

$frontendReady = $false
try {
    $null = Invoke-WebRequest 'http://127.0.0.1:5173/education/erp/' -TimeoutSec 8
    $frontendReady = $true
} catch {}
if (-not $frontendReady) {
    $frontend = Start-Process -FilePath 'node' `
        -ArgumentList @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173') `
        -WorkingDirectory $frontendRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot 'frontend.log') `
        -RedirectStandardError (Join-Path $runtimeRoot 'frontend-error.log')
    $started.Add(@{ id = $frontend.Id; name = 'frontend' })
}

$started | ConvertTo-Json | Set-Content -Path $pidFile -Encoding utf8
$deadline = (Get-Date).AddSeconds(20)
do {
    try { $health = Invoke-RestMethod 'http://127.0.0.1:8012/healthz' -TimeoutSec 3 } catch { $health = $null }
    if ($health.ready) { break }
    Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)
if (-not $health.ready) { throw "Django did not start. See logs in $runtimeRoot." }

$deadline = (Get-Date).AddSeconds(20)
do {
    try { $null = Invoke-WebRequest 'http://127.0.0.1:5173/education/erp/' -TimeoutSec 3; $frontendReady = $true } catch { $frontendReady = $false }
    if ($frontendReady) { break }
    Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)
if (-not $frontendReady) { throw "Vite did not start. See logs in $runtimeRoot." }

Write-Host 'Education ERP is available at http://127.0.0.1:5173/education/erp/'
Write-Host 'Backend health: http://127.0.0.1:8012/healthz'
if ($started.Count) {
    Write-Host "Started local process IDs: $(($started | ForEach-Object { $_.id }) -join ', ')"
}
