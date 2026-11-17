"""Fill in the release date of the version in VERSION, before tagging it.

    python scripts/set_release_date.py "1 December 2026"

Replaces the RELEASE-DATE placeholder in index.qmd's version line and in the
latest CHANGELOG.md heading with the given date (written as on the rest of the
site: day, month name, year), after checking that it is a real date and that
both files are at the version in VERSION. It changes nothing else, and it
commits, tags and pushes nothing: it prints the remaining steps instead.

The publish step in .github/workflows/publish.yml refuses to deploy while the
placeholder is still in index.qmd, so an undated release can't go live.
"""

import datetime
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLACEHOLDER = "RELEASE-DATE"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    raw = sys.argv[1].strip()
    try:
        day = datetime.datetime.strptime(raw, "%d %B %Y").date()
    except ValueError:
        sys.exit(f'"{raw}" is not a date like "1 December 2026".')
    text_date = f"{day.day} {day.strftime('%B')} {day.year}"
    version = open(os.path.join(ROOT, "VERSION"), encoding="utf-8").read().strip()

    index_path = os.path.join(ROOT, "index.qmd")
    index = open(index_path, encoding="utf-8").read()
    line = f"[Version {version}, {PLACEHOLDER}.]{{.site-version}}"
    if line not in index:
        sys.exit(f"index.qmd has no line {line!r}; is the release already dated, or VERSION wrong?")

    log_path = os.path.join(ROOT, "CHANGELOG.md")
    log = open(log_path, encoding="utf-8").read()
    head = re.search(r"^## \[([\d.]+)\] – (.+)$", log, re.M)
    if not head or head.group(1) != version or head.group(2).strip() != PLACEHOLDER:
        sys.exit(f"CHANGELOG.md's latest heading should be '## [{version}] – {PLACEHOLDER}'.")

    open(index_path, "w", encoding="utf-8", newline="\n").write(
        index.replace(line, f"[Version {version}, {text_date}.]{{.site-version}}"))
    open(log_path, "w", encoding="utf-8", newline="\n").write(
        log[:head.start(2)] + text_date + log[head.end(2):])
    print(f"Version {version} dated {text_date} in index.qmd and CHANGELOG.md.")
    print("Remaining steps (not done by this script):")
    print("  python scripts/check_learning.py")
    print("  git status    # stage the release's files, including new ones; leave local notes out")
    print(f'  git commit -m "Release version {version}"')
    print(f'  git tag -a v{version} -m "Version {version}"')
    print(f"  git push origin main v{version}")


if __name__ == "__main__":
    main()
