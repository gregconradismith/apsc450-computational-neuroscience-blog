# Public Computational Neuroscience site

This public repository recreates the WordPress blog using editable HTML fragments in content/, shared templates/, theme/ assets and public media/. Protected reading PDFs and the archived reading index live only in computational-neuroscience-blog-private. Do not add reading PDFs, protected contents, passwords, raw exports or student records here. The public repository has a clean history without PDFs.

Build with python3 scripts/build.py and verify with python3 scripts/check_site.py. GitHub Actions validates and deploys dist/ to public GitHub Pages on main. Edit sources, not generated dist/. Preserve the original Hemingway Rewritten appearance and all original public content (116 pages, 26 posts), protected by content/original-public-inventory.json. New semester pages may extend this baseline; counts in build reports are derived from the catalog. Readings links go to the private GitHub companion; protected roster links remain on WordPress.
