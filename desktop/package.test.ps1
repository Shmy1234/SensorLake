$ErrorActionPreference = "Stop"
. "$PSScriptRoot\portable.ps1"

function Assert-Preserved([string]$case) {
    $failed = $false
    try { Publish-Portable $files $zip } catch {
        $failed = $true
        Write-Host "$case rejected: $_"
    }
    if (!$failed) { throw "$case accepted" }
    if ((Get-FileHash -LiteralPath $zip).Hash -ne $before) { throw "$case changed ZIP" }
    if (!(Test-Path -LiteralPath $sentinel) -or @(Get-ChildItem -LiteralPath $dir -Force).Count -ne 6) {
        throw "$case left unexpected files or removed the sentinel"
    }
}

function Test-BadArchive([string]$case, [string[]]$names) {
    function Write-PortableArchive($stream, $sources) {
        if (!$names) { $stream.WriteByte(42); return }
        $archive = [IO.Compression.ZipArchive]::new($stream, 'Create', $true)
        try {
            foreach ($name in $names) {
                $entry = $archive.CreateEntry($name).Open()
                try {
                    $value = if ($case -eq 'corrupt' -and $name -eq 'LICENSE') { 2 } else { 1 }
                    $entry.WriteByte($value)
                } finally { $entry.Dispose() }
            }
        } finally { $archive.Dispose() }
    }
    Assert-Preserved $case
}

$dir = Join-Path $env:TEMP "Portable tests $([guid]::NewGuid())"
New-Item -ItemType Directory -Path $dir | Out-Null
try {
    $zip = "$dir\SensorLake portable.zip"
    $sentinel = "$zip.unrelated.tmp"
    [IO.File]::WriteAllText($sentinel, 'keep')
    $names = @('sensorlake.exe', 'sensorlake-desktop.exe', 'LICENSE', 'README.md')
    $files = foreach ($name in $names) {
        [IO.File]::WriteAllBytes("$dir\$name", @(1))
        "$dir\$name"
    }
    Publish-Portable $files $zip
    $before = (Get-FileHash -LiteralPath $zip).Hash
    foreach ($path in @($files[0], $zip)) {
        $share = if ($path -eq $zip) { 'Read' } else { 'None' }
        $lock = [IO.File]::Open($path, 'Open', 'Read', $share)
        try { Assert-Preserved "Locked $path" } finally { $lock.Dispose() }
    }
    Test-BadArchive 'malformed' @()
    Test-BadArchive 'missing' $names[0..2]
    Test-BadArchive 'duplicate' ($names[0..2] + 'LICENSE')
    Test-BadArchive 'nested' ($names[0..2] + 'docs/README.md')
    Test-BadArchive 'corrupt' $names
    [IO.File]::WriteAllBytes($files[0], @(3))
    Publish-Portable $files $zip
    Expand-Archive -LiteralPath $zip -DestinationPath "$dir\Clean install"
    foreach ($name in $names) {
        if ((Get-FileHash "$dir\Clean install\$name").Hash -ne (Get-FileHash "$dir\$name").Hash) {
            throw "Wrong bytes in $name"
        }
    }
    Write-Output "First publish, preservation and replacement passed"
} finally {
    Remove-Item -LiteralPath $dir -Recurse -Force
}
