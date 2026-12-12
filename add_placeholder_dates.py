#!/usr/bin/env python
"""
Add placeholder Start/Finish/Duration values to every task in a schema-correct
MSPDI file that has none. The source file only had task names and outline
position - no schedule at all - which causes downstream importers (e.g.
ServiceNow's Project Import, expecting every task to have a real date) to
crash on a null date instead of an empty one.

Leaf tasks (tasks with no descendants) are laid out back-to-back on working
days (Mon-Fri), one 8-hour day each, starting from --start-date. Summary
tasks (tasks that have descendants, identified via OutlineNumber prefixes)
get Start/Finish rolled up from their descendant leaves.

These are PLACEHOLDER dates only, to unblock import testing - replace them
with the real schedule afterward.

Usage:
    python add_placeholder_dates.py fixed.xml fixed_with_dates.xml --start-date 2026-01-05
"""
import argparse
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

NS = "http://schemas.microsoft.com/project"


def q(tag: str) -> str:
    return f"{{{NS}}}{tag}"


def next_working_day(d: datetime) -> datetime:
    while d.weekday() >= 5:  # Saturday=5, Sunday=6
        d += timedelta(days=1)
    return d


def add_dates(input_path: str, output_path: str, start_date: str) -> None:
    ET.register_namespace("", NS)
    tree = ET.parse(input_path)
    root = tree.getroot()

    tasks_el = root.find(q("Tasks"))
    if tasks_el is None:
        raise ValueError("No <Tasks> element found")

    tasks = tasks_el.findall(q("Task"))
    levels = [int(t.find(q("OutlineLevel")).text) for t in tasks]

    # A task is a leaf if no task immediately following it is nested deeper
    # (the standard "summary spans until the next task at the same or a
    # shallower level" rule - hierarchy comes from OutlineLevel/document
    # order, not from the OutlineNumber text, which doesn't nest here).
    is_leaf = [
        not (i + 1 < len(tasks) and levels[i + 1] > levels[i])
        for i in range(len(tasks))
    ]

    def descendant_range(i: int) -> range:
        end = i + 1
        while end < len(tasks) and levels[end] > levels[i]:
            end += 1
        return range(i + 1, end)

    day = next_working_day(datetime.strptime(start_date, "%Y-%m-%d"))
    schedule: dict[int, tuple[datetime, datetime]] = {}

    for i, task in enumerate(tasks):
        if not is_leaf[i]:
            continue
        task_start = day.replace(hour=8, minute=0, second=0)
        task_finish = day.replace(hour=17, minute=0, second=0)
        schedule[i] = (task_start, task_finish)
        day = next_working_day(day + timedelta(days=1))

    for i in range(len(tasks)):
        if is_leaf[i]:
            continue
        leaf_indices = [j for j in descendant_range(i) if is_leaf[j]]
        descendant_starts = [schedule[j][0] for j in leaf_indices if j in schedule]
        descendant_finishes = [schedule[j][1] for j in leaf_indices if j in schedule]
        if descendant_starts:
            schedule[i] = (min(descendant_starts), max(descendant_finishes))

    for i, task in enumerate(tasks):
        if i not in schedule:
            continue
        task_start, task_finish = schedule[i]
        duration_hours = max((task_finish - task_start).total_seconds() / 3600, 0)

        constraint_el = task.find(q("ConstraintType"))
        insert_index = list(task).index(constraint_el) if constraint_el is not None else len(list(task))

        duration_el = ET.Element(q("Duration"))
        duration_el.text = f"PT{int(duration_hours)}H0M0S"
        start_el = ET.Element(q("Start"))
        start_el.text = task_start.strftime("%Y-%m-%dT%H:%M:%S")
        finish_el = ET.Element(q("Finish"))
        finish_el.text = task_finish.strftime("%Y-%m-%dT%H:%M:%S")

        task.insert(insert_index, duration_el)
        task.insert(insert_index + 1, start_el)
        task.insert(insert_index + 2, finish_el)

    tree.write(output_path, encoding="UTF-8", xml_declaration=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="Path to the schema-correct MSPDI file (e.g. fixed.xml)")
    parser.add_argument("output", help="Path to write the file with placeholder dates to")
    parser.add_argument("--start-date", default=datetime.now().strftime("%Y-%m-%d"), help="YYYY-MM-DD, defaults to today")
    args = parser.parse_args()

    add_dates(args.input, args.output, args.start_date)
    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
