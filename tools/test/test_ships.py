"""Spacecraft end-to-end test (Playwright, Python).

Run `node tools/build.js` first. Serves dist/ on its own free port, mocks window.claude.use
(tools/test/mock_claude.js: its world turn lands a Bastion dropship from the FLEET ROSTER at the
player's colony and sends an official-only leak about the Q-ship), then at 1400px and 390px:
new game -> day-one public ship intel (Taishan, the Accord squadron under Resolute, Weather Gauge
with the convoy) is on the System tab with its class -> the marker card shows Ship/Class/Owner ->
skip a month -> the world prompt carried the fleet roster and the dropship landed -> the player saw
it (name and class in the intel, a ground marker on the Mars tab with its class) -> no hidden ships
(the Q-ship, the smuggler's courier, the Meridian Grace, world-only squadron ships) or hidden
statuses anywhere in the DOM -> no console errors. Screenshots land in tools/test/shots/ships-*.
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
# Ships nobody outside their owners knows about on day one, and hidden world text.
HIDDEN = ["Running Free", "Q-ship", "Q-hauler", "Dust Devil", "Meridian Grace", "QC-21 Hengshan", "QC-09 Tianshan", "QC-14 Kunlun",
          "Lise Meitner", "Sea Room", "SHIPSECRET-CANARY", "HIDDENSTATUS", "HIDDENMOVE", "SECRET", "poses as a hauler", "FLEET ROSTER"]

failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


def free_port(start=8960):
    for p in range(start, start + 200):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


def dom(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script').forEach(s => s.remove()); return b.outerHTML; }")


def no_hidden(page, where):
    html = dom(page)
    found = [w for w in HIDDEN if w in html]
    check(not found, f"[{where}] no hidden ships or world text in the DOM {found if found else ''}")


def wait_idle(page, timeout=20000):
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=timeout)


def frame(page, sel):
    page.evaluate("""(sel) => { const el = document.querySelector(sel); const top = document.querySelector('.top');
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (top ? top.offsetHeight : 0) - 4); }""", sel)
    page.wait_for_timeout(120)


def new_game(page):
    page.get_by_role("button", name="Begin a new life").click()
    page.locator(".field input[type=text]").fill("Ship Watcher")
    page.get_by_role("button", name="Woman").click()
    page.locator("input[type=number]").fill("30")
    page.get_by_role("button", name="Next").click()
    page.locator("label.opt", has_text="Debt-worker").click()
    page.get_by_role("button", name="Next").click()
    page.locator("label.opt", has_text="Corvane Arcadia").click()
    page.locator("label.opt", has_text="Crawler crew").click()
    page.get_by_role("button", name="Next").click()
    for t in ["Brave", "Calm", "Diligent"]:
        page.locator(".chip", has_text=t).first.click()
    page.get_by_role("button", name="Next").click()
    page.locator("label.opt", has_text="You saw something").click()
    page.get_by_role("button", name="Next").click()
    expect(page.locator(".wiz-title")).to_have_text("Registry entry")
    page.get_by_role("button", name="Begin this life").click()
    expect(page.locator(".turn.now")).to_be_visible(timeout=15000)
    wait_idle(page)


def run(width, height, port, browser):
    tag = f"ships-{width}"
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
    check(page.evaluate("window.__ctx.rules.ships.classNames().length") == 23, "ctx.rules.ships is loaded from data/ships.json")
    ship = page.evaluate("window.__ctx.rules.ships.makeShip({owner: 'corvane-fleet', cls: 'Destroyer', rng: window.__ctx.rng})")
    check(ship["class"] == "Destroyer" and ship["owner"] == "House Corvane" and ship["name"] != "Kestrel", f"makeShip works in the page ({ship['name']})")
    new_game(page)

    # ---------- the world's fleet and day-one public ship intel ----------
    w0 = page.evaluate("JSON.parse(JSON.stringify(window.__ctx.state.world))")
    fleet = {e["ship"]["name"]: e for e in w0["entities"].values() if e.get("ship")}
    check(len(fleet) >= 25 and "Taishan" in fleet and "Running Free" in fleet and "Meridian Grace" not in fleet, f"starting fleet seeded ({len(fleet)} ships; no Meridian Grace)")
    intel = page.evaluate("window.__ctx.state.intel")
    ships = {i["ship"]["name"]: i for i in intel if i.get("ship")}
    check(set(ships) == {"Taishan", "Resolute", "Weather Gauge"}, f"day-one public ship intel: {sorted(ships)}")
    check(ships.get("Taishan", {}).get("ship", {}).get("class") == "Monitor" and ships.get("Weather Gauge", {}).get("ship", {}).get("class") == "Cruiser", "ship intel carries the class")

    page.get_by_role("tab", name="System").click()
    page.wait_for_timeout(500)
    items = page.locator(".map-intel .map-item")
    texts = [items.nth(i).inner_text() for i in range(items.count())]
    for name, cls in [("Taishan", "Monitor"), ("Resolute", "Escort"), ("Weather Gauge", "Cruiser")]:
        check(any(name in t and cls in t for t in texts), f"System list shows {name} with its class {cls}")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-01-system.png"))
    page.locator(".map-item", has_text="Taishan").click()
    expect(page.locator(".map-card")).to_be_visible()
    card = page.locator(".map-card").inner_text().lower()
    check("monitor" in card and "class" in card and "compact" in card and "taishan" in card, "marker card shows ship, class and owner")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-02-system-card.png"))
    page.locator(".map-close").click()
    page.locator(".map-item", has_text="Weather Gauge").click()
    page.wait_for_timeout(200)
    card = page.locator(".map-card").inner_text().lower()
    check("cruiser" in card and "luna" in card and "arrives" in card, "the escort's card shows its class and the convoy route")
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-03-system-escort.png"))
    page.locator(".map-close").click()
    no_hidden(page, "System tab, day one")

    # ---------- a season passes (three world turns): the first lands a dropship ----------
    page.get_by_role("tab", name="Story").click()
    page.get_by_role("button", name="Season").click()
    wait_idle(page, 30000)
    page.wait_for_timeout(300)
    wp = page.evaluate("window.__prompts.filter(p => p.includes('YOU ARE THE WORLD ENGINE')).at(-1) || ''")
    check("FLEET ROSTER" in wp and "ship-taishan" in wp and "boarding fights are blade fights" in wp, "the world-turn prompt carried the fleet roster and the ship rules")
    drop = page.evaluate("window.__dropship")
    check(drop is not None, f"the mock found a Bastion dropship in the roster ({drop})")
    w1 = page.evaluate("JSON.parse(JSON.stringify(window.__ctx.state.world))")
    if drop:
        e = w1["entities"].get(drop["id"], {})
        check(e.get("pos") and not e.get("body") and "Arcadia" in (e.get("at") or ""), f"the dropship landed at Corvane Arcadia ({e.get('at')})")
    check(w1["entities"]["ship-qc-21-hengshan"].get("body") == "Mars", "the interdictor moved to Mars orbit")
    intel = page.evaluate("window.__ctx.state.intel")
    seen = [i for i in intel if i.get("ship") and drop and i["ship"]["name"] == drop["name"]]
    check(len(seen) >= 1 and seen[0]["source"] == "seen" and seen[0]["ship"]["class"] == "Dropship" and drop["name"] in seen[0]["text"] and "dropship" in seen[0]["text"].lower(),
          "the player saw the dropship land: name and class in the intel")
    check(seen and seen[0]["marker"]["view"] == "ground" and seen[0]["kind"] == "fleet", "the landing has a ground marker")
    check(not any("SHIPSECRET-CANARY" in i["text"] for i in intel), "an official-only leak about the Q-ship did not reach a crew hand")

    page.get_by_role("tab", name="Mars").click()
    page.wait_for_function("() => document.querySelectorAll('.gm-dist path').length > 300", timeout=15000)
    page.wait_for_timeout(300)
    if drop:
        page.locator(".map-item", has_text="Dropship").first.click()
        expect(page.locator(".map-card")).to_be_visible()
        card = page.locator(".map-card").inner_text().lower()
        check("dropship" in card and drop["name"].lower() in card and "seen with your own eyes" in card, "the Mars tab card shows the dropship's name and class")
        frame(page, ".gm-stage")
        page.screenshot(path=str(SHOTS / f"{tag}-04-mars-dropship.png"))
    no_hidden(page, "Mars tab")

    page.get_by_role("tab", name="System").click()
    page.wait_for_timeout(400)
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-05-system-after.png"))
    page.locator(".sys-modes button", has_text="Mars").click()
    page.wait_for_timeout(300)
    frame(page, ".sys-stage")
    page.screenshot(path=str(SHOTS / f"{tag}-06-system-mars.png"))
    no_hidden(page, "System tab after a month")
    for name in ["Story", "Character", "People", "Journal", "Saves"]:
        page.get_by_role("tab", name=name).click()
        page.wait_for_timeout(120)
        no_hidden(page, name)

    check(not errors, f"no console errors {errors[:5] if errors else ''}")
    ctx.close()


def main():
    if not (DIST / "index.html").exists():
        sys.exit("dist/index.html missing: run node tools/build.js first")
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
