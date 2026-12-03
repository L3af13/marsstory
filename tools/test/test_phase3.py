"""Phase 3 end-to-end test: the Mars ground map and the System plot (Playwright, Python).

Run `node tools/build.js` first (or `npm test`). Serves dist/ on its own free port, mocks window.claude.use
(tools/test/mock_claude.js), imports a save carrying intel with ground and system markers of every style plus
hidden world state, and checks at 1400px and 390px: markers, cards, district and settlement info, layer
toggles, the display-only time scrubber, the Silence banner, escaping and fog of war. Screenshots go to
tools/test/shots/p3-*.png.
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
# Strings that exist only in state.world (or hidden colony stats) and must never reach the DOM.
WORLD_ONLY = ["GHOST_ARMADA_ZQ", "SECRET_OWNER_ZQ", "SECRET_PLAN_ZQ", "SECRET_COLONY_STAT_ZQ", "SECRET_EVENT_ZQ", "SECRET_CLOCK_ZQ",
              "Prestige site; a target", "Life-support reserve", "Stability (1-5)", "Deuterium output"]
failures = []


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        failures.append(msg)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def intel(i, about, kind, text, source, rel, as_of, where="", marker=None):
    it = {"id": f"i{i}", "about": about, "kind": kind, "text": text, "source": source, "reliability": rel, "asOf": as_of, "where": where}
    if marker:
        it["marker"] = marker
    return it


GROUND = [
    intel(1, "Frontier Lines convoy", "convoy", "Six haulers and an escort rover heading north on the Amazonis road.", "seen", 0.95, "2110-04-30T09:00Z", marker={"view": "ground", "lon": 190, "lat": 30}),
    intel(2, "Compact troops at Phlegra", "garrison", "A company report says forty more Qilian soldier-builders arrived at the survey camp.", "report", 0.7, "2110-04-10", "Phlegra survey camp"),
    intel(3, "Dustriders south of Bastion", "band", "Drivers swear a band of dustriders is shadowing the road south of Bastion.", "rumour", 0.3, "2110-02-01", marker={"view": "ground", "lon": 203, "lat": -2, "radiusKm": 300}),
    intel(4, "Storm over Valles", "storm", "Weather bulletin: a regional storm is building over eastern Valles Marineris.", "news", 0.8, "2110-04-25", marker={"view": "ground", "lon": 300, "lat": -12, "radiusKm": 600}),
    intel(5, "Seal breach at the refinery", "incident", "You saw the medics carry two crew out of refinery hall three.", "seen", 1.0, "2110-05-01", "Corvane Arcadia"),
    intel(6, "Corvane crawler fleet", "crawlerFleet", "Someone on shift said the big crawlers were moving to the Phlegra glaciers.", "told", 0.55, "2110-04-20", marker={"view": "ground", "lon": 176, "lat": 47}),
    intel(7, "Road train to Utopia", "roadTrain", "Undercurrent chatter: an unscheduled road train left Zhurong for Utopia.", "undercurrent", 0.45, "2110-03-15", marker={"view": "ground", "lon": 113, "lat": 36}),
    intel(8, "A stranger <img src=x onerror=window.__mx=1>", "person", "Asked about you by name <script>window.__my=1</script>.", "told", 0.5, "2110-04-28", "Corvane Arcadia"),
]
SYSTEM = [
    intel(9, "The spring convoy", "convoy", "Frontier Lines convoy out of lunar orbit, due at Phobos in late October.", "report", 0.8, "2110-02-12", marker={"view": "system", "route": {"from": "Luna", "to": "Mars", "depart": "2110-02-12", "arrive": "2110-10-29"}}),
    intel(10, "Corvane tanker Halcyon", "tanker", "Fuelling at the Accord quarter.", "seen", 0.95, "2110-04-29", marker={"view": "system", "body": "Phobos"}),
    intel(11, "Accord escort squadron", "fleet", "Dock talk: an Accord squadron is holding high orbit.", "rumour", 0.35, "2110-03-20", marker={"view": "system", "body": "Mars"}),
    intel(12, "Ceres station", "station", "News: a Concord survey station has opened on Ceres.", "news", 0.6, "2110-01-05", marker={"view": "system", "body": "Ceres"}),
    intel(13, "Salvagers in the Scar", "fleet", "Report of a salvage flotilla working the Scar.", "report", 0.6, "2110-04-01", marker={"view": "system", "body": "Scar"}),
    intel(14, "Return convoy", "convoy", "The return convoy should leave Phobos for Earth in June.", "news", 0.7, "2110-04-15", marker={"view": "system", "route": {"from": "Mars", "to": "Earth", "depart": "2110-06-10", "arrive": "2111-03-01"}}),
    intel(15, "He3 tanker", "tanker", "Yutu tanker loading at a lunar depot.", "report", 0.7, "2110-04-20", marker={"view": "system", "body": "Luna"}),
]


def save(time_iso="2110-05-02T10:00Z"):
    return {
        "v": 1, "id": "gmaptest", "title": "Map test", "created": "2026-01-01", "updated": "2026-01-01", "time": time_iso,
        "player": {"id": "pc1", "name": "Ines Moreau", "gender": "Woman", "age": 33, "born": "Earth",
                   "background": {"id": "debtworker", "label": "Debt-worker", "text": ""}, "homeColony": "Corvane Arcadia",
                   "location": "Corvane Arcadia, crawler yard", "job": {"id": "ice", "label": "Ice works", "text": ""}, "faction": "Corvane",
                   "traits": ["Calm", "Honest", "Shrewd"], "skills": {"Diplomacy": 6, "Martial": 5, "Stewardship": 8, "Intrigue": 5, "Learning": 6},
                   "blade": 4, "bladeStyle": "knife", "complication": {"id": "witness", "label": "You saw something", "text": ""},
                   "stats": {"marks": 40, "debt": 3000, "health": 80, "wellbeing": 50, "standing": 25, "renown": 3}, "alive": True,
                   "dynasty": {"surname": "Moreau", "members": []}},
        "people": {},
        "scene": {"text": "The crawler yard is loud.", "choices": [{"label": "Look around", "action": "Look around"}], "location": "Corvane Arcadia, crawler yard", "present": []},
        "log": [{"t": "2110-05-02T10:00Z", "kind": "story", "text": "The crawler yard is loud."}],
        "chronicle": [], "facts": [], "journal": [], "intel": GROUND + SYSTEM,
        "world": {"pressures": {"earthGrip": {"Corvane Arcadia": 0.6}, "marsSentiment": 0.3, "colonyRelations": {}},
                  "colonies": {"Corvane Arcadia": {"stats": {"note": "SECRET_COLONY_STAT_ZQ"}, "mood": "tense", "groups": []}},
                  "powers": {"accord": {"goals": [], "resources": {}, "plan": "SECRET_PLAN_ZQ", "lastMoves": []}},
                  "clocks": [{"id": "c1", "label": "SECRET_CLOCK_ZQ", "ticks": 2, "max": 6, "hidden": True}],
                  "entities": {"e1": {"kind": "fleet", "owner": "SECRET_OWNER_ZQ", "label": "GHOST_ARMADA_ZQ", "pos": {"lon": 150, "lat": 10}, "route": None, "eta": None},
                               "e2": {"kind": "convoy", "owner": "SECRET_OWNER_ZQ", "label": "GHOST_ARMADA_ZQ", "pos": {"view": "system", "body": "Vesta"}}},
                  "events": [{"text": "SECRET_EVENT_ZQ"}]},
        "settings": {"tier": "default", "showSuggestions": True}, "meta": {"turns": 1, "lastCondense": 0, "opened": True},
    }


def dom(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script').forEach(s => s.remove()); return b.outerHTML; }")


def no_world(page, where):
    html = dom(page)
    leaks = [w for w in WORLD_ONLY if w in html]
    check(not leaks, f"[{where}] no world-only or hidden colony data in DOM {leaks if leaks else ''}")


def frame(page, sel):
    """Scroll so a map stage sits just under the sticky header before a screenshot."""
    page.evaluate("""(sel) => { const el = document.querySelector(sel); const top = document.querySelector('.top');
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (top ? top.offsetHeight : 0) - 4); }""", sel)
    page.wait_for_timeout(100)


def run(width, height, port, browser):
    tag = f"p3-{width}"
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
    expect(page.locator(".ro-loc")).to_contain_text("Corvane Arcadia")
    t0 = page.evaluate("window.__ctx.state.time")

    # ---------- ground map ----------
    page.get_by_role("tab", name="Mars").click()
    page.wait_for_function("() => document.querySelectorAll('.gm-dist path').length === 369", timeout=15000)
    page.wait_for_timeout(400)
    check(page.locator(".gm-hold path").count() >= 12, "holdings layer drawn")
    check(page.locator(".gm-set g").count() >= 1, "settlements drawn")
    check(page.locator(".map-intel .map-item").count() == len(GROUND), f"intel list has {len(GROUND)} ground items")
    if width > 600:
        drawn = page.evaluate("() => document.querySelectorAll('g.gm-mk').length + [...document.querySelectorAll('g.gm-cluster')].reduce((n, g) => n + +g.dataset.count, 0)")
        check(drawn == len(GROUND) - 1, f"all map-worthy ground markers on the whole-planet view, singly or in clusters ({drawn}); the person stays off the chart")
    check(page.locator("g.gm-mk.gm-solid").count() >= 1 and page.locator("g.gm-mk.gm-point").count() >= 1 and page.locator("g.gm-mk.gm-fuzzy").count() >= 1 or width < 600, "solid, point and fuzzy markers present")
    check(page.locator(".gm-rumour ellipse").count() >= 3 or width < 600, "rumour areas drawn")
    check(page.locator(".gm-you circle").count() >= 1, "player position marker drawn")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-01-mars.png"))
    no_world(page, "Mars tab")

    # click a marker via the list (works at both widths: it centres the map first)
    page.locator(".map-item", has_text="Frontier Lines convoy").click()
    expect(page.locator(".map-card")).to_be_visible()
    card = page.locator(".map-card").inner_text()
    check("Six haulers" in card and "Seen with your own eyes" in card and "solid" in card.lower(), "marker card shows text, source and reliability")
    check("2 days ago" in card or "days ago" in card, "marker card shows age")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-02-marker-card.png"))
    # click a marker directly on the map
    page.locator(".map-close").click()
    page.locator(".map-item", has_text="Dustriders").click()
    page.wait_for_timeout(200)
    page.locator("g.gm-mk[data-id=i3] > circle").first.click(force=True)
    expect(page.locator(".map-card")).to_contain_text("Rumour")
    check(any(w in page.locator(".map-card").inner_text().lower() for w in ("unconfirmed", "doubtful")), "rumour reliability shown in words")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-03-rumour.png"))
    # escaping: markup in intel label stays text
    page.locator(".map-notes summary").click()  # people are talk & notes: listed, not on the chart
    page.locator(".map-item", has_text="A stranger").click()
    page.wait_for_timeout(200)
    check(page.evaluate("typeof window.__mx === 'undefined' && typeof window.__my === 'undefined'"), "markup in intel did not run")
    check("<img src=x onerror=window.__mx=1>" in page.locator(".map-card").inner_text().lower(), "intel markup shown as literal text")
    check(page.locator(".map-card img, .map-card script").count() == 0, "no injected elements in card")

    # settlement: public record only
    page.locator(".map-close").click()
    page.get_by_role("button", name="Find me").click()  # notes have no place on the chart; go back to the player
    page.wait_for_timeout(200)
    page.evaluate("() => { const g = [...document.querySelectorAll('.gm-set g[role=button]')].find(x => x.getAttribute('aria-label').startsWith('Corvane Arcadia')); g.dispatchEvent(new MouseEvent('click', {bubbles: true})); }")
    expect(page.locator(".map-card")).to_contain_text("Public record")
    check("Population" in page.locator(".map-card").inner_text() or "POPULATION" in page.locator(".map-card").inner_text(), "settlement card shows public stats")
    no_world(page, "settlement card")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-04-settlement.png"))
    page.locator(".map-close").click()

    # district click (pointer down/up without moving) on an empty spot
    page.get_by_role("button", name="Whole planet").click()
    page.locator(".gm-stage").scroll_into_view_if_needed()
    page.wait_for_timeout(200)
    box = page.locator(".gm-stage").bounding_box()
    x, y = box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.82
    if width < 600:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)
    page.wait_for_timeout(300)
    check(page.locator(".map-card").is_visible() and "District" in page.locator(".map-card").inner_text().title(), "district click opens public district info")
    check("Altitude" in page.locator(".map-card").inner_text().title(), "district info has altitude")
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-05-district.png"))
    page.locator(".map-close").click()

    # drag pans without selecting
    vb0 = page.evaluate("document.querySelector('.gm-svg').getAttribute('viewBox')")
    page.get_by_role("button", name="Zoom in").click()
    page.get_by_role("button", name="Zoom in").click()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] / 2 - 120, box["y"] + box["height"] / 2 - 40, steps=6)
    page.mouse.up()
    page.wait_for_timeout(200)
    check(page.evaluate("document.querySelector('.gm-svg').getAttribute('viewBox')") != vb0, "zoom and drag move the view")
    check(not page.locator(".map-card").is_visible(), "a drag does not select a district")
    # layers
    page.get_by_role("button", name="Holdings", exact=True).click()
    check(page.evaluate("getComputedStyle(document.querySelector('.gm-hold')).display") == "none", "holdings layer toggles off")
    page.get_by_role("button", name="Holdings", exact=True).click()
    page.get_by_role("button", name="Intel", exact=True).click()
    check(page.evaluate("getComputedStyle(document.querySelector('.gm-intel')).display") == "none", "intel layer toggles off")
    page.get_by_role("button", name="Intel", exact=True).click()
    frame(page, ".gm-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-06-zoomed.png"))
    if width < 600:
        page.screenshot(path=str(SHOTS / f"{tag}-07-mars-side.png"), full_page=True)

    # ---------- system ----------
    page.get_by_role("tab", name="System").click()
    page.wait_for_timeout(300)
    check(page.locator(".sys-svg g.sys-mk").count() >= 2 and page.locator(".sys-svg g.sys-chip").count() == 2, f"system markers and planet chips drawn ({page.locator('.sys-svg g.sys-mk').count()})")
    check(page.locator(".map-intel .map-item").count() == len(SYSTEM), f"system list has {len(SYSTEM)} items")
    now_txt = page.locator(".sys-now").inner_text()
    check("AU" in now_txt and "min" in now_txt, "distance and light lag shown")
    check(page.locator(".sys-date").inner_text().endswith("2110"), "plot dated to game time")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-10-system.png"))
    no_world(page, "System tab")
    page.locator(".map-item", has_text="The spring convoy").click()
    expect(page.locator(".map-card")).to_contain_text("in transit")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-11-convoy.png"))
    pos0 = page.evaluate("() => { const g = document.querySelector('g.sys-mk[data-id=i9] circle:last-of-type'); return g ? [g.getAttribute('cx'), g.getAttribute('cy')] : null; }")
    # scrub: display only
    page.locator(".map-close").click()
    page.evaluate("() => { const r = document.querySelector('.sys-range'); r.value = 120; r.dispatchEvent(new Event('input', {bubbles: true})); }")
    page.wait_for_timeout(200)
    check(page.evaluate("window.__ctx.state.time") == t0, "scrubbing does not change state.time")
    check(page.locator(".sys-scrubnote").is_visible() and "+120" in page.locator(".sys-scrubnote").inner_text(), "projection note shows the offset")
    pos1 = page.evaluate("() => { const g = document.querySelector('g.sys-mk[data-id=i9] circle:last-of-type'); return g ? [g.getAttribute('cx'), g.getAttribute('cy')] : null; }")
    check(pos0 != pos1, "convoy moves along its arc when scrubbing")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-12-scrubbed.png"))
    page.get_by_role("button", name="Back to now").click()
    check(page.locator(".sys-range-lab").inner_text().lower() == "now" and page.evaluate("window.__ctx.state.time") == t0, "back to now")
    # local views
    page.get_by_role("button", name="Mars & moons").click()
    page.wait_for_timeout(200)
    check(page.locator(".sys-svg g.sys-mk").count() >= 2, "Mars view shows Phobos/Mars markers")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-13-mars-moons.png"))
    page.get_by_role("button", name="Earth & Luna").click()
    page.wait_for_timeout(200)
    check(page.locator(".sys-svg g.sys-mk").count() >= 2 and "SCAR" in page.locator(".sys-svg").inner_html(), "Earth view shows Luna/Scar markers")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-14-earth-luna.png"))
    page.get_by_role("button", name="Inner system").click()

    # ---------- the Silence (test sets game time directly) ----------
    sil = page.evaluate("window.__ctx.rules.calendar.nextSilence('2111-01-01')")
    page.evaluate(f"window.__ctx.mutate(s => {{ s.time = '{sil['conjunction']}T12:00Z'; }})")
    page.wait_for_timeout(300)
    check(page.locator(".sys-banner").is_visible() and "SILENCE" in page.locator(".sys-banner").inner_text().upper(), "Silence banner during conjunction")
    check(page.locator(".ro-flag").count() == 1, "header shows the Silence flag")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-15-silence.png"))
    if width < 600:
        page.screenshot(path=str(SHOTS / f"{tag}-16-system-side.png"), full_page=True)
    no_world(page, "System in the Silence")

    # 44px targets
    small = page.evaluate("() => [...document.querySelectorAll('.map-btn, .map-chip, .sys-modes button, .map-item, .sys-step')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).length")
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
