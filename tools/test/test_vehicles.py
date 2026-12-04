"""Vehicles: end-to-end test (Playwright, Python, mocked capabilities).

Run `node tools/build.js` first. At 1400px (Julian Corvane, Corvane Arcadia) and 390px (Zhao Ming, Utopia):
- Leader: the Colony tab's Vehicles panel shows the leader's own fleet (count, condition, jobs, a capacity
  summary); the order builder adds reassign / repair / buy orders (structured decree ids); End month carries the
  fleet section and VEHICLE ORDER lines in ONE combined call; the orders apply (crawlers parked, broken ones in
  the shop, rovers on order); the storyteller's raid on the road trains is clamped (4 claimed, 1 lost) and shown
  on the Briefing; the Mars tab shows the leader's own road train as a seen marker. FOG: other colonies' fleets
  (canaries) never reach the DOM. Save, reload, load keeps the fleet.
- Person: a crawler-crew character gets "Your vehicle" on the Character tab (name, condition, crew from the
  circle); the turn prompt carries the section; a turn reply's vehicle change applies (condition, crew, note with
  markup shown as text); an old save without a vehicle gets one on the next turn; save/load keeps it.
- No console errors; 44px targets. Screenshots: tools/test/shots/vehicles-*.png
"""
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_leader as T  # noqa: E402

SHOTS = T.SHOTS
H = T.H
CANARY = "7777"
failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


S, tab, wait_idle = T.S, T.tab, T.wait_idle


def panel(page):
    return page.locator(".ld-panel[data-panel=vehicles]")


def build_order(page, action, vtype, n, **kw):
    if not page.locator(".vh-order").evaluate("d => d.open"):
        page.locator(".vh-order summary").click()
        page.wait_for_timeout(80)
    page.locator("#vh-action").select_option(action)
    page.wait_for_timeout(80)
    page.locator("#vh-type").select_option(vtype)
    page.wait_for_timeout(80)
    page.locator("#vh-n").fill(str(n))
    page.locator("#vh-n").dispatch_event("change")
    page.wait_for_timeout(80)
    for k, v in kw.items():
        page.locator(f"#vh-{k}").select_option(v)
        page.wait_for_timeout(80)
    why = page.locator(".vh-why").inner_text()
    btn = page.locator(".vh-add")
    enabled = btn.is_enabled()
    if enabled:
        btn.click()
        page.wait_for_timeout(120)
    return enabled, why


def run_leader(width, height, port, browser, colony, leader, yard, crawlers):
    tag = f"vehicles-{width}"
    print(f"\n== {tag} leader: {leader} of {colony} ==")
    ctx, page, errors = T.setup(browser, width, height)
    T.title_page(page, port)
    T.start_notable(page, colony, leader)
    T.seed_canaries(page)
    page.evaluate(f"""() => window.__ctx.mutate(s => {{
      for (const [n, c] of Object.entries(s.world.colonies)) if (n !== s.leader.colony) {{
        for (const e of c.vehicles) {{ e.count = {CANARY}; e.condition.worn = {CANARY}; }}
        c.fleet.log.push({{ month: '2110-03', text: '{H}-fleet-log ' + n }});
      }}
      const cr = s.world.colonies[s.leader.colony].vehicles.find(e => e.type === 'crawler');
      cr.condition.broken = 2; cr.condition.worn -= 2; cr.assigned.ice -= 2; cr.assigned.idle += 2;
    }})""")
    check(S(page, "Object.values(s.world.colonies).every(c => Array.isArray(c.vehicles) && c.fleet && c.fleet.base)"), "every colony has a (hidden) fleet")

    # ---------- the panel ----------
    tab(page, "colony")
    expect(panel(page)).to_be_visible()
    check(panel(page).locator(".kicker").first.inner_text().strip().upper() == "VEHICLES", "the Colony tab has a Vehicles panel")
    row = panel(page).locator(".vh-row[data-type=crawler]")
    check(row.locator(".vh-count").inner_text() == str(crawlers), f"crawlers: {crawlers} (canon)")
    check("2 broken" in row.locator(".vh-legend").inner_text() and "Ice" in row.locator(".vh-jobs").inner_text().title(), "condition and jobs shown per type")
    check(panel(page).locator(".vh-row").count() >= 5, f"every type in the fleet ({panel(page).locator('.vh-row').count()})")
    summ = panel(page).locator(".vh-summary").inner_text()
    check(bool(summ.strip()), f"a capacity summary line ({summ})")
    check("broken machines waiting" in panel(page).inner_text(), "the broken crawlers are called out")
    check("dropship" in panel(page).locator(".hint").inner_text().lower() or "Landers and dropships" in panel(page).inner_text(), "landers and dropships cross-referenced to Security")
    html = T.body_html(page)
    check(CANARY not in html and f"{H}-fleet-log" not in html, "fog: other colonies' fleets are not in the DOM")
    panel(page).scroll_into_view_if_needed()
    panel(page).screenshot(path=str(SHOTS / f"{tag}-01-panel.png"))

    # ---------- orders through the builder ----------
    ok1, why1 = build_order(page, "move", "crawler", 3, **{"from": "ice", "to": "idle"})
    check(ok1, f"reassign: 3 crawlers from the ice to idle ({why1})")
    ok2, why2 = build_order(page, "repair", "crawler", 2)
    check(ok2 and "shop" in why2, f"repair: 2 crawlers to the shop ({why2})")
    ok3, why3 = build_order(page, "buy", "rover", 2, yard=yard)
    check(ok3 and "marks" in why3, f"buy: 2 rovers from the yard ({why3})")
    page.locator("#vh-type").select_option("thrummer")
    page.wait_for_timeout(80)
    yards = page.locator("#vh-yard option").all_inner_texts()
    check(yards == ["Earth (next convoy)"], f"thrummers only come from Earth ({yards})")
    check("from Earth on the next convoy" in page.locator(".vh-why").inner_text(), "with the convoy's landing date")
    ok5, why5 = build_order(page, "move", "crawler", 99, **{"from": "idle", "to": "ice"})
    check(not ok5 and "Not now" in why5, f"too many: refused ({why5})")
    decs = [o.get("decree", "") for o in S(page, "s.leader.orders")]
    check(any(d.startswith("veh:move:crawler:3:ice:idl") for d in decs) and "veh:repair:crawler:2" in decs and f"veh:buy:rover:2:{yard}" in decs, f"structured orders added ({[d for d in decs if d.startswith('veh')]})")
    small = T.small_targets(page, ".ld-panel[data-panel=vehicles] button, .ld-panel[data-panel=vehicles] select, .ld-panel[data-panel=vehicles] input, .ld-panel[data-panel=vehicles] summary")
    check(not small, f"panel: 44px targets ({small})")
    panel(page).locator(".vh-order").scroll_into_view_if_needed()
    panel(page).screenshot(path=str(SHOTS / f"{tag}-02-panel-orders.png"))

    # ---------- the month ----------
    tre0 = S(page, "s.world.colonies[s.leader.colony].economy.treasury")
    rt0 = S(page, "s.world.colonies[s.leader.colony].vehicles.find(e => e.type === 'roadtrain').count")
    page.evaluate("window.__vehReply = { losses: [{ type: 'roadtrain', n: 4, cause: 'raid', where: 'the haul road' }] }")
    before = page.evaluate("window.__prompts.length")
    tab(page, "orders")
    page.locator(".ld-endmonth").click()
    wait_idle(page)
    new = page.evaluate(f"window.__prompts.slice({before})")
    check(len(new) == 1, "one combined call")
    p = new[0] if new else ""
    sec = (p.split("VEHICLES (THE LEADER'S OWN FLEET)\n")[1] if "VEHICLES (THE LEADER'S OWN FLEET)" in p else "").split("\n\n")[0]
    vlines = re.findall(r"^- VEHICLE ORDER \d+: .*$", p, re.M)
    print(f"  info  vehicles section {len(sec)} chars + {sum(len(x) for x in vlines)} chars of order context; combined prompt {len(p) / 1024:.1f} KB")
    check(0 < len(sec) <= 1500 and len(vlines) == 3, "the call carries the fleet section (<= 1.5 KB) and three VEHICLE ORDER lines")
    check(len(p) <= 60000, f"combined prompt within the limit ({len(p)} chars)")
    other = "Utopia settlements" if colony != "Utopia settlements" else "Corvane Arcadia"
    check(CANARY not in sec, "the section carries no other colony's fleet")
    cr = S(page, "s.world.colonies[s.leader.colony].vehicles.find(e => e.type === 'crawler')")
    check(cr["assigned"]["repair"] == 2 and cr["assigned"]["idle"] >= 3, f"orders applied: 2 crawlers in the shop, the parked ones idle ({cr['assigned']})")
    fl = S(page, "s.world.colonies[s.leader.colony].fleet")
    check(any(d["type"] == "rover" and d["n"] == 2 for d in fl["deliveries"]) and fl["repairs"][0]["n"] == 2, "rovers on order, the repair scheduled")
    check(S(page, "s.world.colonies[s.leader.colony].vehicles.find(e => e.type === 'roadtrain').count") == rt0 - 1, "the raid claimed 4 road trains: clamped to 1")
    check(S(page, "s.world.colonies[s.leader.colony].economy.treasury") < tre0 + 200000, "costs charged")
    notes = page.locator(".ld-last .ld-notes").inner_text() if page.locator(".ld-last .ld-notes").count() else ""
    check("raiders" in notes and "shop" in notes, "the month's vehicle notes on the Briefing")
    tab(page, "colony")
    under = panel(page).locator(".vh-under").inner_text() if panel(page).locator(".vh-under").count() else ""
    check("in the shop" in under and "on order" in under, "Under way: repairs and deliveries")
    panel(page).scroll_into_view_if_needed()
    panel(page).screenshot(path=str(SHOTS / f"{tag}-03-panel-after.png"))

    # ---------- the map ----------
    rt = S(page, "s.intel.find(i => i.kind === 'roadTrain' && /^Your road train/.test(i.about))")
    check(rt and rt["source"] == "seen" and rt["marker"]["view"] == "ground", "own road train intel (seen, with a ground marker)")
    check(S(page, "s.intel.filter(i => /^Your /.test(i.about)).length") <= 3, "a few markers only")
    tab(page, "map")
    page.wait_for_function("() => document.querySelectorAll('.gm-dist path').length === 369", timeout=15000)
    page.wait_for_timeout(300)
    item = page.locator(".map-intel .map-item", has_text="Your road train")
    check(item.count() == 1, "the road train is listed on the Mars tab")
    item.click()
    expect(page.locator(".map-card")).to_be_visible()
    check("Seen" in page.locator(".map-card").inner_text(), "its card: seen with your own eyes")
    page.screenshot(path=str(SHOTS / f"{tag}-04-map.png"), full_page=width < 600)
    page.locator(".map-close").click()

    # ---------- fog everywhere ----------
    leaks = {}
    for t in ["briefing", "orders", "colony", "people", "journal", "character", "map", "relations", "court", "saves"]:
        if page.locator(f"#tab-{t}").count() == 0:
            continue
        tab(page, t)
        page.wait_for_timeout(250 if t == "map" else 60)
        h = T.body_html(page)
        bad = [w for w in (CANARY, f"{H}-fleet-log", "VEHICLE-OUTCOME-x") if w in h]
        if bad:
            leaks[t] = bad
    check(not leaks, f"fog: no other colony's fleet in any tab ({leaks})")
    T.fog_check(page, tag)

    # ---------- save, reload, load ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text=leader).get_by_role("button", name="Load").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=8000)
    check(S(page, "s.world.colonies[s.leader.colony].fleet.repairs.length") == 1 and S(page, "s.world.colonies[s.leader.colony].vehicles.find(e => e.type === 'crawler').assigned.repair") == 2, "the fleet and its jobs survive save and load")
    tab(page, "colony")
    expect(panel(page)).to_be_visible()
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def new_person(page, width):
    page.get_by_role("button", name="Begin a new life").click()
    page.locator(".field input[type=text]").fill("Ines Varga")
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
    page.get_by_role("button", name="Begin this life").click()
    expect(page.locator(".turn.now")).to_be_visible(timeout=15000)
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=20000)


def act(page, text):
    page.locator("#action").fill(text)
    page.locator("#action").press("Control+Enter")
    page.wait_for_timeout(200)
    page.wait_for_function("() => !document.querySelector('.turn.writing') && window.__ctx && !window.__ctx.game.busy", timeout=20000)


def run_person(width, height, port, browser):
    tag = f"vehicles-{width}"
    print(f"\n== {tag} person: crawler crew at Corvane Arcadia ==")
    ctx, page, errors = T.setup(browser, width, height)
    T.title_page(page, port)
    new_person(page, width)
    v = S(page, "s.player.vehicle")
    check(v and v["type"] == "crawler" and v["name"] and len(v["crew"]) >= 2, f"a crawler-crew character crews a named crawler ({v and v['name']}, crew {v and len(v['crew'])})")
    check(page.evaluate("window.__prompts.some(p => p.includes('This is the opening of the story') && p.includes('YOUR VEHICLE (OPTIONAL REPLY FIELD)'))"), "the opening prompt carried the 'Your vehicle' section")
    check(S(page, "s.mode") == "person" and S(page, "Object.values(s.world.colonies).every(c => c.vehicles)"), "the world's fleets are seeded in person mode too")
    tab(page, "character")
    card = page.locator(".vh-card")
    expect(card).to_be_visible()
    check(card.locator(".vh-vname").inner_text() == v["name"], "Character: Your vehicle, by name")
    crew_names = card.locator(".vh-cname").all_inner_texts()
    check(len(crew_names) == len(v["crew"]) and all(crew_names), f"the crew listed by name ({crew_names})")
    check(H not in T.body_html(page) and "HIDDEN-" not in card.inner_text(), "nothing hidden on the card")
    card.scroll_into_view_if_needed()
    card.screenshot(path=str(SHOTS / f"{tag}-05-character-vehicle.png"))
    page.screenshot(path=str(SHOTS / f"{tag}-06-character.png"), full_page=True)

    # ---------- a turn reply changes it ----------
    outsider = page.evaluate("() => { const s = window.__ctx.state; return Object.values(s.people).find(p => p.ring === 'circle' && !s.player.vehicle.crew.includes(p.id)).name; }")
    page.evaluate(f"window.__vehTurn = {{ condition: 'broken', crewAdd: [{outsider!r}], note: 'Left tread jammed. <img src=x onerror=window.__vx=1>' }}")
    tab(page, "story")
    act(page, "I check the treads before the run")
    check(page.evaluate("(window.__vehSections || []).at(-1) === true"), "the turn prompt carried the section")
    v2 = S(page, "s.player.vehicle")
    check(v2["condition"] == "broken" and len(v2["crew"]) == len(v["crew"]) + 1 and "Left tread" in v2["notes"], "the reply's vehicle change applied (broken, a new crew member, a note)")
    tab(page, "character")
    check(page.locator(".vh-card .vh-stamp").inner_text().strip().lower() == "broken", "the card shows it broken")
    check(page.evaluate("typeof window.__vx === 'undefined'") and page.locator(".vh-card img").count() == 0 and "<img" in page.locator(".vh-card").inner_text(), "markup in the note stays text")
    page.locator(".vh-card").screenshot(path=str(SHOTS / f"{tag}-07-character-vehicle-after.png"))

    # ---------- save / load; an old save without a vehicle ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text="Ines Varga").get_by_role("button", name="Load").click()
    page.wait_for_timeout(600)
    check(S(page, "s.player.vehicle && s.player.vehicle.condition") == "broken", "the vehicle survives save and load")
    page.evaluate("() => window.__ctx.mutate(s => { delete s.player.vehicle; s.log = s.log.map(e => ({...e, text: e.text.replace(/crawler/gi, 'machine')})); })")
    page.evaluate("() => window.__ctx.hooks.emit('save:loaded', { state: window.__ctx.state, slotId: 'x' })")
    page.wait_for_timeout(100)
    check(S(page, "!s.player.vehicle"), "old save, story silent about the machine: no vehicle yet")
    tab(page, "story")
    act(page, "I report for the next shift")
    check(S(page, "!!s.player.vehicle && s.player.vehicle.type === 'crawler'"), "the next turn gives the old save its vehicle")
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def main():
    SHOTS.mkdir(exist_ok=True)
    port = T.free_port(9620)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(T.DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run_leader(1400, 1000, port, browser, "Corvane Arcadia", "Julian Corvane", "arcadia", 18)
            run_leader(390, 844, port, browser, "Utopia settlements", "Zhao Ming", "utopia", 12)
            run_person(1400, 1000, port, browser)
            run_person(390, 844, port, browser)
            browser.close()
    finally:
        srv.terminate()
    failures.extend(T.failures)
    print()
    if failures:
        print(f"{len(failures)} FAILED")
        sys.exit(1)
    print("ALL PASSED")


if __name__ == "__main__":
    main()
