$project = Split-Path -Parent $PSScriptRoot
$secretFile = Join-Path $project '.wrangler\pi-d1-token.dpapi'
$urlFile = Join-Path $project '.wrangler\pi-d1-url.txt'
$env:LANGUAGE_DRILL_D1_URL = (Get-Content -LiteralPath $urlFile -Raw -ErrorAction Stop).Trim()
$protectedToken = Get-Content -LiteralPath $secretFile -Raw -ErrorAction Stop
$secret = ConvertTo-SecureString -String $protectedToken.Trim() -ErrorAction Stop
$env:LANGUAGE_DRILL_D1_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
Push-Location -LiteralPath $project
try {
    pi.cmd --approve --no-session
} finally {
    Pop-Location
    Remove-Item Env:LANGUAGE_DRILL_D1_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:LANGUAGE_DRILL_D1_URL -ErrorAction SilentlyContinue
}
