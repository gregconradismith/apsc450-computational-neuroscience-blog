# Computational Neuroscience

[Open the public course site](https://gregconradismith.github.io/computational-neuroscience-blog/)

Faithful static recreation of Greg Conradi Smith's WordPress course blog: 118 public course pages (including all 116 originals), 26 posts, archives, navigation, local search, and the original theme.

[Protected readings](https://github.com/gregconradismith/computational-neuroscience-blog-private) are maintained in a separate private repository. Reading PDFs and protected page contents are absent from this public repository and its history. Access to readings requires permission to the private companion. Protected roster links remain on WordPress.

The [private reading bibliography](https://github.com/gregconradismith/computational-neuroscience-blog-private/blob/main/READINGS.md) displays full citations, verified DOI links and separate PDF links. PDF filenames follow the author/year/full-title convention. Public reading references use the renamed private files and include bracketed DOI links where verified.

[Connections](https://gregconradismith.github.io/computational-neuroscience-blog/connections/), under Resources, links to recent readings with summaries, course placement, and discussion questions. See [CONNECTIONS.md](CONNECTIONS.md) to add a reviewed daily recommendation.

## Editing and publishing

Edit content/pages/, content/posts/, content/connections/, content/catalog.json, templates/, theme/ and public media/. A push to main builds, checks, and deploys the site through GitHub Actions.

```sh
python3 scripts/build.py
python3 scripts/check_site.py
python3 -m http.server 8765 --directory dist
```

The build retains the original 165 HTML routes and adds the Spring 2027 calendar, archived Spring 2025 syllabus, and Connections index and notes (169 routes with the first note). Eleven historical WordPress URLs absent from the published inventory retain their original destinations and are listed in reports/build.json. External video/audio embeds retain their original services.

The current [syllabus](https://gregconradismith.github.io/computational-neuroscience-blog/syllabus/) and [calendar](https://gregconradismith.github.io/computational-neuroscience-blog/calendar-spring-2027/) cover Spring 2027. The 2025 calendar and syllabus remain available as archives. `content/original-public-inventory.json` protects the original 142 page/post identifiers and routes during validation.

## Reviewed legacy links

`content/legacy-link-aliases.json` records verified replacements applied during the build. Archived source URLs remain intact. Protected WordPress gates and external citations are retained for separate editorial review. The published footer links to the current academic website; obsolete WordPress subscription promotions are not used.
