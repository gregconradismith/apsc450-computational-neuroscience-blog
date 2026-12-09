"""Exercise the private-reading boundary without accessing either private repo."""
from pathlib import Path
import json
from private_links import (PRIVATE_REPOS, is_private_cn_url,
                           is_registered_instructor_note,
                           is_allowed_instructor_reference)

ROOT = Path(__file__).resolve().parents[1]
notes = json.loads((ROOT/'content/instructor-notes.json').read_text())
registered = frozenset(notes.values())
checks = 0


def check(condition, message):
    global checks
    checks += 1
    assert condition, message


for note in registered:
    check(is_private_cn_url(note), 'Note must still be classified private')
    check(is_registered_instructor_note(note, registered), 'Mapped note is canonical')
    for tag, attribute, in_footer, expected in [
        ('a', 'href', True, True), ('a', 'href', False, False),
        ('img', 'src', True, False), ('iframe', 'src', True, False),
        ('a', 'poster', True, False),
    ]:
        check(is_allowed_instructor_reference(tag, attribute, note, registered,
              in_notes_navigation=in_footer) == expected,
              'Only the intended notes-footer anchor is permitted')

note = sorted(registered)[0]
for target in [
    note + '?raw=1', note + '#section', note.replace('/main/', '/other-branch/'),
    note.replace('.md', '.pdf'), note.replace('/docs/', '/reports/'),
    note.replace('/instructor-notes/', '/instructor-notes/../'),
    note.replace('/instructor-notes/', '/instructor-notes/%2e%2e/'),
    note.replace('/instructor-notes/', '/instructor-notes%2f'),
    note.replace('/github.com/', '/raw.githubusercontent.com/'),
    note.replace('-instructor/', '-private/'),
    note.replace('.md', '-unregistered.md'),
]:
    check(is_private_cn_url(target), 'Private URL variation must remain classified')
    check(not is_registered_instructor_note(target, registered),
          'URL variation must not inherit the notes exception')
    check(not is_allowed_instructor_reference('a', 'href', target, registered,
              in_notes_navigation=True), 'Variation is forbidden even in a footer')

for repository in PRIVATE_REPOS:
    for url in [
        f'https://github.com/gregconradismith/{repository}',
        f'https://github.com/gregconradismith/{repository}.git',
        f'https://www.github.com/gregconradismith/{repository}/blob/main/README.md',
        f'https://github.com/gregconradismith/other/../{repository}/blob/main/README.md',
        f'https://github.com/gregconradismith/other/%2e%2e/{repository}/blob/main/README.md',
        f'https://github.com/GregConradiSmith/{repository.upper()}/blob/main/media/file.pdf',
        f'https://raw.githubusercontent.com/gregconradismith/{repository}/main/media/file.pdf',
        f'https://raw.github.com/gregconradismith/{repository}/main/media/file.pdf',
        f'https://codeload.github.com/gregconradismith/{repository}/zip/refs/heads/main',
        f'https://api.github.com/repos/gregconradismith/{repository}/contents/media/file.pdf',
        f'https://media.githubusercontent.com/media/gregconradismith/{repository}/main/media/file.pdf',
    ]:
        check(is_private_cn_url(url), 'Private repository file URL was missed')
        check(not is_registered_instructor_note(url, registered), 'A file is not a note')

for url in [
    'https://github.com/gregconradismith/apsc450-computational-neuroscience-blog',
    'https://github.com/another-user/apsc450-computational-neuroscience-private',
    'https://example.com/gregconradismith/apsc450-computational-neuroscience-private',
    'https://blackboard.wm.edu/ultra/courses/_40997_1/document/_3737504_1',
]:
    check(not is_private_cn_url(url), 'Unrelated public/student access URL changed')

print(json.dumps({'private_link_checks': checks, 'registered_notes': len(registered),
                  'passed': True}))
