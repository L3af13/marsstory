"""Nudges and Ask end-to-end test (Playwright, Python). SPEC §15.

Run `node tools/build.js` first. Serves dist/ with mocked capabilities (tools/test/mock_claude.js) and,
at 1400px and 390px, imports a save seeded with HIDDEN-CANARY values in people's hidden fields, facts,
the world and a nudge, then checks:
- Nudges: added from the panel with every option; validation; the turn prompt carries them under the
  out-of-character title with the fog-of-war wording; storyteller statuses (bent, fulfilled) update the
  panel; world-scope nudges reach the monthly world-turn prompt after a skip (story-scope ones do not),
  and the world turn's own note is never shown; cancel works; nudge text never appears in any tab, the
  journal, log or people; markup in a nudge stays text.
- Ask: the Ask button beside Send (and Ctrl+/) opens the panel; a question shows the answer with its
  sources; the ask prompt holds none of the hidden canaries, world state, facts or nudges; "not known"
  answers show how to find out; pin to journal; no time passes; markup stays text; history persists
  through save and load; offline storyteller is handled.
- 44px targets in both drawers, no console errors. Screenshots: tools/test/shots/nudge-ask-*.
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


def free_port(start=9260):
    for p in range(start, start + 200):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


H = "HIDDEN-CANARY"
HOME = "Corvane Arcadia"
SEED_NUDGE = f"{H}-nudge: the refinery boss should fall from grace"
DUST = "A dust storm should hit the colony soon"
LAUREN = "Lauren should turn out to be hiding something"
PHOBOS = "Give me a reason to go to Phobos"
MARKUP = "<img src=x onerror=window.__n=1> keep this as text"
NUDGE_TEXTS = [SEED_NUDGE, DUST, LAUREN, PHOBOS, "keep this as text"]


def save():
    return {
        "v": 1, "id": "gnudgeask", "title": "Nudge test", "created": "2026-01-01", "updated": "2026-01-01", "time": "2110-03-20T10:00Z",
        "player": {"id": "pc1", "name": "Ines Moreau", "gender": "Woman", "age": 33, "born": "Earth",
                   "background": {"id": "debtworker", "label": "Debt-worker", "text": ""}, "homeColony": HOME,
                   "location": HOME + ", crawler yard", "job": {"id": "crawler", "label": "Crawler crew", "text": ""}, "faction": "House Corvane",
                   "traits": ["Calm", "Brave", "Diligent"], "skills": {"Diplomacy": 6, "Martial": 5, "Stewardship": 8, "Intrigue": 5, "Learning": 6},
                   "blade": 4, "bladeStyle": "knife", "complication": {"id": "witness", "label": "You saw something", "text": ""},
                   "stats": {"marks": 40, "debt": 3000, "health": 80, "wellbeing": 50, "standing": 25, "renown": 3}, "alive": True,
                   "dynasty": {"surname": "Moreau", "members": []}},
        "people": {
            "p1": {"id": "p1", "name": "Lauren Carter", "role": "Medic", "faction": "House Corvane", "location": HOME, "relation": "friend", "apparentAttitude": "warm",
                   "trueAttitude": H + "-true", "agenda": H + "-agenda", "secrets": H + "-secret", "personality": H + "-personality", "knownFacts": ["Patched your hand last week."], "status": "alive", "ring": "circle"},
            "p2": {"id": "p2", "name": "Marcus Hale", "role": "Shift boss", "faction": "House Corvane", "location": HOME, "relation": "boss", "apparentAttitude": "gruff",
                   "trueAttitude": H + "-true2", "agenda": H + "-agenda2", "secrets": H + "-secret2", "knownFacts": ["Runs the night shift."], "status": "alive", "ring": "circle"},
        },
        "scene": {"text": "The crawler yard is cold.", "choices": [{"label": "Look around", "action": "Look around"}, {"label": "Find Marcus", "action": "Find Marcus"}], "location": HOME + ", crawler yard", "present": ["p1"]},
        "log": [{"t": "2110-03-20T10:00Z", "kind": "story", "text": "The crawler yard is cold. Lauren waves from the medbay hatch."}],
        "chronicle": [], "facts": [{"id": "f1", "text": H + "-fact: Marcus skims the air ledger", "t": "2110-03-19", "secret": True}],
        "journal": [{"t": "2110-03-19T10:00Z", "text": "Signed the crawler contract."}],
        "intel": [{"id": "i1", "about": "Frontier Lines convoy", "kind": "convoy", "text": "Due at Phobos in December.", "source": "news", "reliability": 0.8, "asOf": "2110-03-17", "where": "Phobos"}],
        "world": {}, "settings": {"tier": "default", "showSuggestions": True}, "meta": {"turns": 3, "lastCondense": 0, "opened": True},
        "nudges": [{"id": "nseed", "text": SEED_NUDGE, "timing": "eventually", "strength": "hint", "scope": "story", "created": "2110-03-18T10:00Z", "turn": 1, "status": "active"}],
    }


def setup(browser, width, height, caps_off=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, has_touch=width < 600)
    if caps_off:
        ctx.add_init_script(f"window.__CAPS_OFF__ = {json.dumps(caps_off)};")
    ctx.add_init_script(MOCK)
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("https://fonts.gstatic.com/**", lambda r: r.fulfill(status=200, body=""))
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def import_save(page, port):
    page.goto(f"http://127.0.0.1:{port}/index.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.get_by_role("button", name="Import a save").click()
    page.locator(".modal textarea").fill(json.dumps(save()))
    page.locator(".modal").get_by_role("button", name="Import").click()
    expect(page.locator(".ro-loc")).to_contain_text(HOME)


def wait_idle(page, timeout=20000):
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=timeout)


def body_html(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach(s => s.remove()); return b.outerHTML; }")


def small_targets(page, sel):
    return page.evaluate("(sel) => [...document.querySelectorAll(sel)].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.textContent.trim() || b.getAttribute('aria-label'))", sel)


def add_nudge(page, text, timing, strength, scope):
    d = page.locator(".drawer")
    d.locator("#nudge-text").fill(text)
    for label, val in (("Timing", timing), ("Strength", strength), ("Scope", scope)):
        d.get_by_role("group", name=label).get_by_role("button", name=val, exact=True).click()
    d.get_by_role("button", name="Add nudge").click()


def nudge(page, text):
    return page.evaluate("(t) => (window.__ctx.state.nudges || []).find(n => n.text.includes(t)) || null", text)


def run(width, height, port, browser):
    tag = f"nudge-ask-{width}"
    print(f"\n== viewport {width}x{height} ==")
    ctx, page, errors = setup(browser, width, height)
    import_save(page, port)
    # hidden canaries in the world too (the import seeds a fresh world)
    page.evaluate(f"""() => window.__ctx.mutate(s => {{ const p = Object.values(s.world.powers)[0]; p.plan += ' {H}-world-plan'; s.world.incoming.push({{ id: 'inc-canary', where: '{HOME}', text: '{H}-incoming', urgency: 'low', expires: '2111-01-01', offered: 0 }}); }})""")
    check(page.evaluate("window.__ctx.state.nudges.length") == 1, "imported save keeps its nudges")

    # ---------- the Story screen: buttons ----------
    expect(page.locator(".composer .btn.ask")).to_be_visible()
    check(page.locator(".composer-acts .send").count() == 1 and page.locator(".composer-acts .ask").count() == 1, "Ask sits beside Send")
    check(page.locator(".nudges-btn:visible").count() == 1 and page.locator(".nd-badge:visible").inner_text() == "1", "Nudges button with the active count")
    small = small_targets(page, ".composer-acts .btn, .nudges-btn")
    check(not small, f"Send/Ask/Nudges are 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-00-story.png"), full_page=width < 600)

    # ---------- Nudges panel ----------
    page.locator(".nudges-btn:visible").click()
    d = page.locator(".drawer")
    expect(d).to_be_visible()
    check(d.get_attribute("role") == "dialog" and page.evaluate("document.activeElement && document.activeElement.id") == "nudge-text", "drawer is a dialog; focus lands in the text box")
    d.get_by_role("button", name="Add nudge").click()
    check("Write what" in d.locator(".form-err").inner_text(), "empty nudge shows an error")
    add_nudge(page, DUST, "Soon", "Make it happen", "Story + world")
    add_nudge(page, LAUREN, "Eventually", "Hint", "Story")
    add_nudge(page, PHOBOS, "Soon", "Hint", "Story")
    add_nudge(page, MARKUP, "Eventually", "Make it happen", "Story")
    n = {t: nudge(page, t) for t in (DUST, LAUREN, PHOBOS, "keep this as text")}
    check(all(n.values()), "four nudges stored")
    check((n[DUST]["timing"], n[DUST]["strength"], n[DUST]["scope"]) == ("soon", "firm", "world"), "dust storm: soon / make it happen / story + world")
    check((n[LAUREN]["timing"], n[LAUREN]["strength"], n[LAUREN]["scope"]) == ("eventually", "hint", "story"), "Lauren: eventually / hint / story")
    check(n["keep this as text"]["text"] == MARKUP, "markup kept verbatim as text in state")
    check(d.locator(".nudge").count() == 5, f"panel lists 5 active nudges ({d.locator('.nudge').count()})")
    check("Soon · Make it happen · Story + world" in d.locator(".nudge", has_text="dust storm").inner_text(), "options shown on the nudge")
    check(d.locator("img").count() == 0 and page.evaluate("window.__n") is None and MARKUP in d.locator(".nudge", has_text="keep this").inner_text(), "markup in a nudge stays text")
    check(d.get_by_role("button", name="Active (5)").get_attribute("aria-pressed") == "true", "filter shows Active (5)")
    small = small_targets(page, ".drawer button")
    check(not small, f"drawer buttons are 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-01-nudges.png"))
    page.keyboard.press("Escape")
    expect(page.locator(".drawer")).to_have_count(0)

    # ---------- a turn: the prompt carries the nudges; statuses come back ----------
    page.evaluate("""window.__nudgePlan = [{match: 'Lauren', status: 'bent', note: 'A quieter secret fits her better.'}, {match: 'Phobos', status: 'fulfilled', note: 'A courier job to Phobos came up.'}]""")
    page.locator("#action").fill("Look around the yard")
    page.locator(".composer .send").click()
    wait_idle(page)
    tp = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
    check("AUTHOR'S NUDGES (OUT OF CHARACTER; THE CHARACTER MUST NEVER LEARN OF THESE)" in tp, "turn prompt has the out-of-character nudges section")
    check("never what the character KNOWS" in tp and "Fog of war still holds" in tp and "Canon always wins" in tp, "turn prompt carries the fog-of-war and canon wording")
    check(all(t in tp for t in (DUST, LAUREN, PHOBOS, SEED_NUDGE)), "every active nudge is in the turn prompt")
    check(tp.index("AUTHOR'S NUDGES") < tp.index("THE PLAYER'S ACTION"), "nudges come before the player's action")
    check(nudge(page, LAUREN)["status"] == "active" and nudge(page, LAUREN)["bent"] and "quieter secret" in nudge(page, LAUREN)["note"], "bent: stays active with its note")
    check(nudge(page, PHOBOS)["status"] == "fulfilled", "fulfilled: closed")
    check(page.locator(".nd-badge:visible").inner_text() == "4", "badge counts 4 active")

    page.locator(".nudges-btn:visible").click()
    d = page.locator(".drawer")
    lc = d.locator(".nudge", has_text="Lauren").inner_text()
    check("BENT" in lc.upper() and "quieter secret" in lc, "panel shows Bent with the quiet note")
    d.get_by_role("button", name="Done (1)").click()
    pc = d.locator(".nudge", has_text="Phobos").inner_text()
    check("FULFILLED" in pc.upper() and "courier job" in pc, "Done filter shows Fulfilled with its note")
    page.screenshot(path=str(SHOTS / f"{tag}-02-nudges-done.png"))
    d.get_by_role("button", name="Active (4)").click()
    # cancel the markup nudge (confirm dialog over the drawer)
    d.locator(".nudge", has_text="keep this as text").get_by_role("button", name="Cancel").click()
    check(nudge(page, "keep this as text")["status"] == "cancelled", "cancel works")
    check(d.locator(".nudge").count() == 3, "cancelled nudge leaves the active list")
    d.get_by_role("button", name="Done (2)").click()
    check("CANCELLED" in d.locator(".nudge", has_text="keep this").inner_text().upper(), "cancelled nudge is listed under Done")
    page.keyboard.press("Escape")

    # ---------- skip a month: world-scope nudges reach the world turn ----------
    page.locator(".skip").get_by_role("button", name="Month").click()
    wait_idle(page, 30000)
    page.wait_for_timeout(300)
    wps = page.evaluate("window.__prompts.filter(p => p.includes('YOU ARE THE WORLD ENGINE'))")
    check(len(wps) >= 1, f"a world turn ran ({len(wps)})")
    check(any("AUTHOR'S NUDGES (OUT OF CHARACTER)" in p and DUST in p and "powers' own motives" in p for p in wps), "world-turn prompt carries the world-scope nudge")
    check(not any(LAUREN in p or SEED_NUDGE in p for p in wps), "story-scope nudges stay out of the world turn")
    dn = nudge(page, DUST)
    check(dn["progress"] >= 1 and dn["noteFrom"] == "world" and "WORLDNOTE" not in dn["note"], "world turn marks progress with a generic note (its own words are dropped)")
    sp = page.evaluate("window.__prompts.filter(p => p.includes('TIME SKIP')).at(-1)")
    check(DUST in sp and "In this time skip you may move a nudge forward" in sp, "the skip prompt carries the nudges too")

    # ---------- privacy: nudges appear nowhere but their panel ----------
    st = page.evaluate("window.__ctx.state")
    others = json.dumps({k: st[k] for k in ("journal", "log", "chronicle", "facts", "intel", "people", "scene")})
    check(not any(t in others for t in NUDGE_TEXTS), "nudge text in no journal/log/chronicle/facts/intel/people")
    tabs = page.locator("nav.tabs .tab").all_inner_texts()
    leaked = []
    for t in tabs:
        page.locator("nav.tabs .tab", has_text=t).first.click()
        page.wait_for_timeout(350)
        html = body_html(page)
        leaked += [f"{t}: {x}" for x in NUDGE_TEXTS + ["WORLDNOTE-CANARY", H] if x in html]
    check(not leaked, f"no nudge text or hidden canary in any tab ({len(tabs)} tabs) {leaked[:4]}")
    page.locator("nav.tabs .tab", has_text="Story").first.click()

    # ---------- Ask ----------
    t0 = page.evaluate("({time: window.__ctx.state.time, log: window.__ctx.state.log.length, turns: window.__ctx.state.meta.turns, journal: window.__ctx.state.journal.length})")
    page.locator("#action").click()
    page.keyboard.press("Control+/")
    d = page.locator(".drawer.dr-ask")
    expect(d).to_be_visible()
    check(page.evaluate("document.activeElement && document.activeElement.id") == "ask-q", "Ctrl+/ opens Ask with focus in the question box")
    page.keyboard.press("Escape")
    expect(page.locator(".drawer")).to_have_count(0)
    page.locator(".composer .btn.ask").click()
    d = page.locator(".drawer.dr-ask")
    d.locator("#ask-q").fill("When is the convoy due?")
    page.keyboard.press("Enter")
    expect(d.locator(".qa")).to_have_count(1, timeout=10000)
    qa = d.locator(".qa").first.inner_text()
    check("crawler yard runs on two shifts" in qa and "When is the convoy due?" in qa, "answer shown under the question")
    check(d.locator(".qa-src li").all_inner_texts() == ["you saw it", "station news, 3 days old"], "sources shown")
    ap = page.evaluate("window.__prompts.filter(p => p.includes('YOU ANSWER OUT-OF-CHARACTER QUESTIONS')).at(-1)")
    hidden = [x for x in ["HIDDEN", "CANARY", "WORLDNOTE", "INCOMING-", "UNDERCURRENT-", "OFFICIAL-", "COMPANY-", "SHIPSECRET", *NUDGE_TEXTS] if x in ap]
    check(not hidden, f"ask prompt holds no hidden fields, facts, world state or nudges {hidden}")
    check("Lauren Carter" in ap and "Patched your hand last week." in ap and "Due at Phobos in December." in ap and "Signed the crawler contract." in ap, "ask prompt has visible people, intel and journal")
    check("When is the convoy due?" in ap and "howToFindOut" in ap, "ask prompt has the question and the reply format")
    t1 = page.evaluate("({time: window.__ctx.state.time, log: window.__ctx.state.log.length, turns: window.__ctx.state.meta.turns, journal: window.__ctx.state.journal.length})")
    check(t1 == t0, f"no time passes and nothing else changes ({t0} -> {t1})")
    check(page.evaluate("window.__ctx.state.asks.length") == 1, "question kept in the ask history")
    # not known
    d.locator("#ask-q").fill("UNKNOWN: who runs the Undercurrent?")
    d.get_by_role("button", name="Ask", exact=True).click()
    expect(d.locator(".qa")).to_have_count(2, timeout=10000)
    first = d.locator(".qa").first
    check("NOT KNOWN" in first.inner_text().upper() and "Ask your shift boss" in first.locator(".qa-how").inner_text(), "unknown answers say so and suggest how to find out")
    # escaping
    d.locator("#ask-q").fill("INJECT what did the feed say?")
    page.keyboard.press("Enter")
    expect(d.locator(".qa")).to_have_count(3, timeout=10000)
    check(page.evaluate("window.__ask") is None and d.locator("img, b").count() == 0 and "<img src=x" in d.locator(".qa").first.inner_text() and "<b>station news</b>" in d.locator(".qa").first.inner_text(), "markup in an answer and its sources stays text")
    # pin to journal
    target = d.locator(".qa", has_text="When is the convoy due?")
    target.get_by_role("button", name="Pin to journal").click()
    expect(target.locator(".qa-pin")).to_have_text("Pinned ✓")
    jl = page.evaluate("window.__ctx.state.journal.at(-1).text")
    check(jl.startswith("Noted: From what you've seen") and "HIDDEN" not in jl, f"pinned answer added to the journal ({jl[:50]})")
    small = small_targets(page, ".drawer button:not(:disabled)")
    check(not small, f"ask drawer buttons are 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-03-ask.png"))
    page.keyboard.press("Escape")
    page.locator("nav.tabs .tab", has_text="Journal").first.click()
    check("Noted: From what you've seen" in page.locator(".journal").inner_text(), "the note shows in the Journal tab")

    # ---------- persistence: save, reload, load ----------
    page.wait_for_timeout(900)  # debounced save
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text="Nudge test").get_by_role("button", name="Load").click()
    expect(page.locator(".ro-loc")).to_be_visible()
    s2 = page.evaluate("({n: window.__ctx.state.nudges.length, a: window.__ctx.state.asks.length, bent: window.__ctx.state.nudges.find(n => n.text.includes('Lauren')).bent})")
    check(s2 == {"n": 5, "a": 3, "bent": True}, f"nudges and asks survive save and load ({s2})")
    page.locator(".composer .btn.ask").click()
    check(page.locator(".drawer .qa").count() == 3, "ask history shows after loading")
    page.keyboard.press("Escape")
    check(not errors, f"no console errors {errors[:5] if errors else ''}")
    ctx.close()

    # ---------- storyteller offline ----------
    ctx, page, errors = setup(browser, width, height, caps_off=["sample"])
    import_save(page, port)
    page.locator(".nudges-btn:visible").click()
    add_nudge(page, DUST, "Soon", "Hint", "Story")
    check(page.locator(".drawer .nudge").count() == 2, "nudges work with the storyteller offline")
    page.keyboard.press("Escape")
    page.locator(".composer .btn.ask").click()
    d = page.locator(".drawer.dr-ask")
    check("offline" in d.locator(".ask-off").inner_text() and d.get_by_role("button", name="Ask", exact=True).is_disabled(), "Ask explains the storyteller is offline")
    if width < 600:
        page.screenshot(path=str(SHOTS / f"{tag}-04-ask-offline.png"))
    check(not errors, f"no console errors offline {errors[:5] if errors else ''}")
    ctx.close()


def main():
    if not (DIST / "index.html").exists():
        sys.exit("dist/index.html missing: run node tools/build.js first")
    SHOTS.mkdir(exist_ok=True)
    port = free_port()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
