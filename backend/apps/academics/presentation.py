import io
import struct

import olefile


def legacy_stream(content):
    with olefile.OleFileIO(io.BytesIO(content)) as document:
        if not document.exists("PowerPoint Document"):
            raise ValueError("Missing PowerPoint document stream.")
        stream = document.openstream("PowerPoint Document")
        return stream.read(25 * 1024 * 1024 + 1)


def legacy_slides(content):
    stream = legacy_stream(content)
    slides = []

    def scan(begin, end, depth, lines=None):
        while begin + 8 <= end and len(slides) < 60:
            flags, kind, length = struct.unpack_from("<HHI", stream, begin)
            start = begin + 8
            stop = start + length
            if stop > end:
                break
            if kind == 1006 and depth < 24:
                slide = []
                slides.append(slide)
                scan(start, stop, depth + 1, slide)
            elif flags & 15 == 15 and depth < 24:
                scan(start, stop, depth + 1, lines)
            elif lines is not None and kind in (4000, 4008) and len(lines) < 80:
                encoding = "utf-16-le" if kind == 4000 else "latin-1"
                value = stream[start:min(stop, start + 8192)].decode(encoding, errors="replace").strip()
                if value:
                    lines.append(value)
            begin = stop

    scan(0, len(stream), 0)
    return slides
