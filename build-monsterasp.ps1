# Build & Package All-in-One MonsterASP.NET Deployment Bundle
$ErrorActionPreference = "Stop"

Write-Host "[1/4] Building React Frontend..." -ForegroundColor Cyan
Push-Location d:\bill_calculator\frontend
npm run build
Pop-Location

Write-Host "[2/4] Copying frontend/dist -> monsterasp-deploy/public..." -ForegroundColor Cyan
$pubDir = "d:\bill_calculator\monsterasp-deploy\public"
if (Test-Path $pubDir) { Remove-Item -Recurse -Force $pubDir }
Copy-Item -Recurse -Force "d:\bill_calculator\frontend\dist" $pubDir

Write-Host "[3/4] Installing production Node.js packages in monsterasp-deploy..." -ForegroundColor Cyan
Push-Location d:\bill_calculator\monsterasp-deploy
npm install --omit=dev
Pop-Location

Write-Host "[4/4] Creating d:\bill_calculator\monsterasp-deploy.zip..." -ForegroundColor Cyan
$zipPath = "d:\bill_calculator\monsterasp-deploy.zip"
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
Compress-Archive -Path "d:\bill_calculator\monsterasp-deploy\*" -DestinationPath $zipPath -Force

Write-Host "`nDONE! Ready to upload to MonsterASP.NET wwwroot:" -ForegroundColor Green
Write-Host "  $zipPath" -ForegroundColor Yellow
