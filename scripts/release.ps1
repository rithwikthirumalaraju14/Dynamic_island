<#
  Builds the PUBLIC release: a signed-for-updates installer plus the files the updater reads.

    .\scripts\release.ps1                                # notes from src\releaseNotes.json
    .\scripts\release.ps1 -Notes "Faster start, new Now playing screen"
    .\scripts\release.ps1 -Notes "..." -Publish        # also uploads it (see below)

  What it makes, in .\release\:
    My-Island-Setup-<version>.exe        the installer people download (unsigned for Windows: SmartScreen
                                         warns on first install; updates inside the app don't)
    My-Island-Setup-<version>.exe.sig    its update signature (made with D:\My-Island-Keys\update.key)
    latest.json                          what installed apps read to learn there's a new version
    remote.json                          the remote settings (kept from the last release if you edited it)

  The version comes from src-tauri\tauri.conf.json (keep package.json and Cargo.toml in step).
  This is a public build: no test expiry and no kill switch.

  -Publish does the outward-facing part with the GitHub CLI (gh), after asking you to confirm:
    1. creates the release v<version> on Kousal29/my-island-releases and uploads the installer, .sig
       and latest.json (apps use the GitHub copy as a fallback),
    2. puts latest.json and remote.json at the top of that repo, which is what
       https://updates.thegrandeur.studio serves.
  Without -Publish nothing leaves your PC.
#>
param(
  [string]$Notes = "",
  [string]$Repo = "Kousal29/my-island-releases",
  [string]$KeyFile = "D:\My-Island-Keys\update.key",
  [switch]$Publish
)

$ErrorActionPreference = "Continue"
Set-Location (Split-Path $PSScriptRoot -Parent)

if (-not (Test-Path $KeyFile)) { throw "Update signing key not found at $KeyFile" }
$conf = Get-Content src-tauri\tauri.conf.json -Raw | ConvertFrom-Json
$version = $conf.version
$pkgVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version
$cargoVersion = (Select-String -Path src-tauri\Cargo.toml -Pattern '^version\s*=\s*"([^"]+)"' | Select-Object -First 1).Matches.Groups[1].Value
if ($pkgVersion -ne $version -or $cargoVersion -ne $version) { throw "Versions disagree: tauri.conf.json $version, package.json $pkgVersion, Cargo.toml $cargoVersion" }
# Release notes: src\releaseNotes.json is the one place to write them (the app shows the same list
# under "What's new"). -Notes overrides it.
$entry = (Get-Content src\releaseNotes.json -Raw -Encoding utf8 | ConvertFrom-Json) | Where-Object { $_.version -eq $version } | Select-Object -First 1
if (-not $Notes) {
  if (-not $entry) { throw "No release notes for $version. Add an entry to src\releaseNotes.json (or pass -Notes)." }
  $Notes = ($entry.items | ForEach-Object { "- $_" }) -join "`n"
}
$ghNotes = if ($entry -and $entry.title) { "## $($entry.title)`n`n$Notes" } else { $Notes }
# Passed to gh as a file: notes with quote marks get mangled on PowerShell 5.1's command line.
$notesFile = Join-Path $env:TEMP "my-island-notes-$version.md"
[IO.File]::WriteAllText($notesFile, $ghNotes, (New-Object Text.UTF8Encoding($false)))
Write-Host "Building My Island $version (public build)" -ForegroundColor Cyan

# A public build: nothing test-related compiled in.
Remove-Item Env:\MY_ISLAND_BETA_EXPIRES, Env:\MY_ISLAND_BETA_URL -ErrorAction SilentlyContinue
$env:MY_ISLAND_FEEDBACK_URL = "https://github.com/$Repo/issues/new?title=Feedback"
$env:TAURI_SIGNING_PRIVATE_KEY = $KeyFile   # a path works here
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""

cargo clean -p my-island --release --manifest-path src-tauri/Cargo.toml *> $null
npx tauri build --bundles nsis
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed (exit $LASTEXITCODE)" -ForegroundColor Red; exit $LASTEXITCODE }

$built = Get-ChildItem "src-tauri\target\release\bundle\nsis\*_${version}_x64-setup.exe" | Select-Object -First 1
if (-not $built) { throw "Installer for $version not found in src-tauri\target\release\bundle\nsis" }
$sigFile = "$($built.FullName).sig"
if (-not (Test-Path $sigFile)) { throw "No .sig next to the installer. Is createUpdaterArtifacts on and the key readable?" }

New-Item -ItemType Directory -Force release | Out-Null
$name = "My-Island-Setup-$version.exe"
Copy-Item $built.FullName "release\$name" -Force
Copy-Item $sigFile "release\$name.sig" -Force

$signature = (Get-Content $sigFile -Raw).Trim()
$latest = [ordered]@{
  version   = $version
  notes     = $Notes
  pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $signature
      url       = "https://github.com/$Repo/releases/download/v$version/$name"
    }
  }
}
# UTF-8 *without* a byte-order mark: with one (what Set-Content -Encoding UTF8 writes on Windows
# PowerShell 5) the updater can't read the file and silently finds no update.
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path (Get-Location) "release\latest.json"), ($latest | ConvertTo-Json -Depth 6), $utf8)
# The same installer under a name that never changes: the website's download button points at
# .../releases/latest/download/My-Island-Setup.exe, which always gets the newest one.
Copy-Item "release\$name" "release\My-Island-Setup.exe" -Force
# Keep a remote.json you already edited; start from the template the first time.
if (-not (Test-Path release\remote.json)) { Copy-Item release-assets\remote.json release\remote.json }

Write-Host ""
Write-Host "Done. Files in .\release\:" -ForegroundColor Green
Get-ChildItem release | ForEach-Object { "  {0}  ({1:N1} MB)" -f $_.Name, ($_.Length / 1MB) }

if (-not $Publish) {
  Write-Host "`nNothing was uploaded. Run again with -Publish when you're ready, or upload by hand." -ForegroundColor Yellow
  exit 0
}

Write-Host "`nAbout to publish $version to https://github.com/$Repo (public)." -ForegroundColor Yellow
$ok = Read-Host "Type YES to continue"
if ($ok -ne "YES") { Write-Host "Cancelled."; exit 0 }

gh release create "v$version" "release\$name" "release\$name.sig" "release\latest.json" "release\My-Island-Setup.exe" --repo $Repo --title "My Island $version" --notes-file $notesFile
if ($LASTEXITCODE -ne 0) { Write-Host "gh release create failed" -ForegroundColor Red; exit $LASTEXITCODE }

# The same two small files at the top of the repo: that's what updates.thegrandeur.studio serves.
foreach ($f in "latest.json", "remote.json") {
  $bytes = [System.IO.File]::ReadAllBytes((Resolve-Path "release\$f"))
  $b64 = [Convert]::ToBase64String($bytes)
  $sha = gh api "repos/$Repo/contents/$f" --jq .sha 2>$null
  $args2 = @("api", "-X", "PUT", "repos/$Repo/contents/$f", "-f", "message=Update $f for $version", "-f", "content=$b64")
  if ($sha) { $args2 += @("-f", "sha=$sha") }
  gh @args2 | Out-Null
  if ($LASTEXITCODE -ne 0) { Write-Host "Couldn't update $f in the repo" -ForegroundColor Red }
}
# GitHub's Sponsor button for the repo (needs GitHub Sponsors enabled for the account).
if (Test-Path release-assets\FUNDING.yml) {
  $b64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Resolve-Path "release-assets\FUNDING.yml")))
  $sha = gh api "repos/$Repo/contents/.github/FUNDING.yml" --jq .sha 2>$null
  $args3 = @("api", "-X", "PUT", "repos/$Repo/contents/.github/FUNDING.yml", "-f", "message=Sponsor button", "-f", "content=$b64")
  if ($sha) { $args3 += @("-f", "sha=$sha") }
  gh @args3 | Out-Null
}
Write-Host "Published $version." -ForegroundColor Green
