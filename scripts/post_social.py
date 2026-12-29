"""Post one upcoming event to the myRock Facebook Page and Instagram.

Runs twice a day from GitHub Actions. Picks the best event that has not been
posted lately, builds a 4:5 image from its official poster, writes the caption
in the myRock house style and publishes through Meta's Graph API.

Without META_TOKEN it does a dry run: saves the image and prints the caption.
"""
import datetime as dt
import json
import os
import sys
import time
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image, ImageFilter, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
EVENTS = ROOT / "data" / "events.json"
STATE = ROOT / "data" / "social-posted.json"
OUT = Path(os.environ.get("SOCIAL_OUT", "/tmp/myrock-social.jpg"))
MT = ZoneInfo("Europe/Malta")
GRAPH = "https://graph.facebook.com/v23.0"
COOLDOWN_DAYS = 4      # same event again only after this many days
LOOKAHEAD_DAYS = 10    # only events starting within this window

EMOJI = {
    "Christmas": "🎄", "NYE": "🥂", "Party": "🎉", "Techno": "🔊", "Tech house": "🔊",
    "Candlelight": "🕯️", "Live music": "🎸", "Comedy": "😂", "Panto": "🎭",
    "Theatre": "🎭", "Classical": "🎻", "Festa": "🎆", "Food": "🍽️", "Market": "🛍️",
    "Sport": "⚽", "Culture": "🖼️",
}


def d(s):
    return dt.date.fromisoformat(s) if s else None


def pick(events, state, today):
    best = None
    for e in events:
        if not e.get("poster") or not e.get("image") or not (ROOT / e["image"]).exists():
            continue
        start, end = d(e["date"]), d(e.get("endDate") or e["date"])
        if end < today or start > today + dt.timedelta(days=LOOKAHEAD_DAYS):
            continue
        last = state.get(e["id"])
        if last and (today - d(last)).days < COOLDOWN_DAYS:
            continue
        ongoing = start < today
        # Soonest one-off events first; long runs that already started count as 3 days away
        days_away = 3 if ongoing else (start - today).days
        key = (days_away, 1 if last else 0, -int(bool(e.get("featured"))), e["title"])
        if best is None or key < best[0]:
            best = (key, e)
    return best[1] if best else None


def when_line(e, today):
    start, end = d(e["date"]), d(e.get("endDate") or e["date"])
    fmt = lambda x: f"{x.strftime('%a')} {x.day} {x.strftime('%b')}"
    # An overnight party (starts in the evening, ends after midnight) is one night, not a run
    if end == start + dt.timedelta(days=1) and (e.get("time") or "") >= "20:00":
        end = start
    if end != start:
        line = f"Now on, till {fmt(end)}" if start <= today else f"{fmt(start)} to {fmt(end)}"
    elif start == today:
        line = "Tonight" if (e.get("time") or "18:00") >= "17:00" else "Today"
    elif start == today + dt.timedelta(days=1):
        line = f"Tomorrow, {fmt(start)}"
    else:
        line = fmt(start)
    if e.get("time"):
        line += f", from {e['time']}"
    return line


def caption(e, today):
    em = EMOJI.get(e.get("category"), "📍")
    lines = [f"{em} {e['title']}", ""]
    if e.get("blurb"):
        lines += [e["blurb"], ""]
    lines.append(f"📅 {when_line(e, today)}")
    place = ", ".join(x for x in (e.get("venue"), e.get("town")) if x)
    if place:
        lines.append(f"📍 {place}")
    if e.get("price"):
        lines.append(f"🎟️ {e['price']}")
    lines += ["", "👉 Everything on this week: link in bio", ""]
    if e.get("posterBy"):
        lines += [f"Poster: {e['posterBy']}", ""]
    lines.append("myRock 🩷")
    return "\n".join(lines)


def make_image(e):
    """Poster centred on a blurred copy of itself, 1080x1350 (Instagram's 4:5)."""
    W, H = 1080, 1350
    src = Image.open(ROOT / e["image"]).convert("RGB")
    s = max(W / src.width, H / src.height)
    bg = src.resize((int(src.width * s) + 1, int(src.height * s) + 1))
    bg = bg.crop(((bg.width - W) // 2, (bg.height - H) // 2, (bg.width - W) // 2 + W, (bg.height - H) // 2 + H))
    bg = ImageEnhance.Brightness(bg.resize((W // 4, H // 4)).filter(ImageFilter.GaussianBlur(10)).resize((W, H))).enhance(0.55)
    s = min(W / src.width, H / src.height)
    fg = src.resize((round(src.width * s), round(src.height * s)), Image.LANCZOS)
    bg.paste(fg, ((W - fg.width) // 2, (H - fg.height) // 2))
    bg.save(OUT, quality=90)
    return OUT


def publish(img, text):
    import requests

    token = os.environ["META_TOKEN"]

    def call(method, path, **kw):
        r = requests.request(method, f"{GRAPH}/{path}", timeout=120, **kw)
        j = r.json()
        if r.status_code >= 400 or "error" in j:
            raise RuntimeError(f"{path}: {j.get('error', j)}")
        return j

    pages = call("GET", "me/accounts", params={"access_token": token, "fields": "id,name,access_token,instagram_business_account"})["data"]
    want = os.environ.get("META_PAGE_ID")
    page = next((p for p in pages if not want or p["id"] == want), None)
    if not page:
        raise RuntimeError("The token can't see the myRock Page")
    ptoken = page["access_token"]

    with open(img, "rb") as f:
        photo = call("POST", f"{page['id']}/photos", data={"message": text, "access_token": ptoken}, files={"source": f})
    print("Facebook:", photo.get("post_id") or photo["id"])

    ig = (page.get("instagram_business_account") or {}).get("id") or os.environ.get("IG_USER_ID")
    if not ig:
        print("No Instagram account linked to the Page, skipped Instagram")
        return
    url = call("GET", photo["id"], params={"fields": "images", "access_token": ptoken})["images"][0]["source"]
    box = call("POST", f"{ig}/media", data={"image_url": url, "caption": text, "access_token": ptoken})["id"]
    for _ in range(20):
        if call("GET", box, params={"fields": "status_code", "access_token": ptoken}).get("status_code") == "FINISHED":
            break
        time.sleep(6)
    post = call("POST", f"{ig}/media_publish", data={"creation_id": box, "access_token": ptoken})
    print("Instagram:", post["id"])


def plan(start, slots=("11:00", "19:00"), days=7):
    """Write a week of posts to social/plan.json, with each 4:5 image in social/."""
    global OUT
    events = json.loads(EVENTS.read_text())
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    folder = ROOT / "social"
    folder.mkdir(exist_ok=True)
    for old in folder.glob("*.jpg"):
        old.unlink()
    posts = []
    for i in range(days):
        day = start + dt.timedelta(days=i)
        for slot in slots:
            e = pick(events, state, day)
            if not e:
                continue
            name = f"{day.isoformat()}-{slot.replace(':', '')}.jpg"
            OUT = folder / name
            make_image(e)
            local = dt.datetime.combine(day, dt.time.fromisoformat(slot), MT)
            posts.append({
                "when_malta": local.isoformat(),
                "when_utc": local.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "event": e["id"],
                "title": e["title"],
                "image_url": f"https://myrockmalta.com/social/{name}",
                "caption": caption(e, day),
            })
            state[e["id"]] = day.isoformat()
    (folder / "plan.json").write_text(json.dumps(posts, indent=1, ensure_ascii=False) + "\n")
    live = {x["id"] for x in events if d(x.get("endDate") or x["date"]) >= start}
    STATE.write_text(json.dumps({k: v for k, v in state.items() if k in live}, indent=2) + "\n")
    print(f"Planned {len(posts)} posts from {start}")


def main():
    if len(sys.argv) > 2 and sys.argv[1] == "plan":
        return plan(dt.date.fromisoformat(sys.argv[2]))
    today = dt.datetime.now(MT).date()
    if len(sys.argv) > 1:
        today = dt.date.fromisoformat(sys.argv[1])
    events = json.loads(EVENTS.read_text())
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    e = pick(events, state, today)
    if not e:
        print("Nothing new to post")
        return
    text = caption(e, today)
    img = make_image(e)
    print(f"--- {e['id']}\n{text}\n--- image: {img}")
    if not os.environ.get("META_TOKEN"):
        print("Dry run (no META_TOKEN), nothing posted")
        return
    publish(img, text)
    state[e["id"]] = today.isoformat()
    # Forget events that are over, so the file stays small
    live = {x["id"] for x in events if d(x.get("endDate") or x["date"]) >= today}
    STATE.write_text(json.dumps({k: v for k, v in state.items() if k in live}, indent=2) + "\n")


if __name__ == "__main__":
    main()
