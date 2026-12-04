"""Leader mode, stage L4 (SPEC §14 "One continuous life"): end-to-end test (Playwright, Python, mocked capabilities).

Run `node tools/build.js` first. At 1400px and 390px:
- RISE: a person game (Corvane Arcadia); an office claim with no standing and no story event is ignored; with
  standing, a mocked turn returning "office" opens the transition screen ("You now lead ..."), and the game is in
  leader mode with continuity (same date, journal, people, intel) and every council seat filled. "Take up the
  office" makes the first briefing call. Save and load in leader mode.
- FALL: legitimacy collapsing over months: a warning on the Briefing, then removal; the fall screen; ONE fall call;
  person mode, dashboard and council reports gone (memories in the journal, intel kept), office history on the
  Character and Journal tabs, the new NPC leader recorded in the world. Save and load in person mode.
- DEATH AS LEADER, house heir (Corvane Arcadia): the death screen says the title passes; the heir inherits the
  title, leader mode continues, the funeral is a scene in the Story tab.
- DEATH AS LEADER, bloc appointee with low backer legitimacy: the death screen says it doesn't; the heir goes on in
  person mode with the name only; the canon governor holds the office.
- HIDDEN canaries never in the DOM; markup stays text; no console errors.
Screenshots: tools/test/shots/l4-*.png
"""
import re
import sys
import time
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_leader as TL  # noqa: E402  (setup, start_custom, helpers)

SHOTS = TL.SHOTS
H = "HIDDEN-CANARY"
failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


S = TL.S
tab = TL.tab
wait_idle = TL.wait_idle


def no_hidden(page, where):
    html = TL.body_html(page)
    bad = sorted(set(re.findall(r"HIDDEN[-A-Z]{2,}[A-Z-]*", html)))
    bad += [m.group(0) for m in re.finditer(r"(?i)\bcompetence\b|\b(loyalty|ambition)\s*:?\s*\d", html)]
    bad += [w for w in ("987654", "OFFICIAL-CANARY", "COMPANY-CANARY", "LEADERNOTE-CANARY") if w in html]
    check(not bad, f"[{where}] no hidden state in the DOM ({bad[:5]})")


def all_tabs_clean(page, where):
    for t in ["story", "briefing", "orders", "colony", "people", "journal", "character", "map", "forge", "saves"]:
        if page.locator(f"#tab-{t}").count() == 0:
            continue
        tab(page, t)
        page.wait_for_timeout(200 if t == "map" else 50)
        no_hidden(page, f"{where}/{t}")


def overlay_shot(page, name):
    """The overlays scroll inside themselves: shoot the viewport, and on a phone the bottom too."""
    page.wait_for_timeout(650)  # let the fade-in finish
    page.screenshot(path=str(SHOTS / name))
    over = ".tr-screen" if page.locator(".tr-screen").count() else ".life-screen"
    tall = page.evaluate(f"() => {{ const o = document.querySelector('{over}'); if (!o || o.scrollHeight <= o.clientHeight + 4) return false; o.scrollTop = o.scrollHeight; return true; }}")
    if tall:
        page.wait_for_timeout(80)
        page.screenshot(path=str(SHOTS / name.replace(".png", "-end.png")))
        page.evaluate(f"() => {{ document.querySelector('{over}').scrollTop = 0; }}")


def seed_world_canaries(page):
    page.evaluate(f"""() => window.__ctx.mutate(s => {{
      for (const [n, c] of Object.entries(s.world.colonies)) if (n !== 'Corvane Arcadia') {{ c.mood = '{H}-mood ' + n; c.stats.population = 987654; }}
      for (const p of Object.values(s.world.powers)) p.plan += ' {H}-plan';
      s.world.events.push({{ t: '2110-03-02', where: 'Phobos', text: '{H}-event', public: false }});
    }})""")


def create_person(page):
    page.get_by_role("button", name="Begin a new life").click()
    page.locator(".field input[type=text]").fill("Ada Brandt")
    page.get_by_role("button", name="Woman", exact=True).click()
    page.get_by_role("button", name="Earth", exact=True).click()
    page.locator("input[type=number]").fill("38")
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
    wait_idle(page)


def act(page, text):
    page.locator("#action").fill(text)
    page.get_by_role("button", name="Send").click()
    wait_idle(page)


def end_month(page):
    tab(page, "orders")
    page.locator(".ld-endmonth").click()
    wait_idle(page)


def run_rise_fall(width, height, port, browser):
    tag = f"l4-{width}"
    print(f"\n== {tag}: rise and fall ==")
    ctx, page, errors = TL.setup(browser, width, height)
    TL.title_page(page, port)
    create_person(page)
    seed_world_canaries(page)

    # ---------- a claim that isn't plausible is ignored ----------
    page.evaluate("window.__ctx.mutate(s => { s.player.stats.standing = 10; s.player.stats.renown = 2; })")
    act(page, "I stand on a crate and declare myself master of the yards TAKEOFFICE-WEAK")
    check(S(page, "s.mode") == "person" and page.locator(".tr-screen").count() == 0, "an implausible office claim (no standing, no event) is ignored")
    op = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
    check("OFFICE (OPTIONAL REPLY FIELD)" in op and "Who leads Corvane Arcadia now (public knowledge): Julian Corvane" in op, "person-mode turns carry the office section with the current holder")

    # ---------- the rise ----------
    page.evaluate("window.__ctx.mutate(s => { s.player.stats.standing = 56; })")
    before = page.evaluate("""() => { const s = window.__ctx.state; return { journal: s.journal.length, intel: s.intel.map(i => i.id), people: Object.values(s.people).filter(q => q.ring === 'circle').map(q => q.name), log: s.log.length }; }""")
    page.locator("#action").fill("I call the crews out and stand for the hall's vote TAKEOFFICE")
    page.get_by_role("button", name="Send").click()
    expect(page.locator(".tr-screen")).to_be_visible(timeout=15000)
    t_after = S(page, "s.time")
    check(page.locator(".tr-title").inner_text().lower() == "you now lead corvane arcadia", "transition screen: You now lead Corvane Arcadia")
    check(S(page, "s.mode") == "leader" and S(page, "s.leader.colony") == "Corvane Arcadia" and S(page, "s.leader.rise.how") == "election", "leader mode: colony and how")
    check(S(page, "s.leader.month") == t_after[:7] and S(page, "s.leader.since") == t_after[:10], "same date: the term starts today")
    check(S(page, "s.journal.length") > before["journal"] and all(i in S(page, "s.intel.map(i => i.id)") for i in before["intel"]), "continuity: journal kept and added to, intel kept")
    names = S(page, "Object.values(s.people).map(q => q.name)")
    check(all(n in names for n in before["people"]), "continuity: the circle is still there")
    seats = S(page, "Object.entries(s.leader.council).map(([k, id]) => [k, s.people[id] && s.people[id].name])")
    check(len(seats) == 5 and all(n for _, n in seats), f"every council seat filled ({seats})")
    from_circle = [n for _, n in seats if n in before["people"]]
    print(f"  info  seated from the circle: {from_circle}")
    check(page.locator(".tr-council li").count() == 5 and page.locator(".tr-tag").count() == len(from_circle), "the screen lists the council, marking members from the circle")
    jul = S(page, "Object.values(s.people).find(q => q.name === 'Julian Corvane')")
    check(jul and jul["status"] == "alive" and "Former" in jul["role"], "the previous leader is a person in the world, ousted")
    check(S(page, "s.world.offices['Corvane Arcadia'].holder") == "Ada Brandt" and S(page, "s.world.powers.corvane.leaders[0]") == "Ada Brandt", "world offices and the power's leaders")
    check(page.evaluate("document.getElementById('app').inert") is True, "the game behind the screen is inert")
    no_hidden(page, "rise screen")
    overlay_shot(page, f"{tag}-01-rise.png")
    b0 = page.evaluate("window.__leaderBriefings || 0")
    page.locator(".tr-screen").get_by_role("button", name="Take up the office").click()
    expect(page.locator(".tr-screen")).to_have_count(0, timeout=10000)
    wait_idle(page)
    check(page.evaluate("window.__leaderBriefings || 0") == b0 + 1, "Take up the office: one first-briefing call")
    expect(page.locator("#tab-briefing")).to_have_attribute("aria-selected", "true")
    check(page.locator(".ld-report").count() == 5 and "OPENING-REPORT" in page.locator(".ld-reports").inner_text(), "the Briefing shows every member's report")
    tabs = [t.strip().title() for t in page.locator("nav.tabs .tab").all_inner_texts()]
    check(tabs[:3] == ["Briefing", "Orders", "Colony"] and "Story" not in tabs, f"leader tabs ({tabs})")
    tab(page, "character")
    ol = page.locator(".offices-line").inner_text().lower()
    check("in office" in ol and "first voice of corvane arcadia" in ol, f"Character shows the office held ({ol})")
    all_tabs_clean(page, f"{tag} leader")

    # ---------- save and load across the rise ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text="Ada Brandt").get_by_role("button", name="Load").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=8000)
    check(S(page, "s.mode") == "leader" and S(page, "s.leader.rise.how") == "election" and S(page, "Object.keys(s.leader.council).length") == 5, "the risen leader survives save and load")

    # ---------- legitimacy collapses ----------
    page.evaluate("window.__l4Legit = { people: -10, backer: -6, why: 'the yards turned' }; window.__leaderNoScene = true")
    page.evaluate("window.__ctx.mutate(s => { s.leader.legitimacy.people = 27; })")
    end_month(page)
    check(S(page, "s.leader.crisis.people") == 1 and S(page, "s.leader.removal") is None, "month 1: under the line, a crisis month, still in office")
    rp = page.evaluate("window.__prompts.filter(p => p.includes('YOU RESOLVE ONE MONTH')).at(-1)")
    check("HOW THIS OFFICE ENDS" in rp and '"removal"' in rp, "the monthly call is told how this office ends (optional removal)")
    warn = page.locator(".ld-extra", has_text="Your hold on office")
    check(warn.count() == 1 and "Another month like this" in warn.inner_text(), "the Briefing warns that the office is in danger")
    page.screenshot(path=str(SHOTS / f"{tag}-02-warning.png"), full_page=True)
    tab(page, "orders")
    page.locator(".ld-endmonth").click()
    expect(page.locator(".tr-screen")).to_be_visible(timeout=15000)
    check(S(page, "s.leader.removal.how") in ("vote", "challenge", "coup", "assassination"), f"month 2: removed ({S(page, 's.leader.removal.how')})")
    succ = S(page, "s.leader.removal.successor.name")
    rem = S(page, "s.leader.removal")
    want = rem["by"] if rem["how"] in ("coup", "challenge") and rem["by"] else "Julian Corvane"
    check(succ == want, f"successor: the {rem['how']}'s author or else the displaced canon holder ({succ}, by {rem['by']!r})")
    check(page.locator(".tr-title").inner_text().lower() == "your time in office is over" and succ in page.locator(".tr-facts").inner_text(), "fall screen: the end and who takes the office")
    no_hidden(page, "fall screen")
    overlay_shot(page, f"{tag}-03-fall.png")
    page.evaluate("window.__l4Inject = true")
    n0 = page.evaluate("window.__prompts.length")
    page.locator(".tr-screen").get_by_role("button", name="Face it").click()
    expect(page.locator(".tr-screen .tr-title")).to_contain_text("Ada Brandt", timeout=15000)
    new = page.evaluate(f"window.__prompts.slice({n0})")
    check(len(new) == 1 and "THE FALL FROM OFFICE" in new[0], f"ONE fall call ({len(new)})")
    check("FALL-SCENE" in page.locator(".tr-prose").inner_text() and page.evaluate("window.__fx") is None and page.locator(".tr-screen img").count() == 0, "the fall is written; markup stays text")
    no_hidden(page, "fallen screen")
    overlay_shot(page, f"{tag}-04-fallen.png")
    page.locator(".tr-screen").get_by_role("button", name="Go on as a private citizen").click()
    expect(page.locator(".tr-screen")).to_have_count(0)
    check(S(page, "s.mode") == "person" and S(page, "s.leader") is None, "person mode; the leader record is archived")
    for t in ("briefing", "orders", "colony"):
        check(page.locator(f"#tab-{t}").count() == 0, f"no {t} tab for a private citizen")
    check(page.locator(".turn.now").count() == 1 and "FALL-SCENE" in page.locator(".turn.now").inner_text(), "the Story tab shows the fall as the current scene")
    off = S(page, "s.meta.offices")
    check(len(off) == 1 and off[0]["colony"] == "Corvane Arcadia" and off[0]["name"] == "Ada Brandt", "office history in meta")
    check(S(page, "s.world.offices['Corvane Arcadia'].holder") == succ and S(page, "s.world.powers.corvane.leaders[0]") == succ and S(page, "!s.world.powers.corvane.leaders.includes('Ada Brandt')"), f"the new NPC leader recorded in the world ({succ})")
    check(S(page, "s.player.job.id") == "former-leader" and S(page, "Object.values(s.people).every(q => !q.seat)"), "a former leader; nobody sits on a council")
    tab(page, "character")
    line = page.locator(".offices-line").inner_text().lower()
    check("first voice of corvane arcadia" in line and "2110" in line and off[0]["end"] in line, f"Character: office line ({line})")
    tab(page, "journal")
    check(page.locator(".offices-card li").count() == 1 and page.locator(".jlist li", has_text="Remembered from the last council").count() >= 1, "Journal: offices held, and the council's reports as memories")
    page.screenshot(path=str(SHOTS / f"{tag}-05-journal.png"), full_page=True)
    check(S(page, "s.intel.some(i => i.source === 'report' && i.by)"), "intel from council reports stays, dated")
    all_tabs_clean(page, f"{tag} fallen")

    # ---------- save and load across the fall ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text="Ada Brandt").get_by_role("button", name="Load").click()
    expect(page.locator("#tab-story")).to_be_visible(timeout=8000)
    check(S(page, "s.mode") == "person" and len(S(page, "s.meta.offices")) == 1 and page.locator("#tab-briefing").count() == 0, "the private citizen survives save and load")
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def die_now(page, cause="struck by a falling hatch"):
    page.evaluate(f"""async () => {{ const c = window.__ctx; c.mutate(s => {{ s.player.alive = false; s.meta.deathCause = '{cause}'; }});
      await c.hooks.emit('character:died', {{ cause: '{cause}', player: c.state.player, state: c.state }}); }}""")
    expect(page.locator(".life-screen")).to_be_visible(timeout=8000)


def run_house_heir(width, height, port, browser):
    tag = f"l4-{width}-house"
    print(f"\n== {tag}: a house heir dies in office ==")
    ctx, page, errors = TL.setup(browser, width, height)
    TL.title_page(page, port)
    TL.start_custom(page, "Corvane Arcadia", "Mara Lindqvist", "House heir", ["Brave", "Calm", "Just"], "A feud")
    heir = S(page, "s.people[s.leader.council.heir]")
    page.evaluate("window.__ctx.mutate(s => { s.people[s.leader.council.heir].age = 26; s.leader.legitimacy = { people: 45, backer: 66 }; })")
    if width > 600:
        # the realistic way: a scene played up close kills the leader
        end_month(page)
        page.locator(".ld-scene .ld-play").first.click()
        expect(page.locator(".ld-scene-banner")).to_be_visible(timeout=8000)
        wait_idle(page)
        page.evaluate("window.__ctx.mutate(s => { s.leader.legitimacy = { people: 45, backer: 66 }; })")
        page.locator("#action").fill("I take the foreman's blade on my own and DIE")
        page.get_by_role("button", name="Send").click()
        expect(page.locator(".life-screen")).to_be_visible(timeout=15000)
    else:
        die_now(page)
    page.locator(".life-screen").get_by_role("button", name="Choose who carries on").click()
    first = page.locator(".heir-pick").first
    check(first.get_attribute("aria-label") == f"Choose {heir['name']}", f"the house heir is the first candidate ({heir['name']})")
    first.click()
    note = page.locator(".tr-note")
    check(note.count() == 1 and "passes" in note.inner_text() and "good" in (note.get_attribute("class") or ""), "the death screen says the title passes")
    overlay_shot(page, f"{tag}-01-confirm.png")
    page.locator(".confirm .btn.go").click()
    expect(page.locator(".tr-screen")).to_be_visible(timeout=15000)
    bp = page.evaluate("window.__prompts.filter(p => p.includes('THE BRIDGING SCENE')).at(-1)")
    check("THE OFFICE (LEADER MODE)" in bp and "TITLE PASSES" in bp, "one bridging call, told the title passes")
    check(page.evaluate("window.__prompts.filter(p => p.includes('THE BRIDGING SCENE')).length") == 1, "exactly one bridging call")
    check(page.locator(".tr-stamp").inner_text().lower() == "the title passes" and heir["name"].lower() in page.locator(".tr-title").inner_text().lower(), "title screen: the heir holds the colony")
    no_hidden(page, "title screen")
    overlay_shot(page, f"{tag}-02-title.png")
    check(S(page, "s.mode") == "leader" and S(page, "s.player.name") == heir["name"] and S(page, "s.player.job.id") == "leader", "leader mode continues with the heir")
    check(S(page, "s.world.offices['Corvane Arcadia'].holder") == heir["name"] and S(page, "s.meta.offices[0].end") == "died in office", "the office passed; the dead's term archived")
    page.locator(".tr-screen").get_by_role("button", name="Read the funeral").click()
    expect(page.locator(".ld-scene-banner")).to_be_visible(timeout=5000)
    check("BRIDGING SCENE" in page.locator(".turn.now").inner_text(), "the funeral is read in the Story tab as a scene")
    page.locator(".ld-endscene").click()
    expect(page.locator("#tab-briefing")).to_have_attribute("aria-selected", "true")
    check(len(S(page, "Object.keys(s.leader.council)")) >= 5 and S(page, "s.leader.council.heir") != heir["id"], "back at the council; the heir's old seat refilled")
    tab(page, "character")
    check("in office" in page.locator(".offices-line").inner_text().lower() and "mara lindqvist" in page.locator(".sheet").inner_text().lower(), "Character: the heir's office and the predecessor's line")
    all_tabs_clean(page, tag)
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def run_bloc_appointee(width, height, port, browser):
    tag = f"l4-{width}-bloc"
    print(f"\n== {tag}: a bloc appointee the backer stopped trusting dies ==")
    ctx, page, errors = TL.setup(browser, width, height)
    TL.title_page(page, port)
    TL.start_custom(page, "Accord state colony", "Mara Lindqvist", "Bloc appointee", ["Brave", "Calm", "Just"], "A feud")
    page.evaluate("window.__ctx.mutate(s => { s.leader.legitimacy = { people: 60, backer: 25 }; })")
    die_now(page)
    page.locator(".life-screen").get_by_role("button", name="Choose who carries on").click()
    page.get_by_role("button", name="Ask the storyteller to propose an heir").click()
    expect(page.locator(".heir-pick").first).to_be_visible(timeout=10000)
    page.locator(".heir-pick").first.click()
    note = page.locator(".tr-note")
    check(note.count() == 1 and "does not pass" in note.inner_text() and "Helen Okafor-Price" in note.inner_text(), "the death screen says the title does not pass, and who takes it")
    heir = page.locator(".confirm .life-title").inner_text()
    page.locator(".confirm .btn.go").click()
    expect(page.locator(".tr-screen")).to_be_visible(timeout=15000)
    bp = page.evaluate("window.__prompts.filter(p => p.includes('THE BRIDGING SCENE')).at(-1)")
    check("does NOT pass" in bp and "Helen Okafor-Price" in bp, "the bridging call is told: name only, and who takes the office")
    check("helen okafor-price" in page.locator(".tr-title").inner_text().lower(), "name screen: the office passes to the canon governor")
    no_hidden(page, "name screen")
    overlay_shot(page, f"{tag}-01-name.png")
    page.locator(".tr-screen").get_by_role("button", name="Go on").click()
    check(S(page, "s.mode") == "person" and S(page, "s.leader") is None and page.locator("#tab-briefing").count() == 0, f"the heir goes on in person mode ({heir})")
    check(S(page, "s.world.offices['Accord state colony'].holder") == "Helen Okafor-Price" and S(page, "s.world.powers.accord.leaders[0]") == "Helen Okafor-Price", "the canon governor holds the office")
    check(page.locator(".turn.now").count() == 1, "the funeral is the current scene")
    tab(page, "journal")
    check("Mara Lindqvist" in page.locator(".offices-card").inner_text() and "died in office" in page.locator(".offices-card").inner_text(), "Journal: the dead's office")
    all_tabs_clean(page, tag)
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def main():
    if not (TL.DIST / "index.html").exists():
        sys.exit("dist/index.html missing: run node tools/build.js first")
    SHOTS.mkdir(exist_ok=True)
    port = TL.free_port(9560)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(TL.DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run_rise_fall(1400, 1000, port, browser)
            run_rise_fall(390, 844, port, browser)
            run_house_heir(1400, 1000, port, browser)
            run_house_heir(390, 844, port, browser)
            run_bloc_appointee(390, 844, port, browser)
            run_bloc_appointee(1400, 1000, port, browser)
            browser.close()
    finally:
        srv.terminate()
    failures.extend(TL.failures)
    print()
    if failures:
        print(f"{len(failures)} FAILED")
        sys.exit(1)
    print("ALL PASSED")


if __name__ == "__main__":
    main()
