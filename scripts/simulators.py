"""Declared standalone teaching apps hosted inside the CN course site."""
from pathlib import Path
import json
import re


def load_simulators(root):
    root = Path(root).resolve()
    simulator_base = (root / 'simulators').resolve()
    if simulator_base == root or not simulator_base.is_relative_to(root):
        raise ValueError('Simulator base must remain inside the CN repository')
    registry = root / 'content/simulators.json'
    entries = json.loads(registry.read_text()) if registry.exists() else []
    if not isinstance(entries, list):
        raise ValueError('Simulator registry must be a list')
    result, seen = [], set()
    for entry in entries:
        if set(entry) != {'slug', 'title', 'lesson', 'files'}:
            raise ValueError('Unexpected simulator registry fields')
        slug = entry['slug']
        if not isinstance(slug, str) or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug) or slug in seen:
            raise ValueError('Invalid or duplicate simulator slug')
        if not isinstance(entry['title'], str) or not entry['title'].strip():
            raise ValueError('Simulator needs a title')
        if not isinstance(entry['lesson'], str) or not re.fullmatch(r'/(?:[a-z0-9_-]+|connections/[a-z0-9]+(?:-[a-z0-9]+)*)/', entry['lesson']):
            raise ValueError('Simulator needs a course lesson route')
        files = entry['files']
        if not isinstance(files, list) or not files or len(files) != len(set(files)) or 'index.html' not in files:
            raise ValueError('Simulator needs unique runtime files and index.html')
        directory = (simulator_base / slug).resolve()
        if not directory.is_relative_to(simulator_base):
            raise ValueError('Simulator source escapes its directory')
        for name in files:
            if not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]*\.(?:html|js|css|svg|png)', name):
                raise ValueError('Invalid simulator runtime filename')
            if name.endswith('.html') and name != 'index.html':
                raise ValueError('Declare one standalone HTML route per simulator')
            source = (directory / name).resolve()
            if not source.is_relative_to(directory) or not source.is_file():
                raise ValueError(f'Missing or escaping simulator asset: {name}')
        seen.add(slug)
        result.append({**entry, 'source_dir': directory, 'route': f'/simulators/{slug}/'})
    return result
