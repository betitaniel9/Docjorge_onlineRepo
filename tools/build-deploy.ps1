<#
  Builds the copy of the site to put online.

      powershell -ExecutionPolicy Bypass -File tools\build-deploy.ps1

  Creates:
    dist\docjorge-deploy\docjorge\            the website (upload what is inside it)
    dist\docjorge-deploy\install\online_repo.sql
    dist\docjorge-deploy\DEPLOY.md            step-by-step guide
    dist\docjorge-deploy-YYYY-MM-DD.zip       all of the above in one file

  Only the files the live site needs are copied (an allow-list), so notes,
  tools and your local uploads never end up online. api\config.php is
  replaced by the production version (tools\deploy\config.php).
#>
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Dist = Join-Path $Root 'dist'
$Pkg = Join-Path $Dist 'docjorge-deploy'
$Site = Join-Path $Pkg 'docjorge'
$Stamp = Get-Date -Format 'yyyy-MM-dd'
function Write-Line([string]$text, [string]$color = 'Gray') { Write-Host $text -ForegroundColor $color }

# ---------- start clean (only ever inside dist\) ----------
if (Test-Path $Pkg) {
  if ((Resolve-Path $Pkg).Path -notlike "$Dist\docjorge-deploy") { throw "Refusing to delete $Pkg" }
  Remove-Item -LiteralPath $Pkg -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Site, (Join-Path $Pkg 'install') | Out-Null

# ---------- the website: allow-list ----------
$files = @('index.html', 'login.html', 'share.html', '.htaccess')
$folders = @('pages', 'assets', 'api')
foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $Root $f) -Destination $Site }
foreach ($d in $folders) { Copy-Item -LiteralPath (Join-Path $Root $d) -Destination $Site -Recurse }
# anything in those folders that isn't part of the site
Get-ChildItem $Site -Recurse -File -Force | Where-Object { $_.Extension -in '.md', '.ps1', '.log', '.bak', '.sql', '.zip' -or $_.Name -like '*.tmp' } |
  ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }

# production settings
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'deploy\config.php') -Destination (Join-Path $Site 'api\config.php') -Force

# empty, private upload folder
New-Item -ItemType Directory -Force -Path (Join-Path $Site 'storage') | Out-Null
Copy-Item -LiteralPath (Join-Path $Root 'storage\.htaccess') -Destination (Join-Path $Site 'storage\.htaccess')

# ---------- database script for a web host ----------
# Hosts give you an existing database, so the "DROP/CREATE DATABASE" and "USE" lines are removed:
# the script only adds tables to the database you import it into.
$sql = [IO.File]::ReadAllText((Join-Path $Root 'database\online_repo.sql'))
$sql = [regex]::Replace($sql, '(?m)^\s*(DROP DATABASE IF EXISTS|CREATE DATABASE|USE)\s+online_repo\b[^;]*;\s*$\r?\n?', '')
$sql = [regex]::Replace($sql, '(?ms)^--  Import in XAMPP:.*?^--  \(all users, files, schedules, albums\) and starts fresh\.\s*$',
  "--  On your web host: open phpMyAdmin, choose YOUR database, Import this file.`r`n--  It only adds tables; it never deletes a database. See DEPLOY.md.")
if ($sql -match 'DROP DATABASE|CREATE DATABASE') { throw 'The database script still creates or drops a database.' }
[IO.File]::WriteAllText((Join-Path $Pkg 'install\online_repo.sql'), $sql, (New-Object Text.UTF8Encoding $false))

# ---------- guide ----------
$guide = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'deploy\DEPLOY.md'))
$guide = $guide -replace '^# Putting the Doc Jorge site online', "# Putting the Doc Jorge site online`r`n`r`n_Package built $Stamp._"
[IO.File]::WriteAllText((Join-Path $Pkg 'DEPLOY.md'), $guide, (New-Object Text.UTF8Encoding $false))

# ---------- checks ----------
$problems = @()
$cfg = Get-Content (Join-Path $Site 'api\config.php') -Raw
if ($cfg -notmatch "'allow_live_server' => false") { $problems += 'config.php: allow_live_server is not false' }
if ($cfg -match "'root'") { $problems += 'config.php mentions the root database user' }
foreach ($bad in 'tools', 'dist', 'database', 'docs') { if (Test-Path (Join-Path $Site $bad)) { $problems += "$bad\ was copied" } }
$stray = Get-ChildItem (Join-Path $Site 'storage') -Recurse -Force | Where-Object { $_.Name -ne '.htaccess' }
if ($stray) { $problems += 'storage\ is not empty' }
foreach ($must in '.htaccess', 'api\.htaccess', 'storage\.htaccess', 'api\index.php', 'api\file.php', 'pages\account.html') {
  if (-not (Test-Path (Join-Path $Site $must))) { $problems += "missing $must" }
}
if ($problems) { $problems | ForEach-Object { Write-Line "PROBLEM: $_" 'Red' }; exit 1 }

# ---------- zip ----------
$Zip = Join-Path $Dist "docjorge-deploy-$Stamp.zip"
if (Test-Path $Zip) { Remove-Item -LiteralPath $Zip -Force }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
# Built entry by entry with "/" in paths: web hosts (Linux) unzip "\" paths into odd file names.
$archive = [IO.Compression.ZipFile]::Open($Zip, [IO.Compression.ZipArchiveMode]::Create)
try {
  Get-ChildItem $Pkg -Recurse -File -Force | ForEach-Object {     # -Force keeps the .htaccess files
    $entry = 'docjorge-deploy/' + $_.FullName.Substring($Pkg.Length + 1).Replace('\', '/')
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $entry, [IO.Compression.CompressionLevel]::Optimal)
  }
} finally { $archive.Dispose() }

$count = (Get-ChildItem $Site -Recurse -File -Force).Count
$size = '{0:N0} KB' -f ((Get-Item $Zip).Length / 1KB)
Write-Line "Deployment package ready ($count website files)." 'Green'
Write-Line "  Folder: $Pkg"
Write-Line "  Zip:    $Zip  ($size)"
Write-Line "  Next:   read DEPLOY.md inside it." 'Cyan'
