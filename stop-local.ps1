$pidFile = Join-Path (Join-Path $env:TEMP 'education-erp-local') 'processes.json'
if (-not (Test-Path -LiteralPath $pidFile)) {
    Write-Host 'No Education ERP processes were started by run-local.ps1.'
    exit 0
}

$processes = @(Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json)
foreach ($item in $processes) {
    Stop-Process -Id ([int]$item.id) -ErrorAction SilentlyContinue
}
Remove-Item -LiteralPath $pidFile -Force
Write-Host 'Stopped the local Education ERP processes.'
