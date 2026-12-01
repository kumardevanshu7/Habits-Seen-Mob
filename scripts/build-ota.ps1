param(
  [string]$VersionName = "",
  [string]$Notes = "Verified Android APK update",
  [switch]$NoBump
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$gradlePath = Join-Path $Root "android\app\build.gradle"
$gradleText = Get-Content $gradlePath -Raw

if ($gradleText -notmatch 'versionCode\s+(\d+)') {
  throw "Could not find versionCode in android/app/build.gradle"
}
$currentCode = [int]$Matches[1]

if ($gradleText -notmatch 'versionName\s+"([^"]+)"') {
  throw "Could not find versionName in android/app/build.gradle"
}
$currentName = $Matches[1]

$nextCode = if ($NoBump) { $currentCode } else { $currentCode + 1 }
if (-not $VersionName) {
  if ($NoBump) {
    $VersionName = $currentName
  } else {
    $parts = $currentName.Split('.')
    if ($parts.Count -eq 3 -and ($parts[2] -as [int]) -ne $null) {
      $VersionName = "$($parts[0]).$($parts[1]).$([int]$parts[2] + 1)"
    } else {
      $VersionName = $currentName
    }
  }
}

if (-not $NoBump) {
  $gradleText = [regex]::Replace($gradleText, 'versionCode\s+\d+', "versionCode $nextCode", 1)
  $gradleText = [regex]::Replace($gradleText, 'versionName\s+"[^"]+"', "versionName `"$VersionName`"", 1)
  Set-Content -Path $gradlePath -Value $gradleText -NoNewline
  Write-Host "Updated build.gradle -> versionCode=$nextCode, versionName=$VersionName"
}

$shortSha = (git rev-parse --short HEAD).Trim()
$utcNow = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")

$manifestDir = Join-Path $Root "public\apk"
if (-not (Test-Path $manifestDir)) { New-Item -ItemType Directory -Path $manifestDir | Out-Null }

$manifest = @{
  versionCode = $nextCode
  versionName = $VersionName
  apkUrl      = "https://github.com/kumardevanshu7/Habits-Seen-Mob/releases/latest/download/HabitSeen.apk"
  notes       = $Notes
  commitSha   = $shortSha
  updatedAt   = $utcNow
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $manifestDir "version.json") -Value $manifest
Write-Host "Generated public/apk/version.json"

npm run build:cap
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx cap copy android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Push-Location (Join-Path $Root "android")
.\gradlew.bat assembleRelease assembleDebug
$gradleExit = $LASTEXITCODE
Pop-Location
if ($gradleExit -ne 0) { exit $gradleExit }

$releaseApk = Join-Path $Root "android\app\build\outputs\apk\release\HabitSeen.apk"
$debugApk = Join-Path $Root "android\app\build\outputs\apk\debug\HabitSeen.apk"
$sourceApk = if (Test-Path $releaseApk) { $releaseApk } else { $debugApk }

Copy-Item -Path $sourceApk -Destination (Join-Path $manifestDir "app-release.apk") -Force
Write-Host "Copied signed APK to public/apk/app-release.apk and $debugApk"
