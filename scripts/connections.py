"""Prepare Connections pages for the site's existing template renderer."""

from datetime import date
from html import escape, unescape
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


INDEX_ROUTE = "/connections/"
FIELDS = (
    "slug", "title", "date", "source", "summary", "author", "publication",
    "published", "source_title", "source_url",
)


def _date(value):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError(f"Connections dates must use YYYY-MM-DD: {value!r}")
    return date.fromisoformat(value)


def _display_date(value):
    day = _date(value)
    return f"{day:%B} {day.day}, {day.year}"


def load_connection_lessons(root):
    """Resolve curated course explorations without treating them as dated reading notes."""
    root = Path(root)
    collection = json.loads((root / "content/connections/lessons.json").read_text())
    catalog = {page["ID"]: page for page in json.loads((root / "content/catalog.json").read_text())}
    directory = (root / "content/connections/lessons").resolve()
    lessons, seen = [], set()
    for member in collection["lessons"]:
        page = catalog[member["ID"]]
        source = (root / page["source"]).resolve()
        if (member["ID"] in seen or page["type"] != "page"
                or page["source"] != member["source"] or page["title"] != member["title"]
                or urlsplit(page["URL"]).path != member["path"]
                or source.parent != directory or not source.is_file()):
            raise ValueError(f"Invalid Connections lesson: {member!r}")
        seen.add(member["ID"])
        lessons.append(page)
    return sorted(lessons, key=lambda page: unescape(page["title"]).lstrip("_ ").casefold())


def load_connections(root, existing_routes, base):
    """Return index and note bodies, leaving theme rendering to build.py."""
    directory = (Path(root) / "content" / "connections").resolve()
    entries = json.loads((directory / "index.json").read_text(encoding="utf8"))
    if not isinstance(entries, list):
        raise ValueError("Connections index.json must contain a list of notes")
    if INDEX_ROUTE in existing_routes:
        raise ValueError(f"Connections route already exists: {INDEX_ROUTE}")

    notes = []
    slugs = set()
    for entry in entries:
        if not isinstance(entry, dict) or any(
            not isinstance(entry.get(field), str) or not entry[field].strip()
            for field in FIELDS
        ):
            raise ValueError(f"Every Connections note needs nonempty text fields: {FIELDS}")
        slug = entry["slug"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"Invalid Connections slug: {slug!r}")
        route = f"{INDEX_ROUTE}{slug}/"
        if slug in slugs or route in existing_routes:
            raise ValueError(f"Duplicate Connections route: {route}")
        slugs.add(slug)
        _date(entry["date"])
        _date(entry["published"])

        source = Path(entry["source"])
        resolved = (directory / source).resolve()
        if (
            source.is_absolute() or ".." in source.parts
            or source.suffix.lower() != ".html"
            or not resolved.is_relative_to(directory)
        ):
            raise ValueError(f"Unsafe Connections source path: {entry['source']!r}")
        url = urlsplit(entry["source_url"])
        if url.scheme not in {"http", "https"} or not url.netloc:
            raise ValueError(f"Connections source_url must be an HTTP(S) URL: {entry['source_url']!r}")
        notes.append((entry, route, resolved.read_text(encoding="utf8").replace("@@BASE@@", base)))

    notes.sort(key=lambda note: (note[0]["date"], note[0]["slug"]), reverse=True)
    introduction = (
        "Readings and course explorations connected to neural computation, "
        "brain dynamics, and the interpretation of computational models. "
        "Recent reading notes link to their sources and offer questions for discussion."
    )
    index_body = [f'<p>{introduction}</p><section id="recent-readings"><h2>Recent readings</h2>']
    pages = {}
    for entry, route, fragment in notes:
        text = {key: escape(value) for key, value in entry.items() if isinstance(value, str)}
        published = _display_date(entry["published"])
        added = _display_date(entry["date"])
        citation = (
            f'{text["author"]}, <em>{text["publication"]}</em>, '
            f'<time datetime="{text["published"]}">{published}</time>'
        )
        index_body.append(
            '<section class="connection-summary">'
            f'<h3><a href="{base}{route.lstrip("/")}">{text["title"]}</a></h3>'
            f'<p>{citation}</p><p>{text["summary"]}</p></section>'
        )
        body = (
            f'<p><em>Connection added <time datetime="{text["date"]}">{added}</time></em></p>'
            f'<p><strong>Read:</strong> <a href="{text["source_url"]}">{text["source_title"]}</a>, '
            f'{citation}.</p>'
            f'{fragment}\n'
            f'<p><a href="{base}connections/">Back to Connections</a></p>'
        )
        pages[route] = {"title": entry["title"], "body": body, "entry": entry}
    if not notes:
        index_body.append("<p>New connections will be collected here as they are added.</p>")
    index_body.append("</section>")
    lessons = load_connection_lessons(root)
    if lessons:
        index_body.append('<section id="course-explorations"><h2>Course explorations</h2><ul>')
        for page in lessons:
            path = urlsplit(page["URL"]).path.lstrip("/")
            title = escape(unescape(page["title"]))
            index_body.append(f'<li><a href="{base}{path}">{title}</a></li>')
        index_body.append("</ul></section>")
    return {INDEX_ROUTE: {"title": "Connections", "body": "\n".join(index_body)}, **pages}
