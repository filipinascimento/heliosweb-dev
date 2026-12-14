"""Stage the app with the production packaging functions and record its build inputs."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEBSITE = ROOT / "website"
SITE = WEBSITE / "site"
sys.path.insert(0, str(WEBSITE / "scripts"))
from build_docs import VENDOR_DIR, stage_example_assets, write_app_route
from stage_package import point_app_at_package, stage_interface_files

repos = {"helios-web": ROOT / "helios-web", "helios-network": ROOT / "helios-network-v2",
         "heliosweb.io": WEBSITE}
revisions = {}
for name, checkout in repos.items():
    revision = subprocess.check_output(["git", "-C", checkout, "rev-parse", "HEAD"], text=True).strip()
    expected = (ROOT / "refs" / name).read_text().strip()
    if revision != expected:
        raise ValueError(f"{name} checkout {revision} differs from requested {expected}")
    if name != "heliosweb.io":
        linked = WEBSITE / "node_modules" / name
        if linked.resolve() != checkout.resolve() or not (linked / "dist").is_dir():
            raise ValueError(f"{name} must resolve to the built source checkout")
    revisions[name] = revision

stage_example_assets()
stage_interface_files(repos["helios-web"] / "dist", VENDOR_DIR)
write_app_route()
point_app_at_package(SITE / "app" / "main.js")
shutil.copytree(ROOT / "concepts" / "workspace", SITE / "concepts" / "workspace", dirs_exist_ok=True)
assets = SITE / "docs" / "assets"
shutil.copytree(VENDOR_DIR, assets / "vendor" / "helios", dirs_exist_ok=True)
shutil.copy2(WEBSITE / "docs" / "assets" / "helios-mark.svg", assets)
(SITE / "index.html").write_text("""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Helios Dev</title>
<script>location.replace('/app/' + location.search + location.hash)</script>
</head><body><a href="/app/">Open Helios Dev</a></body></html>
""")
(SITE / "build.json").write_text(json.dumps(revisions, indent=2) + "\n")
