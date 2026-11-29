"""Downloads each event's official poster into images/posters/ (from posterSource if set: a direct image
address or a page, else the event link; on a page it takes the flyer image or og:image).
Never overwrites a poster that is already in the repo.
Skips Fever / Candlelight (their own photography). Prints a report for checking."""
import json, os, re, io, sys, urllib.request, urllib.parse
from PIL import Image

UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) myRock poster fetcher"}
SKIP = re.compile(r"$^")
# Better poster pages for events whose main link only shows a logo
SOURCES = {
  "peter-pan-madc-2026": "https://www.manicmalta.com/events/event/peter-pan-2026/",
  "waterfront-xmas-village-2026": "https://vallettawaterfront.com/activity/the-valletta-waterfront-christmas-express",
}
ONLY = set(sys.argv[1:])

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read(), r.geturl()

events = json.load(open("data/events.json"))
for e in events:
    if ONLY and e["id"] not in ONLY: continue
    out = e.get("image") or f"images/posters/{e['id']}.jpg"
    if (not ONLY and e.get("poster")) or os.path.exists(out) or SKIP.search(e.get("link", "") + " " + e["title"]):
        print("skip", e["id"]); continue
    try:
        src_page = e.get("posterSource") or SOURCES.get(e["id"], e["link"])
        if re.search(r"\.(jpe?g|png|webp)(\?|$)", src_page, re.I):  # a direct image address
            html, final = "", src_page
            m = re.match(r"(.*)", src_page)
        else:
            html, final = get(src_page)
        if html: html = html.decode("utf-8", "ignore")
        # Prefer a real flyer image on the page (technoairlines shows one), else og:image
        if html: m = re.search(r'<img[^>]+src=["\']([^"\']+)["\'][^>]*alt=["\'][^"\']*flyer', html, re.I) or \
            re.search(r'<img[^>]+alt=["\'][^"\']*flyer[^"\']*["\'][^>]*src=["\']([^"\']+)', html, re.I) or \
            re.search(r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]+content=["\']([^"\']+)', html) or \
            re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)', html)
        if not m:
            print("no-image", e["id"]); continue
        src = urllib.parse.urljoin(final, m.group(1).replace("&amp;", "&"))
        data, _ = get(src)
        im = Image.open(io.BytesIO(data)).convert("RGB")
        w, h = im.size
        if w < 300 or h < 200:
            print("too-small", e["id"], w, h, src); continue
        im.thumbnail((1000, 1000))
        im.save(out, "JPEG", quality=82, optimize=True)
        print("ok", e["id"], f"{w}x{h}", src)
    except Exception as ex:
        print("fail", e["id"], type(ex).__name__, ex)
