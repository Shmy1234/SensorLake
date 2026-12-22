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

function Assert-EntryFormat($reader, $name, $central) {
    if ($central) {
        if ($reader.ReadUInt32() -ne 0x02014b50) { throw "Invalid central header: $name" }
        if ($reader.ReadUInt16() -ne 20) { throw "Unexpected ZIP creator: $name" }
    } elseif ($reader.ReadUInt32() -ne 0x04034b50) { throw "Invalid local header: $name" }

    if ($reader.ReadUInt16() -ne 20 -or $reader.ReadUInt16() -ne 0 -or $reader.ReadUInt16() -ne 8) {
        throw "Expected ZIP 2.0, no flags and Deflate: $name"
    }
}

function Read-EntryHeader($reader, $name, $central, $localOffset) {
    Assert-EntryFormat $reader $name $central
    $header = @{
        Timestamp = $reader.ReadUInt32()
        Crc = $reader.ReadUInt32()
        Compressed = $reader.ReadUInt32()
        Size = $reader.ReadUInt32()
    }
    if ($reader.ReadUInt16() -ne $name.Length -or $reader.ReadUInt16() -ne 0) {
        throw "Invalid name length or extra field: $name"
    }
    if ($central) { Assert-CentralFields $reader $localOffset $name }
    foreach ($byte in [Text.Encoding]::ASCII.GetBytes($name)) {
        if ($reader.ReadByte() -ne $byte) { throw "Invalid entry name: $name" }
    }
    $header
}

function Assert-CentralFields($reader, $localOffset, $name) {
    if ($reader.ReadUInt16() -ne 0 -or $reader.ReadUInt16() -ne 0 -or
        $reader.ReadUInt16() -ne 0 -or $reader.ReadUInt32() -ne 0) {
        throw "Unexpected entry comment, disk or attributes: $name"
    }
    if ($reader.ReadUInt32() -ne $localOffset) { throw "Invalid local offset: $name" }
}

function Assert-Entry($reader, $layout, $entry, $source) {
    $stream = $reader.BaseStream
    $name = $entry.FullName
    $stream.Position = $layout.Central
    $central = Read-EntryHeader $reader $name $true $layout.Local
    $layout.Central = $stream.Position
    $stream.Position = $layout.Local
    $local = Read-EntryHeader $reader $name $false $layout.Local
    if ($local.Crc -ne $central.Crc) { throw "CRC headers disagree: $name" }
    if ($local.Timestamp -ne $central.Timestamp -or $local.Compressed -ne $central.Compressed -or
        $local.Size -ne $central.Size -or $local.Size -ne [IO.FileInfo]::new($source).Length) {
        throw "Inconsistent entry metadata: $name"
    }
    $layout.Local = $stream.Position + $local.Compressed
    if ($layout.Local -gt $layout.Start) { throw "Entry overlaps central directory: $name" }
    $dataOffset = $stream.Position
    $content = $entry.Open()
    try {
        if ([PortableZipIntegrity]::Compute($content, $local.Size) -ne $central.Crc) {
            throw "CRC mismatch: $name"
        }
    } finally { $content.Dispose() }
    $actual = Get-StreamDigest $entry.Open()
    if ($actual -cne (Get-StreamDigest ([IO.File]::OpenRead($source)))) { throw "Content mismatch: $name" }
    $stream.Position = $dataOffset
    [PortableZipIntegrity]::CheckDeflate($stream, $source, $local.Compressed)
}

function Assert-PortableArchive($stream, [string[]]$sources) {
    $stream.Position = 0
    $archive = [IO.Compression.ZipArchive]::new($stream, 'Read', $true)
    try {
        $reader = [IO.BinaryReader]::new($stream, [Text.Encoding]::UTF8, $true)
        $offset = Get-CentralOffset $reader $sources.Count
        $layout = @{ Start = $offset; Central = $offset; Local = 0L }
        $expected = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
        foreach ($source in $sources) { $expected.Add([IO.Path]::GetFileName($source), $source) }
        foreach ($entry in $archive.Entries) {
            $name = $entry.FullName
            if (!$expected.ContainsKey($name)) { throw "Unexpected or duplicate entry: $name" }
            Assert-Entry $reader $layout $entry $expected[$name]
            $expected.Remove($name) | Out-Null
        }
        if ($layout.Local -ne $layout.Start -or $layout.Central -ne $stream.Length - 22) {
            throw "Invalid ZIP entry boundaries"
        }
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
