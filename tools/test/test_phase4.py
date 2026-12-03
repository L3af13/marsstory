"""Phase 4 end-to-end test (Playwright, Python): death, succession and the Forge.

Run `node tools/build.js` first (or `npm test`). Serves dist/ on its own free port with the mocked
capabilities (tools/test/mock_claude.js). At 1400px: forge a child (edit + keep), a family (keep whole
family), a draft tied to an existing NPC with injected markup, CSV export, the forged-people prompt
section, a turn that kills the character, the death screen, choosing the forged child as heir, the
bridging scene and play continuing with the right inheritance. At 390px: no family, so the storyteller
proposes an heir. Screenshots go to tools/test/shots/p4-*.png.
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
HIDDEN = ["HIDDEN-TRUE", "HIDDEN-AGENDA", "HIDDEN-SECRET", "trueAttitude", "agenda\"", "secrets\""]
SHARES = {"child": (1, 1, .5, .5), "spouse": (1, 1, .4, .5), "sibling": (.5, .75, .4, .4), "kin": (.5, .75, .3, .3), "bonded": (.25, .5, .25, .3)}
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


def dom_text(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach(s => s.remove()); return b.outerHTML; }")


def assert_no_hidden(page, where):
    html = dom_text(page)
    leaks = [h for h in HIDDEN if h in html]
    check(not leaks, f"[{where}] no hidden fields in DOM {leaks if leaks else ''}")


def wait_idle(page, timeout=15000):
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=timeout)


def expected(stats, klass, age):
    """Inheritance math (src/life/rules.js inherit), restated."""
    debt_s, estate_s, ren_s, stand_s = SHARES[klass]
    rites = min(stats["marks"], 20)
    purse = stats["marks"] - rites
    seized = min(round_js(purse * .5), stats["debt"]) if stats["debt"] > 0 else 0
    purse -= seized
    base = 20 if age < 18 else 25
    return {"marks": round_js(purse * estate_s) + 10, "debt": round_js((stats["debt"] - seized) * debt_s),
            "renown": max(3, min(100, round_js(stats["renown"] * ren_s))), "standing": max(0, min(100, round_js(base + (stats["standing"] - base) * stand_s)))}


def round_js(x):
    import math
    return math.floor(x + 0.5)


def create(page, tag, age="45"):
    page.get_by_role("button", name="Begin a new life").click()
    expect(page.locator(".wiz-title")).to_have_text("Who are you?")
    page.locator(".field input[type=text]").fill("Mara Okafor")
    page.get_by_role("button", name="Woman", exact=True).click()
    page.get_by_role("button", name="Earth", exact=True).click()
    page.locator("input[type=number]").fill(age)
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


def die(page, tag):
    page.locator("#action").fill("I step under the lift arm to free the jammed pin DIE")
    page.get_by_role("button", name="Send").click()
    expect(page.locator(".life-screen")).to_be_visible(timeout=15000)
    check(page.evaluate("window.__ctx.state.player.alive") is False, "player is dead after the death turn")
    check(page.locator(".obit-name").inner_text().lower() == "mara okafor", "death screen names the dead")
    check("lift arm" in page.locator(".obit-cause").inner_text(), "death screen shows the cause")
    check(page.locator(".obit-deeds li").count() >= 1, "death screen lists deeds from the journal")
    page.wait_for_timeout(600)
    assert_no_hidden(page, "death screen")
    page.screenshot(path=str(SHOTS / f"p4-{tag}-20-death.png"), full_page=False)
    return page.evaluate("JSON.parse(JSON.stringify(window.__ctx.state.player))")


def succeed(page, tag, want_name=None):
    page.locator(".life-screen").get_by_role("button", name="Choose who carries on").click()
    expect(page.locator(".heirs")).to_be_visible()
    page.screenshot(path=str(SHOTS / f"p4-{tag}-21-heirs.png"), full_page=False)
    assert_no_hidden(page, "heir choice")
    cand = page.evaluate("(() => { const c = window.__ctx.life.rules.heirCandidates(window.__ctx.state).filter(x => x.eligible)[0]; return c && {name: c.person.name, klass: c.klass, age: c.person.age}; })()")
    if want_name:
        check(cand and cand["name"] == want_name, f"first eligible heir is the forged child ({cand})")
    first = page.locator(".heir-pick").first
    check(cand is not None and first.get_attribute("aria-label") == f"Choose {cand['name']}", "first card is the best candidate")
    first.click()
    expect(page.locator(".confirm")).to_be_visible()
    check(page.locator(".inherit li").count() >= 4, "confirm lists the inheritance")
    page.screenshot(path=str(SHOTS / f"p4-{tag}-22-confirm.png"), full_page=False)
    dead_stats = page.evaluate("window.__ctx.state.player.stats")
    page.locator(".confirm .btn.go").click()
    expect(page.locator(".life-screen")).to_have_count(0, timeout=15000)
    wait_idle(page)
    return cand, dead_stats


def run(width, height, port, browser):
    tag = str(width)
    print(f"\n== viewport {width}x{height} ==")
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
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
    expect(page.locator("h1.title")).to_be_visible(timeout=15000)
    create(page, tag)
    page.evaluate("() => { window.__done = []; window.__ctx.hooks.on('succession:done', p => { window.__done.push({from: p.from.name, to: p.to.name, gen: p.to.lineage.generation}); }); }")
    check(page.locator("#tab-forge").count() == 1, "Forge tab registered")

    if width > 600:
        # ---------- forge: a child of the player, edited and kept ----------
        page.locator("#tab-forge").click()
        page.locator("#fg-tie").select_option("@player")
        page.locator("#fg-rel").select_option("child")
        page.locator("#fg-amin").fill("16")
        page.locator("#fg-amax").fill("20")
        page.locator("#fg-born").select_option("Earth")
        page.get_by_role("button", name="Generate").click()
        expect(page.locator(".fcard")).to_have_count(1, timeout=10000)
        check("FORGED-GOAL" in page.locator(".fcard").inner_text(), "draft shows the forged person's full details")
        page.get_by_role("button", name="Edit", exact=True).click()
        page.locator(".fcard [data-k=personality]").fill("Edited <b>quiet</b> and sharp.")
        page.get_by_role("button", name="Done editing").click()
        check(page.locator(".fcard b", has_text="quiet").count() == 0 and "Edited <b>quiet</b>" in page.locator(".fcard").inner_text(), "edited text stays text")
        page.screenshot(path=str(SHOTS / f"p4-{tag}-10-forge-single.png"), full_page=True)
        child = page.locator(".fcard .fname").inner_text()
        page.locator(".fcard").get_by_role("button", name="Keep").click()
        kid = page.evaluate(f"Object.values(window.__ctx.state.people).find(p => p.name === {json.dumps(child)})")
        check(kid and kid["forged"] and kid["ring"] == "circle" and kid["relation"] == "child" and kid["personality"].startswith("Edited <b>"), f"kept child in state.people ({kid and {k: kid[k] for k in ['ring', 'relation', 'forged', 'age']}})")
        check(page.evaluate(f"window.__ctx.state.player.dynasty.members.includes({json.dumps(kid['id'])})"), "child joins the dynasty")

        # ---------- forge: a family ----------
        page.get_by_role("button", name="Family", exact=True).click()
        page.locator("#fg-tie").select_option("")
        page.locator("#fg-amin").fill("")
        page.locator("#fg-amax").fill("")
        page.locator("#fg-born").select_option("")
        page.get_by_role("button", name="Generate").click()
        expect(page.locator(".fgroup")).to_have_count(1, timeout=10000)
        n_fam = page.locator(".fgroup .fcard").count()
        page.screenshot(path=str(SHOTS / f"p4-{tag}-11-forge-family.png"), full_page=True)
        page.get_by_role("button", name="Keep whole family").click()
        forged = page.evaluate("Object.values(window.__ctx.state.people).filter(p => p.forged).length")
        check(n_fam >= 2 and forged == 1 + n_fam, f"whole family kept ({n_fam} people, {forged} forged)")

        # ---------- forge: tie to an existing NPC, injected markup ----------
        npc = page.evaluate("Object.values(window.__ctx.state.people).find(p => p.ring === 'circle' && !p.forged)")
        check(npc and "HIDDEN-" in (npc.get("trueAttitude") or ""), "the circle NPC carries hidden fields")
        page.get_by_role("button", name="Single", exact=True).click()
        page.locator("#fg-tie").select_option("p:" + npc["id"])
        page.locator("#fg-idea").fill("INJECT")
        page.get_by_role("button", name="Generate").click()
        expect(page.locator(".fcard", has_text="Tied to " + npc["name"])).to_have_count(1, timeout=10000)
        page.wait_for_timeout(300)
        check(page.evaluate("typeof window.__f") == "undefined" and page.locator(".forge img").count() == 0, "injected <img onerror> in forged text did not run")
        check("<img src=x onerror=window.__f=1>" in page.locator(".fcard").first.inner_text(), "forged markup shown as literal text")
        fp = page.evaluate("window.__prompts.filter(p => p.includes('SKELETONS (fixed')).at(-1)")
        check("HIDDEN-" not in fp and npc["name"] in fp, "forge prompt carries the tie's public info only")
        assert_no_hidden(page, "forge tab")
        page.screenshot(path=str(SHOTS / f"p4-{tag}-12-forge-tie.png"), full_page=True)
        page.locator(".fcard").first.get_by_role("button", name="Discard").click()
        page.get_by_role("button", name="Download CSV").click()
        page.wait_for_timeout(200)
        dl = page.evaluate("window.__downloads.at(-1)")
        check(dl and dl["filename"].endswith(".csv") and dl["size"] > 200, f"CSV export via downloads ({dl})")

        # ---------- the story may bring them in ----------
        page.locator("#tab-people").click()
        check(page.locator(".tag.forged").count() >= 2, "People tab marks forged people not yet met")
        assert_no_hidden(page, "people tab")
        page.screenshot(path=str(SHOTS / f"p4-{tag}-13-people.png"), full_page=True)
        page.locator("#tab-story").click()
        page.locator(".choice-go").first.click()
        wait_idle(page)
        tp = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
        check("NEWLY FORGED PEOPLE" in tp and child in tp, "turn prompt lists newly forged people")
        want = child
    else:
        # no family, no oaths: the storyteller has to propose an heir
        page.evaluate("""window.__ctx.mutate(s => { for (const q of Object.values(s.people)) q.relation = 'acquaintance'; s.player.dynasty.members = []; })""")
        page.locator("#tab-forge").click()
        page.get_by_role("button", name="Generate").click()
        expect(page.locator(".fcard")).to_have_count(1, timeout=10000)
        page.screenshot(path=str(SHOTS / f"p4-{tag}-10-forge-single.png"), full_page=True)
        page.locator(".fcard").get_by_role("button", name="Keep").click()
        page.locator("#tab-story").click()
        want = None

    # ---------- death ----------
    dead = die(page, tag)
    if width <= 600:
        page.locator(".life-screen").get_by_role("button", name="Choose who carries on").click()
        check(page.locator(".heir-pick").count() == 0, "no candidates without family or oath")
        page.get_by_role("button", name="Ask the storyteller to propose an heir").click()
        expect(page.locator(".heir-pick").first).to_be_visible(timeout=10000)
        page.screenshot(path=str(SHOTS / f"p4-{tag}-21a-proposed.png"), full_page=False)
        page.get_by_role("button", name="Back").click()
    cand, stats = succeed(page, tag, want)
    s = page.evaluate("window.__ctx.state")
    p = s["player"]
    exp = expected(stats, cand["klass"], max(14, cand["age"] or 25))
    check(p["name"] == cand["name"] and p["alive"], f"the heir is the player ({p['name']})")
    check(all(p["stats"][k] == v for k, v in exp.items()), f"inheritance: {{{', '.join(f'{k}: {p['stats'][k]}' for k in exp)}}} == {exp}")
    check(p["lineage"]["generation"] == 2 and p["lineage"]["predecessor"]["name"] == "Mara Okafor", "lineage recorded on the player")
    dp = s["people"].get(dead["id"])
    check(dp and dp["status"] == "dead" and dp["wasPlayer"], "the dead stay in state.people as dead")
    check(cand["name"] not in [q["name"] for q in s["people"].values()], "the heir left the people list")
    check(any("Mara Okafor died" in j["text"] for j in s["journal"]) and any("The life of Mara Okafor" in c["text"] for c in s["chronicle"]), "journal and chronicle record the generation change")
    check(len(s["meta"]["lineage"]) == 1 and p["possessions"], "meta.lineage and possessions")
    check(page.evaluate("window.__bridging") == 1, "exactly one bridging call")
    done = page.evaluate("window.__done")
    check(len(done) == 1 and done[0]["gen"] == 2 and done[0]["to"] == cand["name"], f"succession:done emitted {done}")
    bp = page.evaluate("window.__prompts.filter(p => p.includes('THE BRIDGING SCENE')).at(-1)")
    check(cand["name"] in bp and "INHERITANCE" in bp, "bridging prompt has the heir and the inheritance")
    check("BRIDGING SCENE for" in page.locator(".turn.now").inner_text(), "story shows the bridging scene")
    check(any(q.get("apparentAttitude") == "hostile" for q in s["people"].values()), "circle adjusted by the bridging scene (grudge)")
    assert_no_hidden(page, "story after succession")
    page.screenshot(path=str(SHOTS / f"p4-{tag}-23-bridging.png"), full_page=True)
    page.locator("#tab-character").click()
    expect(page.locator(".lineage-line")).to_contain_text("Generation 2")
    check("Mara Okafor" in page.locator(".lineage-line").text_content(), "Character tab shows the lineage line")
    assert_no_hidden(page, "character after succession")
    page.screenshot(path=str(SHOTS / f"p4-{tag}-24-character.png"), full_page=True)
    page.locator("#tab-journal").click()
    page.screenshot(path=str(SHOTS / f"p4-{tag}-25-journal.png"), full_page=True)

    # ---------- play continues as the heir ----------
    page.locator("#tab-story").click()
    n_log = len(s["log"])
    page.locator(".choice-go").first.click()
    wait_idle(page)
    check(page.evaluate("window.__ctx.state.log.length") > n_log and page.evaluate("window.__ctx.state.player.alive"), "a turn as the heir works")
    tp = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
    check("LINEAGE" in tp and f"Name: {cand['name']}" in tp, "turn prompt carries the heir's sheet and the lineage")

    # save, reload, load: lineage survives
    page.reload()
    expect(page.locator(".title-saves .slot").first).to_be_visible(timeout=15000)
    page.locator(".title-saves .slot", has_text=cand["name"]).get_by_role("button", name="Load").click()
    expect(page.locator(".turn.now")).to_be_visible()
    check(page.evaluate("window.__ctx.state.player.lineage.generation") == 2 and page.evaluate("window.__ctx.state.meta.lineage.length") == 1, "lineage survives save and load")
    check(not errors, f"no console errors {errors[:5] if errors else ''}")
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
