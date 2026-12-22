$ErrorActionPreference = "Stop"
. "$PSScriptRoot\portable.ps1"

function Assert-Preserved([string]$case) {
    $failed = $false
    try { Publish-Portable $files $zip } catch {
        if ($case -like '* CRC' -and $_.Exception.Message -notlike '*CRC*') { throw }
        $failed = $true
        Write-Host "$case rejected: $_"
    }
    if (!$failed) { throw "$case accepted" }
    $count = 5
    if ($before) {
        $count++
        if ((Get-FileHash -LiteralPath $zip).Hash -ne $before) { throw "$case changed ZIP" }
    } elseif (Test-Path -LiteralPath $zip) { throw "$case published ZIP" }
    if (!(Test-Path -LiteralPath $sentinel) -or @(Get-ChildItem -LiteralPath $dir -Force).Count -ne $count) {
        throw "$case left unexpected files or removed the sentinel"
    }
}

function Write-BadCrc($stream, $sources, $case) {
    & $writer $stream $sources
    $reader = [IO.BinaryReader]::new($stream, [Text.Encoding]::UTF8, $true)
    try {
        $stream.Position = $stream.Length - 6
        $central = $reader.ReadUInt32()
        $stream.Position = $central + 42
        $local = $reader.ReadUInt32()
        $offsets = switch ($case) {
            'central' { $central + 16 }
            'local' { $local + 14 }
            'both' { $central + 16; $local + 14 }
        }
        foreach ($offset in $offsets) {
            $stream.Position = $offset
            $byte = $reader.ReadByte()
            $stream.Position = $offset
            $stream.WriteByte($byte -bxor 1)
        }
    } finally { $reader.Dispose() }
}

function Test-BadCrc {
    $writer = ${function:Write-PortableArchive}
    & {
        function Write-PortableArchive($stream, $sources) { Write-BadCrc $stream $sources $field }
        foreach ($field in 'central', 'local', 'both') { Assert-Preserved "$field CRC" }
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
    $before = $null
    Test-BadCrc
    Publish-Portable $files $zip
    $before = (Get-FileHash -LiteralPath $zip).Hash
    Test-BadCrc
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
