#Requires -Version 5.1
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $projectRoot 'runtime'
$staging = Join-Path $runtimeRoot '.install-node'
$destination = Join-Path $runtimeRoot 'node'
$ownsStaging = $false

try {
    if ($env:OS -ne 'Windows_NT') { throw 'This script supports Windows only.' }
    $version = (Get-Content -LiteralPath (Join-Path $projectRoot '.node-version') -Raw).Trim()
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid .node-version.' }
    $cpu = $env:PROCESSOR_ARCHITECTURE
    if ($env:PROCESSOR_ARCHITEW6432) { $cpu = $env:PROCESSOR_ARCHITEW6432 }
    switch ($cpu) {
        'AMD64' { $architecture = 'x64' }
        'ARM64' { $architecture = 'arm64' }
        default { throw "Unsupported Windows architecture: $cpu" }
    }
    if (Test-Path -LiteralPath $destination) {
        throw 'runtime/node already exists. Move it elsewhere before reinstalling.'
    }
    [void](New-Item -ItemType Directory -Path $runtimeRoot -Force)
    # A shared directory acts as a lock for both installers.
    [void](New-Item -ItemType Directory -Path $staging)
    $ownsStaging = $true
    $archiveName = "node-v$version-win-$architecture.zip"
    $archive = Join-Path $staging $archiveName
    $baseUrl = "https://nodejs.org/download/release/v$version"
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Write-Host "Downloading Node.js v$version (Windows $architecture)..."
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/SHASUMS256.txt" -OutFile (Join-Path $staging 'SHASUMS256.txt')
    $pattern = '^([a-fA-F0-9]{64})\s+' + [regex]::Escape($archiveName) + '$'
    $checksumLines = @(Get-Content -LiteralPath (Join-Path $staging 'SHASUMS256.txt') | Where-Object { $_ -match $pattern })
    if ($checksumLines.Count -ne 1) { throw 'The official checksum was not found uniquely.' }
    [void]($checksumLines[0] -match $pattern)
    $expectedHash = $Matches[1]
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/$archiveName" -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expectedHash) {
        throw 'SHA-256 verification failed. The runtime was not installed.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $staging
    $extracted = Join-Path $staging "node-v$version-win-$architecture"
    $node = Join-Path $extracted 'node.exe'
    $actualVersion = & $node --version
    if ($LASTEXITCODE -ne 0 -or $actualVersion -ne "v$version") { throw 'Node.js version verification failed.' }
    Move-Item -LiteralPath $extracted -Destination $destination
    Write-Host "Installed Node.js $actualVersion at $destination"
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    if ($ownsStaging) {
        # Resolve and verify the deletion target before recursive cleanup.
        $resolvedStaging = (Resolve-Path -LiteralPath $staging).ProviderPath
        if ($resolvedStaging -eq [IO.Path]::GetFullPath((Join-Path $runtimeRoot '.install-node'))) {
            Remove-Item -LiteralPath $resolvedStaging -Recurse -Force
        }
    }
}
