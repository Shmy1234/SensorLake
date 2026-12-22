using System;
using System.IO;
using System.IO.Compression;

public static class PortableZipIntegrity
{
    static readonly uint[] Table = BuildTable();

    static uint[] BuildTable()
    {
        var table = new uint[256];
        for (uint i = 0; i < table.Length; i++)
        {
            uint value = i;
            for (int bit = 0; bit < 8; bit++)
                value = (value >> 1) ^ ((value & 1) == 0 ? 0u : 0xedb88320u);
            table[i] = value;
        }
        return table;
    }

    public static void CheckDeflate(Stream archive, string path, uint compressedSize)
    {
        using (var expected = new MemoryStream())
        {
            using (var input = File.OpenRead(path))
            using (var compressor = new DeflateStream(expected, CompressionLevel.Optimal, true))
                input.CopyTo(compressor);

            if (expected.Length != compressedSize)
                throw new InvalidDataException("Wrong compressed size: " + path);
            var buffer = new byte[65536];
            var bytes = expected.GetBuffer();
            int offset = 0;
            while (offset < expected.Length)
            {
                int count = archive.Read(buffer, 0, Math.Min(buffer.Length, (int)expected.Length - offset));
                if (count == 0) throw new EndOfStreamException();
                for (int i = 0; i < count; i++)
                    if (buffer[i] != bytes[offset + i])
                        throw new InvalidDataException("Unexpected Deflate data: " + path);
                offset += count;
            }
        }
    }

    public static uint Compute(Stream content, long expectedSize)
    {
        uint crc = uint.MaxValue;
        var buffer = new byte[65536];
        int count;
        while ((count = content.Read(buffer, 0, buffer.Length)) > 0)
        {
            expectedSize -= count;
            for (int i = 0; i < count; i++)
                crc = Table[(crc ^ buffer[i]) & 255] ^ (crc >> 8);
        }
        if (expectedSize != 0) throw new InvalidDataException("Wrong decompressed size");
        return ~crc;
    }
}
