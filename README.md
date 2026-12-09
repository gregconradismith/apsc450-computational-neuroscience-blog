# Computational Neuroscience

[Open the public course site](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/)

Faithful static recreation of Greg Conradi Smith's WordPress course blog: 83 public course pages (with older calendars retired and past student work consolidated in Gallery), one welcome announcement, archives, navigation, local search, and the original theme.

Students obtain course files at **Blackboard → Course Content → Readings**, in one Readings item. Public article and resource links remain on the lesson pages; [reading-access instructions](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/readings/) explain the fallback. The full calendar and lectures remain on this website. Reading PDFs are absent from this public repository and its history.

The course uses three repositories: this public blog; `gregconradismith/apsc450-computational-neuroscience-private` for reading PDFs, teaching materials and recordings; and the private `gregconradismith/apsc450-computational-neuroscience-instructor` repository for instructor notes, review records and handoffs. Students use public links, library access or Blackboard for readings. Roster pages and links remain excluded from the public site.

[Connections](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/connections/), under Resources, links to recent readings with summaries, course placement, and discussion questions. See [CONNECTIONS.md](CONNECTIONS.md) to add a reviewed daily recommendation.

## Editing and publishing

### Lesson review copies

[Compare the opening lesson’s original and revised versions](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/lesson-review/impalpability/). Each copy links to the other version and the current course lesson. Review copies use the course theme, are marked `noindex`, and stay outside course navigation and search. Publishing review copies does not replace the assigned lesson.

`content/lesson-reviews.json` records the lesson, baseline Git commit, original SHA-256, and snapshot source paths under `content/lesson-reviews/`. Keep the original snapshot unchanged. Edit the revised snapshot when Greg approves further review changes. The build generates the comparison page and both version routes; the site checker verifies snapshot integrity and navigation.

Edit content/pages/, content/posts/, content/connections/, content/catalog.json, templates/, theme/ and public media/. A push to main builds, checks, and deploys the site through GitHub Actions.

```sh
python3 scripts/verify_private_links.py
python3 scripts/build.py
python3 scripts/check_site.py
python3 -m http.server 8765 --directory dist
```

The build derives routes from the active catalog, with four unindexed redirects from retired calendar URLs. Historical WordPress URLs without a verified replacement retain their original destinations and are listed in reports/build.json. External video/audio embeds retain their original services.

The current [syllabus](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/syllabus/) and [calendar](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/calendar-spring-2027/) cover Spring 2027. The syllabus and calendar are tentative; students should consult Blackboard for assignment due dates and deadlines. The calendar lists lecture topics, readings, no-class days, university dates, and the final-assessment period, with links to the Registrar; it contains no assignment deadlines. Only the Spring 2027 calendar is published; the 2025 syllabus remains archived. On December 5, 2026, Greg requested removal of all older calendars. `content/calendar-policy.json` records those four retirements and their redirects to the latest calendar. The original inventory remains an integrity baseline for every other course page outside the Gallery consolidation; retired calendar sources are recoverable in Git history.

## Gallery

[Gallery](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/gallery/) collects 35 past student project entries on one page. Edit `content/pages/2027003-gallery.html`; project titles expand to show the original work. `content/gallery-policy.json` records 29 retired routes: 23 past-project/index routes and six empty project/semester landing pages retired on December 6, 2026. Their redirects lead into Gallery, and the policy preserves the consolidated work’s media and links. The blank Projects pages are excluded from site search. The immutable original inventory remains the baseline for every course page outside these explicit retirements.

## Reviewed legacy links

`content/legacy-link-aliases.json` records verified replacements applied during the build. Archived source URLs remain intact. Protected WordPress gates and external citations are retained for separate editorial review. The published footer links to the current academic website; obsolete WordPress subscription promotions are not used.

## Announcements

Only the current Spring 2027 welcome announcement is published. Greg retired all historical posts on December 5, 2026; `content/post-policy.json` records the removed sources and archive routes. Sidebar and archive listings use the active catalog. The Spring 2027 calendar is tentative.

Three empty draft pages (Scraps, To Be Placed, and Content) were retired with Greg’s approval on December 6, 2026. `content/page-policy.json` records their redirects to this course’s homepage; they are excluded from search and the site index. Empty lesson headings were removed while all populated sections and reading references were retained.

Sixteen underscored lessons belong to Connections as Course explorations. Their existing URLs, titles, and full content remain intact; editable fragments are in `content/connections/lessons/`, registered by `content/connections/lessons.json`. They remain searchable once each and are grouped under Connections in the site index. New approved optional explorations may extend the same catalog and collection; the Mauthner-cell lesson is separate from the dated reading-note index and has no assigned calendar slot.

## Instructor Notes

Lessons with companion additions have an **Instructor Notes** link below the lecture. The notes live in `docs/instructor-notes/` in the private `apsc450-computational-neuroscience-instructor` repository; GitHub sign-in and access to that repository are required. `content/instructor-notes.json` maps each reviewed lesson ID to its note URL. Add a mapping only after the private note exists. Only the exact registered note URL is allowed, once in its generated footer; other links to either private CN repository are blocked or routed to the public Readings guide.

Keep reading summaries, literature updates, possible activities, and editorial suggestions in those notes. The footer is generated outside the article so the existing lecture text stays intact. New notes and their footer links follow Greg’s agreed publication batch; substantive lecture changes require a separate decision.

## CN simulators

Standalone course apps live in `simulators/`, registered in `content/simulators.json`. The build copies only declared runtime files to their `/simulators/<slug>/` routes; original course pages keep their existing templates. Every app links back to its assigned CN lesson and receives the same global link/privacy checks, plus exact runtime-byte verification. All simulator model and interaction suites run in Pages CI. Local checks:

```sh
node simulators/itd-coincidence/verify.cjs
node simulators/itd-coincidence/verify-interaction.cjs
node simulators/receptive-field/verify.cjs
node simulators/receptive-field/verify-interaction.cjs
node simulators/credit-assignment/verify.cjs
node simulators/credit-assignment/verify-interaction.cjs
node simulators/mauthner-integration/verify.cjs
node simulators/mauthner-integration/verify-interaction.cjs
node simulators/thalamic-firing/verify.cjs
node simulators/thalamic-firing/verify-interaction.cjs
node simulators/place-field-sampling/verify.cjs
node simulators/place-field-sampling/verify-interaction.cjs
python3 scripts/verify_private_links.py
python3 scripts/build.py
python3 scripts/check_site.py
```
