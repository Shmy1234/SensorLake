Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (-not ('PortableZipIntegrity' -as [type])) {
    Add-Type -Path "$PSScriptRoot\PortableZipIntegrity.cs" -ErrorAction Stop
}

function Write-PortableArchive($stream, [string[]]$sources) {
    $archive = [IO.Compression.ZipArchive]::new($stream, 'Create', $true)
    try {
        foreach ($source in $sources) {
            $name = [IO.Path]::GetFileName($source)
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $source, $name) | Out-Null
        }
    } finally { $archive.Dispose() }
}

function Get-StreamDigest($stream) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [Convert]::ToBase64String($sha.ComputeHash($stream)) }
    finally { $sha.Dispose(); $stream.Dispose() }
}

function Get-CentralOffset($reader, $count) {
    $stream = $reader.BaseStream
    $stream.Position = $stream.Length - 22
    if ($reader.ReadUInt32() -ne 0x06054b50 -or $reader.ReadUInt32() -ne 0 -or
        $reader.ReadUInt16() -ne $count -or $reader.ReadUInt16() -ne $count) {
        throw "Expected a single-volume portable ZIP without a comment"
    }
    $size = $reader.ReadUInt32()
    $offset = $reader.ReadUInt32()
    if ($reader.ReadUInt16() -ne 0 -or $offset + $size -ne $stream.Length - 22) {
        throw "Invalid central directory bounds"
    }
    $offset
}

function Assert-EntryCrc($reader, $offset, $entry) {
    $stream = $reader.BaseStream
    $stream.Position = $offset
    if ($reader.ReadUInt32() -ne 0x02014b50) { throw "Invalid central header" }
    $stream.Position = $offset + 16
    $crc = $reader.ReadUInt32()
    $stream.Position = $offset + 28
    $next = $offset + 46 + $reader.ReadUInt16() + $reader.ReadUInt16() + $reader.ReadUInt16()
    $stream.Position = $offset + 42
    $local = $reader.ReadUInt32()
    $stream.Position = $local
    if ($reader.ReadUInt32() -ne 0x04034b50) { throw "Invalid local header" }
    $stream.Position = $local + 14
    if ($reader.ReadUInt32() -ne $crc) { throw "CRC headers disagree: $($entry.FullName)" }
    $content = $entry.Open()
    try {
        if ([PortableZipIntegrity]::Compute($content) -ne $crc) {
            throw "CRC mismatch: $($entry.FullName)"
        }
    } finally { $content.Dispose() }
    $next
}

function Assert-PortableArchive($stream, [string[]]$sources) {
    $stream.Position = 0
    $archive = [IO.Compression.ZipArchive]::new($stream, 'Read', $true)
    try {
        $reader = [IO.BinaryReader]::new($stream, [Text.Encoding]::UTF8, $true)
        $offset = Get-CentralOffset $reader $archive.Entries.Count
        $expected = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
        foreach ($source in $sources) { $expected.Add([IO.Path]::GetFileName($source), $source) }
        foreach ($entry in $archive.Entries) {
            $name = $entry.FullName
            if (!$expected.ContainsKey($name)) { throw "Unexpected or duplicate entry: $name" }
            $offset = Assert-EntryCrc $reader $offset $entry
            $actual = Get-StreamDigest $entry.Open()
            if ($actual -cne (Get-StreamDigest ([IO.File]::OpenRead($expected[$name])))) {
                throw "Content mismatch: $name"
            }
            $expected.Remove($name) | Out-Null
        }
        if ($offset -ne $stream.Length - 22) { throw "Invalid central directory length" }
        if ($expected.Count) { throw "Missing entries: $($expected.Keys -join ', ')" }
    } finally { $reader.Dispose(); $archive.Dispose() }
}

function Publish-Portable([string[]]$sources, [string]$destination) {
    $required = @('sensorlake.exe', 'sensorlake-desktop.exe', 'LICENSE', 'README.md')
    $leaves = foreach ($source in $sources) { [IO.Path]::GetFileName($source) }
    if (Compare-Object $required $leaves -CaseSensitive) { throw "Invalid portable source list" }
    $candidate = "$destination.$([guid]::NewGuid()).tmp"
    $stream = [IO.File]::Open($candidate, 'CreateNew', 'ReadWrite', 'None')
    $published = $false
    try {
        try {
            Write-PortableArchive $stream $sources
            Assert-PortableArchive $stream $sources
        } finally { $stream.Dispose() }
        if ([IO.File]::Exists($destination)) {
            [IO.File]::Replace($candidate, $destination, [NullString]::Value)
        } else {
            [IO.File]::Move($candidate, $destination)
        }
        $published = $true
    } finally {
        if (!$published) { [IO.File]::Delete($candidate) }
    }
}
