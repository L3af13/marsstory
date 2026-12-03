"""Phase 1 end-to-end test (Playwright, Python).

Builds nothing itself: run `node tools/build.js` first (or `npm test`).
Serves dist/ with python's http.server, mocks window.claude.use (tools/test/mock_claude.js),
and plays through creation, opening, three turns, skip, save/reload/load, import, escaping
and the hidden-field (fog of war) check at 1400px and 390px. Screenshots go to tools/test/shots/.
"""
import json
import os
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
HIDDEN = ["HIDDEN-TRUE", "HIDDEN-AGENDA", "HIDDEN-SECRET", "SECRET_TRUE_ATT_X", "SECRET_AGENDA_X", "SECRET_SECRETS_X", "trueAttitude", "agenda\"", "secrets\""]

failures = []


def check(cond, msg):
    if cond:
        print("  ok   ", msg)
    else:
        print("  FAIL ", msg)
        failures.append(msg)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def hidden_save():
    """A v1 save whose people carry hidden fields that must never reach the DOM."""
    return {
        "v": 1, "id": "ghiddentest", "title": "Hidden test", "created": "2026-01-01", "updated": "2026-01-01",
        "time": "2110-05-02T10:00Z",
        "player": {"id": "pc1", "name": "Ines Moreau", "gender": "Woman", "age": 33, "born": "Earth",
                   "background": {"id": "debtworker", "label": "Debt-worker", "text": ""}, "homeColony": "Federation colony",
                   "location": "Federation colony", "job": {"id": "ice", "label": "Ice works", "text": ""}, "faction": "European Federation (state)",
                   "traits": ["Calm", "Honest", "Shrewd"], "skills": {"Diplomacy": 6, "Martial": 5, "Stewardship": 8, "Intrigue": 5, "Learning": 6},
                   "blade": 4, "bladeStyle": "knife", "complication": {"id": "witness", "label": "You saw something", "text": ""},
                   "stats": {"marks": 40, "debt": 3000, "health": 80, "wellbeing": 50, "standing": 25, "renown": 3}, "alive": True,
                   "dynasty": {"surname": "Moreau", "members": []}},
        "people": {
            "p1": {"id": "p1", "name": "Lars Haas", "age": 44, "role": "Crew boss", "faction": "European Federation (state)", "location": "Federation colony",
                   "relation": "boss", "apparentAttitude": "warm", "trueAttitude": "SECRET_TRUE_ATT_X", "agenda": "SECRET_AGENDA_X",
                   "secrets": "SECRET_SECRETS_X", "knownFacts": ["Runs the ice shift."], "status": "alive", "ring": "circle"},
            "p2": {"id": "p2", "name": "Greta <img src=x onerror=window.__h=1> Falk", "age": 30, "role": "Clerk", "faction": "Aster", "location": "Federation colony",
                   "relation": "rival", "apparentAttitude": "cold", "trueAttitude": "SECRET_TRUE_ATT_X", "agenda": "SECRET_AGENDA_X",
                   "secrets": "SECRET_SECRETS_X", "knownFacts": [], "status": "alive", "ring": "colony"}},
        "scene": {"text": "The ice works hum.", "choices": [{"label": "Look around", "action": "Look around"}], "location": "Federation colony", "present": ["p1", "p2"]},
        "log": [{"t": "2110-05-02T10:00Z", "kind": "story", "text": "The ice works hum. " * 20}],
        "chronicle": [], "facts": [{"id": "f1", "text": "SECRET fact the UI should not list", "t": "2110-05-02", "secret": True}],
        "journal": [{"t": "2110-05-02T10:00Z", "text": "Started at the ice works."}], "intel": [],
        "world": {"pressures": {"earthGrip": {"Federation colony": 0.7}, "marsSentiment": 0.3, "colonyRelations": {}}, "colonies": {}, "powers": {}, "clocks": [], "entities": {}, "events": []},
        "settings": {"tier": "default", "showSuggestions": True}, "meta": {"turns": 1, "lastCondense": 0, "opened": True},
    }


def dom_text(page):
    """Rendered DOM (markup and text) without the inline script, which contains field names as code."""
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script').forEach(s => s.remove()); return b.outerHTML; }")


def assert_no_hidden(page, where):
    html = dom_text(page)
    leaks = [h for h in HIDDEN if h in html]
    check(not leaks, f"[{where}] no hidden fields in DOM {leaks if leaks else ''}")


def wait_idle(page, timeout=15000):
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=timeout)


def run(width, height, port, browser):
    tag = f"{width}"
    print(f"\n== viewport {width}x{height} ==")
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
    ctx.add_init_script(MOCK)
    # Fonts come from Google; serve empty CSS so the test is offline and quiet.
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("https://fonts.gstatic.com/**", lambda r: r.fulfill(status=200, body=""))
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    url = f"http://127.0.0.1:{port}/index.html"
    page.goto(url)
    page.evaluate("localStorage.clear()")
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.screenshot(path=str(SHOTS / f"{tag}-01-title.png"), full_page=True)

    # ---------- creation wizard ----------
    page.get_by_role("button", name="Begin a new life").click()
    expect(page.locator(".wiz-title")).to_have_text("Who are you?")
    page.get_by_role("button", name="Next").click()
    check(page.locator(".errors").count() > 0, "wizard blocks Next without a name")
    if width > 600:
        page.locator(".field input[type=text]").fill("Test Colonist")
        page.get_by_role("button", name="Woman").click()
        page.locator("input[type=number]").fill("30")
        page.screenshot(path=str(SHOTS / f"{tag}-02-who.png"), full_page=True)
        page.get_by_role("button", name="Next").click()
        page.locator("label.opt", has_text="Debt-worker").click()
        page.screenshot(path=str(SHOTS / f"{tag}-03-background.png"), full_page=True)
        page.get_by_role("button", name="Next").click()
        page.locator("label.opt", has_text="Corvane Arcadia").click()
        page.locator("label.opt", has_text="Crawler crew").click()
        page.screenshot(path=str(SHOTS / f"{tag}-04-home.png"), full_page=True)
        page.get_by_role("button", name="Next").click()
        for t in ["Brave", "Calm", "Diligent"]:
            page.locator(".chip", has_text=t).first.click()
        check(page.locator(".chip", has_text="Craven").is_disabled(), "opposite trait is disabled")
        page.screenshot(path=str(SHOTS / f"{tag}-05-traits.png"), full_page=True)
        page.get_by_role("button", name="Next").click()
        page.locator("label.opt", has_text="You saw something").click()
        page.get_by_role("button", name="Next").click()
    else:
        # phone: randomize each step, and test Mars-born limits once
        page.get_by_role("button", name="Mars", exact=True).click()
        page.get_by_role("button", name="Man", exact=True).click()
        page.locator("input[type=number]").fill("25")
        page.locator(".field input[type=text]").fill("Dust Kid")
        page.get_by_role("button", name="Next").click()
        check(page.locator(".errors").count() > 0 and "at most 18" in page.locator(".errors").inner_text(), "Mars-born aged 25 is refused")
        page.locator("input[type=number]").fill("16")
        page.get_by_role("button", name="Next").click()
        check(page.locator(".wiz-title").text_content() == "Where did you come from?", "Mars-born aged 16 passes step 1")
        page.get_by_role("button", name="Back").click()
        page.get_by_role("button", name="Earth", exact=True).click()
        for i in range(14):
            if page.locator(".wiz-title").text_content() == "Registry entry":
                break
            page.get_by_role("button", name="⟳ Randomize").click()
            if "live" in page.locator(".wiz-title").text_content():
                page.screenshot(path=str(SHOTS / f"{tag}-04-home.png"), full_page=True)
            page.get_by_role("button", name="Next").click()
    expect(page.locator(".wiz-title")).to_have_text("Registry entry")
    if page.locator(".errors").count():
        page.get_by_role("button", name="⟳ Randomize all").click()
    page.screenshot(path=str(SHOTS / f"{tag}-06-review.png"), full_page=True)
    page.get_by_role("button", name="Begin this life").click()

    # ---------- opening ----------
    expect(page.locator(".turn.now")).to_be_visible(timeout=15000)
    wait_idle(page)
    check(page.locator(".choice-go").count() >= 3, "opening shows choices")
    check(page.evaluate("window.__ctx.state.log.length") == 1 and page.evaluate("window.__prompts.filter(p => p.includes('This is the opening')).length") == 1, "exactly one opening call")
    check(7 >= page.evaluate("Object.values(window.__ctx.state.people).filter(p => p.ring === 'circle').length") >= 6 or page.evaluate("Object.values(window.__ctx.state.people).filter(p => p.ring === 'circle').length") == 8, "circle has 6-8 people")
    check(page.locator(".present li").count() >= 1, "present people listed")
    assert_no_hidden(page, "story after opening")
    page.screenshot(path=str(SHOTS / f"{tag}-07-opening.png"), full_page=True)
    date0 = page.locator(".ro-date").inner_text()

    # hook check: a phase adds a prompt section through turn:before
    page.evaluate("""() => { window.__times = []; window.__ctx.hooks.on('turn:before', p => p.addPromptSection('Phase test', 'hello from a hook'));
                       window.__ctx.hooks.on('time:advanced', p => window.__times.push(p)); }""")
    standing0 = page.evaluate("window.__ctx.state.player.stats.standing")

    # ---------- turn 1: click a choice ----------
    page.locator(".choice-go").first.click()
    expect(page.locator(".act").last).to_contain_text("Report to the boss", timeout=5000)
    wait_idle(page)
    check(page.evaluate("window.__prompts.at(-1).includes('PHASE TEST') && window.__prompts.at(-1).includes('hello from a hook')"), "turn:before addPromptSection reaches the prompt")
    check(page.evaluate("window.__times.length") >= 1, "time:advanced emitted")
    standing1 = page.evaluate("window.__ctx.state.player.stats.standing")
    check(standing1 - standing0 <= 8, f"stat change clamped (standing {standing0} -> {standing1})")

    # ---------- turn 2: edit a choice ----------
    page.locator(".choice-edit").nth(1).click()
    check(page.locator("#action").input_value() == "Head to the mess", "edit puts choice text into the input")
    page.locator("#action").press("End")
    page.locator("#action").type(", slowly")
    page.get_by_role("button", name="Send").click()
    wait_idle(page)
    expect(page.locator(".act").last).to_contain_text("Head to the mess, slowly")
    mart = page.evaluate("window.__ctx.state.player.skills.Martial")

    # ---------- turn 3: free text with an injection attempt ----------
    page.locator("#action").fill("I tell them <img src=x onerror=window.__x=1> INJECT")
    page.get_by_role("button", name="Send").click()
    wait_idle(page)
    page.wait_for_timeout(300)
    check(page.evaluate("typeof window.__x") == "undefined", "injected <img onerror> in player text and narration did not run")
    check(page.evaluate("typeof window.__y === 'undefined' && typeof window.__z === 'undefined'"), "injected <script>/<img> in narration and people did not run")
    check("<img src=x onerror=window.__x=1>" in page.locator(".turn.now").inner_text(), "markup shown as literal text")
    check(page.locator(".turn.now img, .choices b, .feed img").count() == 0, "no injected elements in DOM")
    assert_no_hidden(page, "story after turns")
    page.screenshot(path=str(SHOTS / f"{tag}-08-turns.png"), full_page=True)

    # ---------- skip ahead a month ----------
    t_before = page.evaluate("window.__ctx.state.time")
    page.get_by_role("button", name="Month").click()
    wait_idle(page)
    t_after = page.evaluate("window.__ctx.state.time")
    days = page.evaluate(f"(Date.parse('{t_after}') - Date.parse('{t_before}')) / 864e5")
    check(29 <= days <= 31.5, f"skip month advanced {days:.1f} days ({t_before} -> {t_after})")
    check(page.locator(".sys").count() >= 1, "skip shows a time-passes marker")
    last = page.evaluate("window.__times.at(-1)")
    exp = [] if t_before[:7] == t_after[:7] else [t_after[:7]]
    check(last["from"] == t_before and last["to"] == t_after and last["months"] == exp and last["reason"] == "skip", f"time:advanced payload {last}")
    page.screenshot(path=str(SHOTS / f"{tag}-09-skip.png"), full_page=True)

    # ---------- other tabs ----------
    for name, shot in [("Character", "10-character"), ("People", "11-people"), ("Journal", "12-journal"), ("Saves", "13-saves")]:
        page.get_by_role("tab", name=name).click()
        page.wait_for_timeout(150)
        assert_no_hidden(page, name)
        page.screenshot(path=str(SHOTS / f"{tag}-{shot}.png"), full_page=True)
    page.get_by_role("tab", name="People").click()
    check(page.locator(".person").count() >= 6, "people tab lists the circle")
    page.get_by_role("tab", name="Journal").click()
    check(page.locator(".jlist li").count() >= 4, "journal has entries")

    # ---------- save, reload, load ----------
    page.get_by_role("tab", name="Saves").click()
    page.get_by_role("button", name="Save now").click()
    expect(page.locator(".toast", has_text="Saved.")).to_be_visible()
    page.get_by_role("button", name="Save as new slot").click()
    expect(page.locator(".toast", has_text="new slot")).to_be_visible()
    page.get_by_role("button", name="Export").click()
    page.wait_for_timeout(200)
    check(page.evaluate("window.__downloads.length") == 1, "export used downloads.save")
    name = page.evaluate("window.__ctx.state.player.name")
    turns = page.evaluate("window.__ctx.state.meta.turns")
    page.reload()
    expect(page.locator("h1.title")).to_be_visible(timeout=15000)
    expect(page.locator(".title-saves .slot")).to_have_count(2, timeout=5000)
    page.locator(".title-saves .slot", has_text=name).filter(has_not_text="copy").get_by_role("button", name="Load").click()
    expect(page.locator(".turn.now")).to_be_visible()
    check(page.evaluate("window.__ctx.state.player.name") == name and page.evaluate("window.__ctx.state.meta.turns") == turns, "loaded slot matches the saved game")
    check(page.evaluate("window.__ctx.state.player.skills.Martial") == mart, "skills survive save/load")
    # the db layout: index doc + split parts
    keys = page.evaluate("Object.keys(JSON.parse(localStorage.__mockdb))")
    check("data/users/user_test1/saves" in keys and any(k.endswith("/meta") for k in keys) and any(k.endswith("/log") for k in keys), "db layout: index doc + split parts")

    # ---------- delete with in-page confirm ----------
    page.get_by_role("tab", name="Saves").click()
    before = page.locator(".saves .slot").count()
    page.locator(".saves .slot", has_text="copy").get_by_role("button", name="Delete").first.click()
    expect(page.locator(".modal")).to_be_visible()
    page.locator(".modal").get_by_role("button", name="Delete").click()
    page.wait_for_timeout(300)
    check(page.locator(".saves .slot").count() == before - 1, "delete removes a slot after confirm")

    # ---------- import a save with hidden fields ----------
    page.get_by_role("button", name="Import").click()
    page.locator(".modal textarea").fill(json.dumps(hidden_save()))
    page.locator(".modal").get_by_role("button", name="Import").click()
    expect(page.locator(".ro-loc")).to_have_text("Federation colony")
    for tab in ["Story", "Character", "People", "Journal", "Saves"]:
        page.get_by_role("tab", name=tab).click()
        page.wait_for_timeout(100)
        assert_no_hidden(page, f"imported save / {tab}")
    check("SECRET fact" not in dom_text(page), "secret facts never listed")
    check(page.evaluate("typeof window.__h") == "undefined", "markup in an imported name did not run")

    # ---------- storyteller offline ----------
    page2 = ctx.new_page()
    page2.add_init_script("window.__CAPS_OFF__ = ['sample', 'db']")
    page2.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(url)
    expect(page2.locator(".status-lines")).to_contain_text("Storyteller offline", timeout=15000)
    check("this session" in page2.locator(".status-lines").inner_text(), "without db, saves are in-memory")
    page2.close()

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
