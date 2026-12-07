import argparse
import base64
import json
from pathlib import Path

source = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("target", nargs="?", type=Path, default=source.parent / "Declic-OS.html")
parser.add_argument("--hosted", action="store_true")
args = parser.parse_args()
target = args.target
template = (source / "shell.html").read_text(encoding="utf-8")
for marker, filename in {
    "STYLES": "style.css",
    "ANIMAL STYLES": "animal.css",
    "WRITER STYLES": "writer.css",
    "SHELL SCRIPT": "shell.js",
    "ASSESSMENT SCRIPT": "assessment.js",
    "MAIL SCRIPT": "mail.js",
    "WRITER SCRIPT": "writer.js",
    "ANIMAL BROWSER SCRIPT": "animal-browser.js",
    "CORE SCRIPT": "core.js",
    "CHALLENGES SCRIPT": "challenges.js",
    "MISSIONS SCRIPT": "missions.js",
    "ANIMAL RUBRIC SCRIPT": "animal-rubric.js",
    "ANIMAL ASSESSMENT SCRIPT": "animal-assessment.js",
}.items():
    content = (source / filename).read_text(encoding="utf-8").strip()
    template = template.replace(f"/* {marker} */", "\n" + content + "\n", 1)

hosted_config = (source / "animal-hosted.js").read_text(encoding="utf-8").strip() if args.hosted else ""
template = template.replace("/* ANIMAL HOSTED CONFIG */", hosted_config, 1)

feedback_options = json.loads((source / "animal-feedback-options.json").read_text(encoding="utf-8"))
template = template.replace("/* ANIMAL FEEDBACK OPTIONS */", f"window.DeclicAnimalFeedback = {json.dumps(feedback_options)};", 1)

# Embed the CC0 Wikimedia Commons previews in the standalone HTML file.
# Cat: https://commons.wikimedia.org/wiki/File:Kitten_sleeping.jpg
# Dog: https://commons.wikimedia.org/wiki/File:Golden_Retriever_adult.jpg
# Rabbit: https://commons.wikimedia.org/wiki/File:Gray_and_white_spotted_rabbit_in_grass_at_Oakland_Zoo_(11589812176).jpg
photos = {
    name: base64.b64encode((source / "photos" / f"{name}.jpg").read_bytes()).decode("ascii")
    for name in ("cat", "dog", "rabbit")
}
template = template.replace("/* PHOTO DATA */", f"window.DeclicPhotos = {json.dumps(photos)};", 1)

# Desktop wallpaper by James Wheeler, CC0 1.0.
# https://commons.wikimedia.org/wiki/File:Pexels-james-wheeler-417074.jpg
wallpaper = base64.b64encode((source / "wallpaper.jpg").read_bytes()).decode("ascii")
template = template.replace('url("wallpaper.jpg")', f'url("data:image/jpeg;base64,{wallpaper}")', 1)

target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(template, encoding="utf-8")

if args.hosted:
    teacher_source = source.parent / "server" / "animal-results.html"
    teacher_page = target.parent / "prof" / "animal" / "index.html"
    teacher_page.parent.mkdir(parents=True, exist_ok=True)
    teacher_page.write_text(
        teacher_source.read_text(encoding="utf-8").replace("/* ANIMAL HOSTED CONFIG */", hosted_config, 1),
        encoding="utf-8",
    )
