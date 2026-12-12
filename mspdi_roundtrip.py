#!/usr/bin/env python
"""
Read a Microsoft Project XML (MSPDI) file with mpxj and write it back out as
normalized/validated MSPDI XML.

mpxj can only *read* MPP files - there is no MPPWriter class, so it cannot
produce a real .mpp file. If you need an actual .mpp, drive Microsoft Project
itself via COM automation (pywin32) instead.

Install:
    pip install mpxj

Usage:
    python mspdi_roundtrip.py input.xml output.xml
"""
import argparse
import sys

import jpype
import mpxj  # noqa: F401  (adds the MPXJ jar to the JVM classpath)


def convert(input_path: str, output_path: str) -> None:
    from org.mpxj.reader import UniversalProjectReader
    from org.mpxj.writer import FileFormat, UniversalProjectWriter

    project = UniversalProjectReader().read(input_path)
    if project is None:
        raise ValueError(f"mpxj could not recognize '{input_path}' as a project file")

    UniversalProjectWriter(FileFormat.MSPDI).write(project, output_path)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="Path to the source Microsoft Project XML file")
    parser.add_argument("output", help="Path to write the normalized MSPDI XML file to")
    args = parser.parse_args()

    jpype.startJVM()
    try:
        convert(args.input, args.output)
    finally:
        jpype.shutdownJVM()

    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
