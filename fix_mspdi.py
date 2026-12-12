#!/usr/bin/env python
"""
Rewrite a Microsoft Project XML file that uses non-standard field names
(TaskName, TaskOutlineNumber, Constraint-as-text) into schema-correct MSPDI
XML (Name, OutlineNumber, OutlineLevel, ConstraintType) so real MSPDI
readers (mpxj, Aspose.Tasks, Microsoft Project itself) parse the task data
correctly instead of silently ignoring the unrecognized fields.

The first <Task> in the file (the overall project summary task) is forced
to OutlineLevel 1; every other task's OutlineLevel is derived from the
number of dot-separated segments in its existing TaskOutlineNumber.

Usage:
    python fix_mspdi.py input.xml fixed.xml
"""
import argparse
import sys
import xml.etree.ElementTree as ET

NS = "http://schemas.microsoft.com/project"

CONSTRAINT_TYPE_CODES = {
    "Start ASAP": 0,
    "As Late As Possible": 1,
    "Must Start On": 2,
    "Must Finish On": 3,
    "Start No Earlier Than": 4,
    "Start No Later Than": 5,
    "Finish No Earlier Than": 6,
    "Finish No Later Than": 7,
}


def q(tag: str) -> str:
    return f"{{{NS}}}{tag}"


def fix(input_path: str, output_path: str) -> None:
    ET.register_namespace("", NS)
    tree = ET.parse(input_path)
    root = tree.getroot()

    tasks_el = root.find(q("Tasks"))
    if tasks_el is None:
        raise ValueError("No <Tasks> element found")

    for index, task in enumerate(tasks_el.findall(q("Task"))):
        name_el = task.find(q("TaskName"))
        if name_el is not None:
            name_el.tag = q("Name")

        outline_el = task.find(q("TaskOutlineNumber"))
        if outline_el is not None:
            outline_value = outline_el.text or ""
            outline_el.tag = q("OutlineNumber")

            level = 1 if index == 0 else outline_value.count(".") + 1
            level_el = ET.Element(q("OutlineLevel"))
            level_el.text = str(level)
            outline_index = list(task).index(outline_el)
            task.insert(outline_index + 1, level_el)

        constraint_el = task.find(q("Constraint"))
        if constraint_el is not None:
            text = (constraint_el.text or "").strip()
            if text not in CONSTRAINT_TYPE_CODES:
                raise ValueError(f"Unknown constraint text: {text!r}")
            constraint_el.tag = q("ConstraintType")
            constraint_el.text = str(CONSTRAINT_TYPE_CODES[text])

    tree.write(output_path, encoding="UTF-8", xml_declaration=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="Path to the source (non-standard) Project XML file")
    parser.add_argument("output", help="Path to write the corrected MSPDI XML file to")
    args = parser.parse_args()

    fix(args.input, args.output)
    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
