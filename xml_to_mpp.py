#!/usr/bin/env python
"""
Convert a Microsoft Project XML (MSPDI) file into a native .mpp file using
the Aspose.Tasks for .NET library via pythonnet.

Aspose.Tasks is a commercial library (https://products.aspose.com/tasks/net/).
Without a license file applied, it runs in evaluation mode, which limits the
number of tasks/resources saved and/or stamps an evaluation watermark into
the output file. Pass --license with a path to a valid .lic file to remove
those limits.

Install:
    pip install pythonnet

Requires lib/Aspose.Tasks.dll (net461 build) next to this script, and
.NET Framework 4.6.1+ (already present on Windows 11).

Usage:
    python xml_to_mpp.py input.xml output.mpp [--license Aspose.Tasks.lic]
"""
import argparse
import sys
from pathlib import Path

ASPOSE_DLL_DIR = Path(__file__).parent / "lib"


def convert(input_path: str, output_path: str, license_path: str | None) -> None:
    sys.path.append(str(ASPOSE_DLL_DIR))
    import clr

    clr.AddReference("Aspose.Tasks")

    from Aspose.Tasks import License, Project
    from Aspose.Tasks.Saving import SaveFileFormat

    if license_path:
        License().SetLicense(license_path)

    project = Project(input_path)
    project.Save(output_path, SaveFileFormat.Mpp)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="Path to the source Microsoft Project XML file")
    parser.add_argument("output", help="Path to write the .mpp file to")
    parser.add_argument("--license", help="Optional path to an Aspose.Tasks license file", default=None)
    args = parser.parse_args()

    convert(args.input, args.output, args.license)
    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
