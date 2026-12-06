# Adding Connections

**Resources → Connections** collects new readings connected to the Computational Neuroscience course. Each entry has its own page with a source link, a rigorous summary, suggested course placement, and one discussion question. Keep the existing course theme and navigation.

## Add an entry

1. Read the original material and verify its author, title, venue, publication date, and direct URL. Distinguish the authors' conclusions from interpretation, and identify the status of preprints or perspective pieces.
2. Write an HTML fragment in `content/connections/`. Use headings for **Central argument**, **Where this fits in the course**, and **Discussion question**. Place the course section inside `<section id="course-fit">` and link to at least one existing public course page. Check the page's content, not just its title. Use `@@BASE@@` followed by the course path (for example, `@@BASE@@marrs-three-levels-of-inquiry/`); the build resolves these to local site links.
3. Add a record to `content/connections/index.json` using the existing entry as a model. Required fields are `slug`, `title`, `date`, `source`, `summary`, `author`, `publication`, `published`, `source_title`, and `source_url`. The `source` is the fragment filename in the same directory. Use a unique lowercase hyphenated slug. Both dates use `YYYY-MM-DD`: `date` is when the note is added, and `published` is the original reading's date.
4. Run `python3 scripts/build.py` and `python3 scripts/check_site.py`. The build generates the Connections index and individual notes and adds them to search and the site index. The immutable original inventory records 116 pages and 26 posts; the active catalog follows the explicit retirement policies. Do not add the notes to `content/catalog.json` or edit generated `dist/` files.
5. Preview the index and note at desktop and narrow-screen sizes. Commit the reviewed source changes and push to `main`; GitHub Actions checks and deploys the site. Verify the successful deployment and live page.

The original reading remains at its source. Keep summaries concise and within quotation and summarization limits. Reading PDFs and protected course materials belong only in the private companion.

## Daily recommendations

The daily Computational Neuroscience recommendation, scheduled around 8 a.m. Eastern, prepares one draft for review. Favor material with substantial teaching value, relate it to actual course pages, and avoid repeats by checking the published index and available recommendation history. Publication is a separate step after editorial review; the recommendation task does not change the repositories automatically.

## Existing course explorations

Greg moved 16 existing underscored lessons into Connections on December 6, 2026. `content/connections/lessons.json` identifies them; their editable fragments are in `content/connections/lessons/`. They retain their original catalog IDs, titles, and URLs and appear in the Course explorations section of Connections. The site index groups them under Connections, and each page has a Back to Connections link. They are not dated reading notes and do not use the article-note metadata schema. Keep the lesson catalog and this collection consistent.
