"""Classify CN private links and the narrowly allowed Instructor Notes footer."""
import posixpath
import re
from urllib.parse import unquote, urlsplit

PRIVATE_REPOS = frozenset({
    'computational-neuroscience-blog-private',
    'computational-neuroscience-site',
    'apsc450-computational-neuroscience',
    'apsc450-computational-neuroscience-private',
    'apsc450-computational-neuroscience-instructor',
})
INSTRUCTOR_NOTE_PATTERN = re.compile(
    r'https://github\.com/gregconradismith/'
    r'apsc450-computational-neuroscience-instructor/blob/main/'
    r'docs/instructor-notes/[a-z0-9-]+\.md'
)


def is_private_cn_url(value):
    """Recognize private repository targets, including raw and API file URLs."""
    parsed = urlsplit(value)
    # Resolve browser-normalized dot segments and URL-encoded path components.
    parts = posixpath.normpath('/' + unquote(parsed.path).lstrip('/')).strip('/').split('/')
    host = (parsed.hostname or '').lower()
    if host in {'github.com', 'www.github.com', 'raw.githubusercontent.com',
                'raw.github.com', 'codeload.github.com'}:
        repository_parts = parts
    elif host == 'api.github.com' and parts[:1] == ['repos']:
        repository_parts = parts[1:]
    elif host == 'media.githubusercontent.com' and parts[:1] == ['media']:
        repository_parts = parts[1:]
    else:
        return False
    if len(repository_parts) < 2:
        return False
    owner, repository = repository_parts[:2]
    repository = repository.lower()
    if repository.endswith('.git'):
        repository = repository[:-4]
    return owner.lower() == 'gregconradismith' and repository in PRIVATE_REPOS


def is_registered_instructor_note(value, registered_urls):
    """No directory, raw-file, query, fragment or traversal exceptions."""
    return bool(INSTRUCTOR_NOTE_PATTERN.fullmatch(value)) and value in registered_urls


def is_allowed_instructor_reference(tag, attribute, value, registered_urls,
                                    *, in_notes_navigation):
    return (tag == 'a' and attribute == 'href' and in_notes_navigation
            and is_registered_instructor_note(value, registered_urls))
