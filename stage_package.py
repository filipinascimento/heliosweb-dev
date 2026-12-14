"""What the website's packaging functions do not do yet for helios-web 0.13.

The ES build of the package is four files that import each other: `helios-web.es.js` (the engine),
`helios-web-ui.es.js` (the interface library), `helios-web-ui-base.es.js` (what both share) and
`helios-web-ui-network.es.js` (the part of the interface that imports helios-network). The app imports
`{ Helios, EVENTS }` from the package sources. The pinned website stages the engine file alone and rewrites the
import line the app had in 0.12. This module does the rest; remove it when the pinned website does.
"""
import re
import shutil
from pathlib import Path

PACKAGE_IN_SITE = "../docs/assets/vendor/helios/helios-web.es.js"


def patch_bundle(source: str) -> str:
    """The same three replacements the website makes in the engine file."""
    source = source.replace('from "helios-network"', 'from "./helios-network.js"')
    source = source.replace('import("helios-network")', 'import("./helios-network.js")')
    return source.replace('"/assets/', '"./assets/')


def stage_interface_files(web_dist: Path, vendor: Path) -> list[str]:
    """Stages every other ES file of the build beside the engine file. Returns their names."""
    staged = []
    for bundle in sorted(web_dist.glob("helios-web-*.es.js")):
        (vendor / bundle.name).write_text(patch_bundle(bundle.read_text(encoding="utf-8")), encoding="utf-8")
        source_map = bundle.with_name(bundle.name + ".map")
        if source_map.exists():
            shutil.copy2(source_map, vendor / source_map.name)
        staged.append(bundle.name)
    # A file one of the staged files imports and that is not there is a broken site.
    for name in ["helios-web.es.js", *staged]:
        text = (vendor / name).read_text(encoding="utf-8")
        for imported in set(re.findall(r'(?:from\s*|import\()"\./(helios-[\w.-]+\.js)"', text)):
            if not (vendor / imported).exists():
                raise FileNotFoundError(f"{name} imports {imported}, which is not staged")
    return staged


def point_app_at_package(app_main: Path) -> None:
    """Makes the app import the staged package where it still imports the package sources."""
    source = app_main.read_text(encoding="utf-8")
    source = source.replace("from '../../src/index.js'", f"from '{PACKAGE_IN_SITE}'")
    if "../../src/" in source:
        raise ValueError(f"{app_main} still imports package sources")
    app_main.write_text(source, encoding="utf-8")
