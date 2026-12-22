using System;
using System.IO;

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

    public static uint Compute(Stream content)
    {
        uint crc = uint.MaxValue;
        var buffer = new byte[65536];
        int count;
        while ((count = content.Read(buffer, 0, buffer.Length)) > 0)
            for (int i = 0; i < count; i++)
                crc = Table[(crc ^ buffer[i]) & 255] ^ (crc >> 8);
        return ~crc;
    }
}
