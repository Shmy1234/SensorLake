Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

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

function Assert-PortableArchive($stream, [string[]]$sources) {
    $stream.Position = 0
    $archive = [IO.Compression.ZipArchive]::new($stream, 'Read', $true)
    try {
        $expected = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
        foreach ($source in $sources) { $expected.Add([IO.Path]::GetFileName($source), $source) }
        foreach ($entry in $archive.Entries) {
            $name = $entry.FullName
            if (!$expected.ContainsKey($name)) { throw "Unexpected or duplicate entry: $name" }
            $actual = Get-StreamDigest $entry.Open()
            if ($actual -cne (Get-StreamDigest ([IO.File]::OpenRead($expected[$name])))) {
                throw "Content mismatch: $name"
            }
            $expected.Remove($name) | Out-Null
        }
        if ($expected.Count) { throw "Missing entries: $($expected.Keys -join ', ')" }
    } finally { $archive.Dispose() }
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
