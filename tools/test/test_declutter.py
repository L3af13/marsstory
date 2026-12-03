"""Map declutter end-to-end test (Playwright, Python).

Run `node tools/build.js` first. Serves dist/ on a free port with mocked capabilities
(tools/test/mock_claude.js) and, at 1400px and 390px, imports a save like the one from the owner's
playthrough: the storyteller had added intel about the same subjects every turn ("Crawler Four",
"Lauren Carter", "Accord state colony", three times each) and the ground map piled them all on the
player's spot. Checks: the duplicates collapse on load (with a history count), people and colonies get
no ground marker, nothing is stacked on YOU, map-worthy markers close together become one cluster
badge with the right count, clicking a cluster zooms in when that separates it and lists its items
when it cannot, no marker names at whole-planet zoom (only YOU), no " · now" suffixes, the Talk &
notes layer is off by default, the System list has no duplicates, markup stays text, no console
errors. Screenshots land in tools/test/shots/declutter-*.
"""
import json
import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
SHOTS = Path(__file__).resolve().parent / "shots"
MOCK = (Path(__file__).resolve().parent / "mock_claude.js").read_text()

failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


def free_port(start=9160):
    for p in range(start, start + 200):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


N = [0]


def intel(about, kind, text, source, rel, as_of, where="", marker=None):
    N[0] += 1
    d = {"id": f"d{N[0]}", "about": about, "kind": kind, "text": text, "source": source, "reliability": rel, "asOf": as_of, "where": where}
    if marker:
        d["marker"] = marker
    return d


HERE = "Accord state colony"
# what the old storyteller left behind: the same three subjects every turn, all "at" the player's place
PILE = []
for t, when in enumerate(["2110-05-01T08:00Z", "2110-05-01T14:00Z", "2110-05-02T09:00Z"]):
    PILE += [
        intel("Crawler Four", "note", f"The crawler sits in the yard, crew argument #{t + 1}.", "told", 0.5, when, HERE),
        intel("Lauren Carter", "note", f"A medic with tired eyes (turn {t + 1}).", "seen", 0.9, when, HERE),
        intel("Accord state colony", "note", f"Rations are tight, turn {t + 1}.", "told", 0.6, when, HERE),
    ]
PILE.append(intel("Lauren Carter", "person", "A medic with tired eyes (turn 3).", "seen", 0.9, "2110-05-02T09:00Z", HERE))
# map-worthy markers close together (one cluster of 3), two on the very same spot (cannot separate), one alone
NEAR = [
    intel("Frontier road train", "roadTrain", "Eight cars heading for the launch field.", "seen", 0.95, "2110-05-01", marker={"view": "ground", "lon": 300.0, "lat": 8.0}),
    intel("Accord garrison detail", "garrison", "A report says twenty troopers moved to the road junction.", "report", 0.7, "2110-04-28", marker={"view": "ground", "lon": 301.6, "lat": 9.1}),
    intel("Dustriders <b>east</b>", "band", "Drivers swear a band is shadowing the road.", "rumour", 0.3, "2110-04-20", marker={"view": "ground", "lon": 299.2, "lat": 6.8, "radiusKm": 150}),
]
SAME = [
    intel("Seal breach at Bustani", "incident", "A seal failed in a greenhouse hall.", "report", 0.75, "2110-04-30", marker={"view": "ground", "lon": 283.9, "lat": -1.1}),
    intel("Bustani dust storm", "storm", "A local storm is sitting over Bustani.", "news", 0.8, "2110-04-30", marker={"view": "ground", "lon": 283.9, "lat": -1.1, "radiusKm": 300}),
]
ALONE = [intel("Corvane crawler fleet", "crawlerFleet", "The big crawlers are moving to the Phlegra glaciers.", "told", 0.55, "2110-04-20", marker={"view": "ground", "lon": 176, "lat": 47})]
# a rumour placed by an explicit marker: talk & notes layer only
NOTE = [intel("Talk of a strike", "rumour", "Dock hands say the refinery crews will walk out.", "rumour", 0.35, "2110-04-29", marker={"view": "ground", "lon": 330, "lat": 30, "radiusKm": 200})]
# the same ship reported twice (System list must show it once)
SYS = [
    intel("Frontier Lines convoy", "convoy", "Convoy out of lunar orbit.", "news", 0.8, "2110-03-01", marker={"view": "system", "route": {"from": "Luna", "to": "Mars", "depart": "2110-03-29", "arrive": "2110-12-05"}}),
    intel("Frontier Lines convoy", "convoy", "Convoy out of lunar orbit, on schedule.", "news", 0.85, "2110-04-15", marker={"view": "system", "route": {"from": "Luna", "to": "Mars", "depart": "2110-03-29", "arrive": "2110-12-05"}}),
]
ALL = PILE + NEAR + SAME + ALONE + NOTE + SYS
SUBJECTS = 3 + len(NEAR) + len(SAME) + len(ALONE) + len(NOTE) + 1


def save():
    return {
        "v": 1, "id": "gdeclutter", "title": "Declutter test", "created": "2026-01-01", "updated": "2026-01-01", "time": "2110-05-02T10:00Z",
        "player": {"id": "pc1", "name": "Ines Moreau", "gender": "Woman", "age": 33, "born": "Earth",
                   "background": {"id": "debtworker", "label": "Debt-worker", "text": ""}, "homeColony": HERE,
                   "location": HERE + ", market ring", "job": {"id": "ice", "label": "Ice works", "text": ""}, "faction": "Atlantic Accord",
                   "traits": ["Calm", "Honest", "Shrewd"], "skills": {"Diplomacy": 6, "Martial": 5, "Stewardship": 8, "Intrigue": 5, "Learning": 6},
                   "blade": 4, "bladeStyle": "knife", "complication": {"id": "witness", "label": "You saw something", "text": ""},
                   "stats": {"marks": 40, "debt": 3000, "health": 80, "wellbeing": 50, "standing": 25, "renown": 3}, "alive": True,
                   "dynasty": {"surname": "Moreau", "members": []}},
        "people": {},
        "scene": {"text": "The market ring is loud.", "choices": [{"label": "Look around", "action": "Look around"}], "location": HERE + ", market ring", "present": []},
        "log": [{"t": "2110-05-02T10:00Z", "kind": "story", "text": "The market ring is loud."}],
        "chronicle": [], "facts": [], "journal": [], "intel": ALL,
        "world": {}, "settings": {"tier": "default", "showSuggestions": True}, "meta": {"turns": 9, "lastCondense": 0, "opened": True},
    }


def frame(page, sel):
    page.evaluate("""(sel) => { const el = document.querySelector(sel); const top = document.querySelector('.top');
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (top ? top.offsetHeight : 0) - 4); }""", sel)
    page.wait_for_timeout(120)


def vbw(page):
    return float(page.evaluate("document.querySelector('.gm-svg').getAttribute('viewBox')").split()[2])


def click_g(page, selector):
    page.evaluate("(s) => document.querySelector(s).dispatchEvent(new MouseEvent('click', {bubbles: true}))", selector)
    page.wait_for_timeout(250)


def visible_labels(page):
    return page.evaluate("() => [...document.querySelectorAll('.gm-intel text.gm-lab')].filter(t => getComputedStyle(t).display !== 'none' && t.getBBox().width > 0).map(t => t.textContent)")


def run(width, height, port, browser):
    tag = f"declutter-{width}"
    print(f"\n== viewport {width}x{height} ==")
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, has_touch=width < 600)
    ctx.add_init_script(MOCK)
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("https://fonts.gstatic.com/**", lambda r: r.fulfill(status=200, body=""))
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{port}/index.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.get_by_role("button", name="Import a save").click()
    page.locator(".modal textarea").fill(json.dumps(save()))
    page.locator(".modal").get_by_role("button", name="Import").click()
    expect(page.locator(".ro-loc")).to_contain_text(HERE)

    # ---------- migration ----------
    st = page.evaluate("window.__ctx.state.intel")
    check(len(st) == SUBJECTS, f"duplicates collapsed on import: {len(ALL)} items -> {len(st)} (want {SUBJECTS})")
    by = {i["about"]: i for i in st}
    check(by.get("Crawler Four", {}).get("history") == 3 and "#3" in by["Crawler Four"]["text"], "Crawler Four: one item, newest text, heard 3 times")
    check(by.get("Lauren Carter", {}).get("history") == 4 and by["Lauren Carter"]["kind"] == "person", "Lauren Carter: one item (kind person), heard 4 times")
    check(by.get("Accord state colony", {}).get("history") == 3, "Accord state colony: one item")
    # a storyteller-style add of the same subject merges too
    page.evaluate("window.__ctx.intel.add({about: 'crawler four', text: 'The crawler rolls out at dusk.', source: 'told', reliability: 0.6, where: 'Accord state colony'})")
    check(len(page.evaluate("window.__ctx.state.intel")) == SUBJECTS, "a new report about Crawler Four merges instead of appending")

    # ---------- ground map, whole planet ----------
    page.get_by_role("tab", name="Mars").click()
    page.wait_for_function("() => document.querySelectorAll('.gm-dist path').length === 369", timeout=15000)
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Whole planet").click()
    page.wait_for_timeout(300)
    pile_ids = [i["id"] for i in st if i["about"] in ("Crawler Four", "Lauren Carter", "Accord state colony")]
    on_map = page.evaluate("() => [...document.querySelectorAll('.gm-intel [data-id]')].map(g => g.dataset.id).concat(...[...document.querySelectorAll('.gm-intel [data-ids]')].map(g => g.dataset.ids.split(' ')))")
    check(not any(i in on_map for i in pile_ids), f"no marker for the people/colony/note pile ({[i for i in pile_ids if i in on_map]})")
    svg_text = page.locator(".gm-svg").inner_html()
    check("Lauren Carter" not in svg_text and "Crawler Four" not in svg_text, "pile names nowhere on the chart")
    check("· now" not in svg_text and "· now" not in page.locator(".map-side").inner_text(), "no ' · now' suffixes")
    you = page.evaluate("window.__ctx && document.querySelector('.gm-you') ? (() => { const c = document.querySelector('.gm-you circle:nth-of-type(2)'); return [+c.getAttribute('cx'), +c.getAttribute('cy')]; })() : null")
    near_you = page.evaluate("""(y) => { const out = []; for (const g of document.querySelectorAll('.gm-intel > g')) { const c = g.querySelector('circle:nth-of-type(2)') || g.querySelector('circle');
        const cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy'); const k = document.querySelector('.gm-svg').viewBox.baseVal.width / document.querySelector('.gm-svg').clientWidth;
        if (Math.hypot(cx - y[0], cy - y[1]) < 22 * k) out.push(g.dataset.id || g.dataset.ids); } return out; }""", you)
    check(you is not None and not near_you, f"nothing drawn on top of YOU ({near_you})")
    cl = page.evaluate("() => [...document.querySelectorAll('g.gm-cluster')].map(g => +g.dataset.count).sort()")
    check(3 in cl, f"the three nearby markers are one cluster badge showing 3 ({cl})")
    check(2 in cl, f"the two same-spot markers are one cluster badge showing 2 ({cl})")
    labels = visible_labels(page)
    check(labels == [], f"no marker labels at whole-planet zoom ({labels})")
    check(page.locator(".gm-you text").text_content() == "YOU", "YOU label shown")
    check(page.locator("g.gm-mk.gm-note").count() == 0, "Talk & notes layer is off by default")
    check(page.get_by_role("button", name="Talk & notes", exact=True).get_attribute("aria-pressed") == "false", "Talk & notes chip is off")
    hits = page.evaluate("() => [...document.querySelectorAll('g.gm-cluster, g.gm-mk')].map(g => { const r = g.querySelector('circle').getBoundingClientRect(); return Math.round(r.width); })")
    check(hits and min(hits) >= 43, f"44 px hit areas on markers and clusters (min {min(hits) if hits else None})")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-01-planet.png"))

    # side list: map items, then talk & notes collapsed
    check(page.locator(".map-intel > .map-list .map-item").count() == len(NEAR) + len(SAME) + len(ALONE), "the 'What you know' list shows the map items once each")
    check(page.locator(".map-notes summary").inner_text().startswith("Talk & notes (4)"), f"talk & notes section counts 4 ({page.locator('.map-notes summary').inner_text()})")
    check("heard 3×" in page.locator(".map-notes").text_content(), "talk & notes item shows how often it was heard")

    # ---------- cluster that can separate: zooms in ----------
    w0 = vbw(page)
    click_g(page, "g.gm-cluster[data-count='3']")
    page.wait_for_timeout(200)
    w1 = vbw(page)
    check(w1 < w0 * 0.6, f"clicking the 3-cluster zooms in ({w0:.1f} -> {w1:.1f})")
    ids3 = [i["id"] for i in st if i["about"] in [x["about"] for x in NEAR]]
    sep = page.evaluate("(ids) => ids.filter(id => document.querySelector(`g.gm-mk[data-id='${id}']`)).length", ids3)
    check(sep == 3, f"after zooming the three markers are separate ({sep}/3)")
    check(not page.locator(".map-card").is_visible(), "zooming a cluster opens no card")
    labels = visible_labels(page)
    check(all(l in ["Frontier road train", "Accord garrison detail", "Dustriders <b>east</b>"] for l in labels) and len(labels) == 3, f"lone markers get their names when zoomed in ({labels})")
    check(page.evaluate("document.querySelectorAll('.gm-intel b').length") == 0, "markup in a label stays text")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-02-cluster-zoomed.png"))

    # ---------- cluster on one spot: opens a list ----------
    page.get_by_role("button", name="Whole planet").click()
    page.wait_for_timeout(300)
    for _ in range(3):  # click until it cannot zoom further apart (same spot -> list)
        if page.locator(".map-card").is_visible():
            break
        click_g(page, "g.gm-cluster[data-count='2']")
    expect(page.locator(".map-card")).to_be_visible()
    card = page.locator(".map-card").inner_text()
    check("2 here" in card.lower() and "Seal breach at Bustani" in card and "Bustani dust storm" in card, "same-spot cluster opens a list of its items")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-03-cluster-list.png"))
    page.locator(".map-card .map-item", has_text="Bustani dust storm").click()
    page.wait_for_timeout(200)
    card = page.locator(".map-card").inner_text()
    check("local storm" in card and "News" in card, "a list item opens its own card")
    check(page.locator("g.gm-cluster.on").count() == 1, "the cluster holding the selected item is highlighted")
    page.locator(".map-close").click()

    # ---------- find me: zoomed on YOU, clean reticle ----------
    page.get_by_role("button", name="Find me").click()
    page.wait_for_timeout(300)
    labels = visible_labels(page)
    check(not any(x in labels for x in ("Crawler Four", "Lauren Carter", "Accord state colony")), f"no pile at the player's spot when zoomed in ({labels})")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-04-you.png"))

    # ---------- talk & notes layer on: the rumour with a marker shows, people still do not ----------
    page.get_by_role("button", name="Talk & notes", exact=True).click()
    page.get_by_role("button", name="Whole planet").click()
    page.wait_for_timeout(300)
    note_id = [i["id"] for i in st if i["about"] == "Talk of a strike"][0]
    shown = page.evaluate("(id) => !!document.querySelector(`g.gm-mk[data-id='${id}']`) || [...document.querySelectorAll('g.gm-cluster')].some(g => g.dataset.ids.split(' ').includes(id))", note_id)
    check(shown, "with Talk & notes on, the rumour placed by its marker shows")
    check("Lauren Carter" not in page.locator(".gm-svg").inner_html(), "people without a marker still stay off the chart")
    page.get_by_role("button", name="Talk & notes", exact=True).click()
    page.wait_for_timeout(200)
    check(page.evaluate("(id) => !document.querySelector(`g.gm-mk[data-id='${id}']`)", note_id), "Talk & notes off hides it again")
    if width < 600:
        page.locator(".map-notes summary").click()
        page.screenshot(path=str(SHOTS / f"{tag}-05-side.png"), full_page=True)

    # ---------- System: no duplicate ships ----------
    page.get_by_role("tab", name="System").click()
    page.wait_for_timeout(300)
    labs = page.locator(".map-intel .map-item-label").all_inner_texts()
    check(labs.count("Frontier Lines convoy") == 1, f"System list shows the convoy once ({labs})")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-06-system.png"))

    small = page.evaluate("() => [...document.querySelectorAll('.map-btn, .map-chip, .map-item')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).length")
    check(small == 0, f"map controls are at least 44px tall ({small} smaller)")
    check(not errors, f"no console errors {errors[:5] if errors else ''}")
    ctx.close()


def main():
    if not (DIST / "index.html").exists() or not (DIST / "mars.jpg").exists():
        sys.exit("dist incomplete: run node tools/build.js first")
    SHOTS.mkdir(exist_ok=True)
    port = free_port()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(DIST)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run(1400, 900, port, browser)
            run(390, 844, port, browser)
            browser.close()
    finally:
        srv.terminate()
    print(f"\n{'FAILED: ' + str(len(failures)) if failures else 'ALL PASSED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
