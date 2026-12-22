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

function Resize-LastPayload($reader, $central, $local, $delta) {
    $stream = $reader.BaseStream
    $stream.Position = $central + 20
    $size = $reader.ReadUInt32() + $delta
    $stream.Position = $stream.Length - 6
    $directory = $reader.ReadUInt32()
    $stream.Position = $directory
    $tail = $reader.ReadBytes($stream.Length - $directory)
    $stream.Position = $directory + $delta
    $stream.Write($tail, 0, $tail.Length)
    $stream.SetLength($stream.Position)
    $writer = [IO.BinaryWriter]::new($stream, [Text.Encoding]::UTF8, $true)
    try {
        $stream.Position = $stream.Length - 6
        $writer.Write([uint32]($directory + $delta))
        $stream.Position = $central + $delta + 20
        $writer.Write([uint32]$size)
        $stream.Position = $local + 18
        $writer.Write([uint32]$size)
    } finally { $writer.Dispose() }
}

function Set-BadField($reader, $central, $local) {
    $stream = $reader.BaseStream
    $offsets = @()
    if ($side -ne 'central') { $offsets += $local + $field[1] }
    if ($side -ne 'local') { $offsets += $central + $field[2] }
    foreach ($offset in $offsets) {
        $stream.Position = $offset
        $byte = $reader.ReadByte()
        $stream.Position = $offset
        $stream.WriteByte($byte -bxor $field[3])
    }
}

function Write-BadHeader($stream, $sources) {
    & $writer $stream $sources
    $reader = [IO.BinaryReader]::new($stream, [Text.Encoding]::UTF8, $true)
    try {
        $stream.Position = $stream.Length - 6
        $central = $reader.ReadUInt32()
        for ($i = 0; $i -lt $index; $i++) {
            $stream.Position = $central + 28
            $central += 46 + $reader.ReadUInt16() + $reader.ReadUInt16() + $reader.ReadUInt16()
        }
        $stream.Position = $central + 42
        $local = $reader.ReadUInt32()
        if ($delta) { Resize-LastPayload $reader $central $local $delta }
        else { Set-BadField $reader $central $local }
        $fixture.changed = $true
    } finally { $reader.Dispose() }
}

function Assert-BadHeader($case) {
    $fixture = @{ changed = $false }
    Assert-Preserved $case
    if (!$fixture.changed) { throw "Header mutation failed" }
}

function Test-BadHeaders {
    $writer = ${function:Write-PortableArchive}
    $fields = @(
        ,@('CRC', 14, 16, 1)
        ,@('filename', 30, 46, 1)
        ,@('method', 8, 10, 1)
        ,@('encryption', 6, 8, 1)
        ,@('descriptor', 6, 8, 8)
        ,@('uncompressed size', 22, 24, 1)
        ,@('compressed size', 18, 20, 1)
        ,@('name length', 26, 28, 1)
        ,@('extra length', 28, 30, 1)
        ,@('version', 4, 6, 1)
    )
    $delta = 0
    & {
        function Write-PortableArchive($stream, $sources) { Write-BadHeader $stream $sources }
        for ($index = 0; $index -lt $names.Count; $index++) {
            foreach ($field in $fields) {
                foreach ($side in 'central', 'local', 'both') {
                    Assert-BadHeader "$($names[$index]) $side $($field[0])"
                }
            }
            $side = 'central'
            foreach ($field in @('local offset', 0, 42, 1), @('creator', 0, 4, 1),
                @('disk', 0, 34, 1), @('directory attribute', 0, 38, 16)) {
                Assert-BadHeader "$($names[$index]) $($field[0])"
            }
        }
        $index = $names.Count - 1
        foreach ($delta in -1, 1) { Assert-BadHeader "Resized final payload by $delta" }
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
                    $entry.Write([byte[]](2..8), 0, 7)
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
        [IO.File]::WriteAllBytes("$dir\$name", [byte[]](1..8))
        "$dir\$name"
    }
    $before = $null
    Test-BadHeaders
    Publish-Portable $files $zip
    $before = (Get-FileHash -LiteralPath $zip).Hash
    Test-BadHeaders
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
