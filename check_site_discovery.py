#!/usr/bin/env python3
"""Check published internal file links and the people/project data contract."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import json
import re
import sys

ROOT = Path(__file__).resolve().parent
errors = []
warnings = []

def records(filename, variable):
    text = (ROOT / filename).read_text(encoding="utf-8")
    return json.JSONDecoder().raw_decode(text.split("window." + variable + " = ", 1)[1])[0]

projects = records("site-data.js", "ADOPT_PROJECTS")
people = records("people-data.js", "ADOPT_PEOPLE")
project_names = {p["name"] for p in projects}
project_ids = {p["id"] for p in projects}
member_ids = {p["id"] for p in people}
if len(project_names) != len(projects) or len(project_ids) != len(projects):
    errors.append("Duplicate project name or ID")
if len(member_ids) != len(people):
    errors.append("Duplicate member ID")
for project in projects:
    page = ROOT / ("project-" + project["id"] + ".html")
    if not page.is_file():
        errors.append(f"Missing project page: {page.name}")
for member in people:
    mid = member["id"]
    page = ROOT / (mid + ".html")
    if not page.is_file():
        errors.append(f"Missing member page: {page.name}")
    names = member.get("projects", [])
    if set(names) - project_names or len(names) != len(set(names)):
        errors.append(f"Invalid or duplicate project association: {mid}: {names}")
    record = ROOT / "members" / (mid + ".json")
    if not record.is_file():
        errors.append(f"Missing member record: {mid}")
    else:
        row = json.loads(record.read_text(encoding="utf-8"))
        if row.get("member_id") != mid or set(row.get("projects", [])) != set(names):
            errors.append(f"Project data mismatch: {mid}")

class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ("href", "src") and value:
                self.links.append(value)

pages = sorted(ROOT.glob("*.html"))
for page in pages:
    parser = Links()
    parser.feed(page.read_text(encoding="utf-8"))
    for link in parser.links:
        try:
            url = urlsplit(link)
        except ValueError:
            warnings.append(f"{page.name}: malformed link {link!r}")
            continue
        if url.scheme or url.netloc or not url.path:
            continue
        target = (ROOT / unquote(url.path.lstrip("/"))) if url.path.startswith("/") else (page.parent / unquote(url.path))
        if not target.exists():
            warnings.append(f"{page.name}: missing local target {link}")

print(f"Checked {len(pages)} HTML pages, {len(projects)} projects and {len(people)} member records.")
for warning in sorted(set(warnings)):
    print("LINK WARNING:", warning)
for error in errors:
    print("ERROR:", error)
print(f"{len(errors)} membership/page errors; {len(set(warnings))} local link warnings.")
# Existing legacy link defects are reported without blocking a deployment;
# invalid team data and missing primary project/member pages fail the check.
sys.exit(1 if errors else 0)
