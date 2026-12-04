"""Leader mode, stage L1 (SPEC §14): end-to-end test (Playwright, Python, mocked capabilities).

Run `node tools/build.js` first. Serves dist/ with tools/test/mock_claude.js and, at 1400px and 390px:
- New game > Lead a colony: a canon notable (Julian Corvane at 1400, Zhao Ming at 390) and a custom leader
  through the wizard's leader variant (an elected steward at Gaia's Gate; a house heir at Arcadia with family
  seats). Mode is "leader"; the Story tab is hidden until a scene is played.
- Briefing: one first-briefing call; every council member's report under their name; report items become
  intel with source "report" and the member's name.
- Colony: the leader's own colony numbers (population, chain, treasury, legitimacy people/backer, council).
- Orders: free text, a decree, edit, remove; Nudges and Ask from the leader screens (Ask reads the office,
  never hidden state).
- End month: exactly ONE combined call (no separate world-turn call), outcomes shown, dashboard deltas,
  time +1 month, world.lastTurn set, intel from reports with names, letters (Earth ones late), a scene.
- A flagged scene is played in the Story tab and returned from; its outcome reaches the next month's call.
- FOG: HIDDEN canaries in other colonies' stats, powers' plans, council members' hidden fields, world events,
  clocks and the leader's seeds never reach the DOM (every tab) or the Ask prompt. Markup stays text.
- Save, reload, load: leader mode, briefing and orders survive. 44px targets, no console errors.
Screenshots: tools/test/shots/leader-*.png
"""
import json
import re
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
H = "HIDDEN-CANARY"
failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


def free_port(start=9340):
    for p in range(start, start + 200):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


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


def body_html(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach(s => s.remove()); return b.outerHTML; }")


def small_targets(page, sel):
    return page.evaluate("(sel) => [...document.querySelectorAll(sel)].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.textContent.trim() || b.getAttribute('aria-label'))", sel)


def wait_idle(page, timeout=20000):
    page.wait_for_function("() => window.__ctx && window.__ctx.game && !window.__ctx.game.busy && !document.querySelector('.turn.writing')", timeout=timeout)


def tab(page, tid):
    page.locator(f"#tab-{tid}").click()
    page.wait_for_timeout(60)


def S(page, expr):
    return page.evaluate(f"() => {{ const s = window.__ctx.state; return {expr}; }}")


def title_page(page, port):
    page.goto(f"http://127.0.0.1:{port}/index.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)


def start_notable(page, colony, leader):
    page.get_by_role("button", name="Lead a colony").click()
    expect(page.locator(".wiz-title")).to_have_text("Which colony will you lead?")
    check(page.locator(".ld-colonies label.opt").count() == 10, "setup lists the ten major colonies")
    page.locator("label.opt", has_text=colony).first.click()
    expect(page.locator(".wiz-title")).to_contain_text(f"Who leads {colony}")
    page.locator("label.opt", has_text=leader).click()
    page.get_by_role("button", name="Take office").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=10000)
    wait_idle(page)


def start_custom(page, colony, name, background, traits, complication):
    page.get_by_role("button", name="Lead a colony").click()
    page.locator("label.opt", has_text=colony).first.click()
    page.locator("label.opt", has_text="Create your own leader").click()
    page.get_by_role("button", name="Next").click()
    expect(page.locator(".wiz-brand")).to_contain_text("Leader registration")
    check([x.strip().title() for x in page.locator(".step-l").all_inner_texts()] == ["Who", "Past", "Traits", "Trouble", "Review"], "leader wizard: no home or job step")
    page.locator("input[type=text]").fill(name)
    page.get_by_role("group", name="Gender").get_by_role("button", name="Woman").click()
    page.get_by_role("group", name="Born").get_by_role("button", name="Earth").click()
    page.locator("input[type=number]").fill("19")
    page.get_by_role("button", name="Next").click()
    check("at least 21" in page.locator(".errors").inner_text(), "leader wizard: a leader is at least 21")
    page.locator("input[type=number]").fill("44")
    page.get_by_role("button", name="Next").click()
    check(page.locator("label.opt.dis", has_text="Bishop").count() == 1, "backgrounds that don't fit the colony are disabled")
    page.locator("label.opt", has_text=background).click()
    page.get_by_role("button", name="Next").click()
    for t in traits:
        page.get_by_role("button", name=t, exact=True).click()
    page.get_by_role("button", name="Next").click()
    page.locator("label.opt", has_text=complication).click()
    page.get_by_role("button", name="Next").click()
    expect(page.locator(".dossier-name")).to_have_text(name)
    page.get_by_role("button", name="Take office").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=10000)
    wait_idle(page)


def seed_canaries(page):
    page.evaluate(f"""() => window.__ctx.mutate(s => {{
      const own = s.leader.colony;
      for (const [n, c] of Object.entries(s.world.colonies)) if (n !== own) {{ c.mood = '{H}-colony-mood ' + n; for (const g of Object.values(c.groups)) g.demand = '{H}-demand'; c.stats.population = 987654; }}
      for (const p of Object.values(s.world.powers)) p.plan += ' {H}-plan';
      for (const id of Object.values(s.leader.council)) {{ const q = s.people[id]; q.trueAttitude = '{H}-true'; q.agenda = '{H}-agenda'; q.secrets = '{H}-secret'; q.personality = '{H}-personality'; q.court.loyalty = 13; }}
      s.world.events.push({{ t: '2110-03-02', where: 'Phobos', text: '{H}-event', public: false }});
      s.world.clocks[0].label += ' {H}-clock';
      s.leader.seeds.push('{H}-seed');
      s.leader.truth.push({{ month: s.leader.month, by: 'x', about: '{H}-truth', apparent: 0.8, reliability: 0.3 }});
    }})""")


def fog_check(page, tag):
    leaks = {}
    for t in ["briefing", "orders", "colony", "people", "journal", "character", "map", "system", "forge", "saves"]:
        if page.locator(f"#tab-{t}").count() == 0:
            continue
        tab(page, t)
        page.wait_for_timeout(250 if t in ("map", "system") else 60)
        html = body_html(page)
        bad = [w for w in (H, "HIDDENSUM", "HIDDENMOVE", "HIDDENMOOD", "HIDDENEVENT", "HIDDEN-SEED", "LEADERNOTE-CANARY", "987654", "OFFICIAL-CANARY", "COMPANY-CANARY") if w in html]
        bad += [m.group(0) for m in re.finditer(r"(?i)\bcompetence\b|\b(loyalty|ambition)\s*:?\s*\d", html)]
        if bad:
            leaks[t] = bad
    check(not leaks, f"{tag}: no hidden state in any tab ({leaks})")


def run_main(width, height, port, browser, colony, leader):
    tag = f"leader-{width}"
    print(f"\n== {tag}: {leader} of {colony} ==")
    ctx, page, errors = setup(browser, width, height)
    title_page(page, port)
    check(page.locator(".mode-card").count() == 2 and page.get_by_role("button", name="Begin a new life").count() == 1, "title offers Person and Leader")
    page.screenshot(path=str(SHOTS / f"{tag}-00-title.png"), full_page=width < 600)
    start_notable(page, colony, leader)

    # ---------- state and tabs ----------
    check(S(page, "s.mode") == "leader" and S(page, "s.leader.colony") == colony and S(page, "s.player.name") == leader and S(page, "s.leader.notable") == leader, "leader game: mode, colony, player is the notable")
    tabs = [t.strip().title() for t in page.locator("nav.tabs .tab").all_inner_texts()]
    check(tabs[:3] == ["Briefing", "Orders", "Colony"] and "Story" not in tabs, f"tabs: Briefing, Orders, Colony first; no Story outside a scene ({tabs})")
    check(S(page, "window.__leaderBriefings") == 1, "one first-briefing call")
    council = page.evaluate("window.__ctx.leader.council()")
    check(len(council) == 5 and {c["seat"] for c in council} == {"lifeSupport", "security", "treasury", "liaison", "faith"}, "five council seats")
    check(leader not in [c["name"] for c in council], "the leader is not on their own council")
    if colony == "Utopia settlements":
        check(any(c["name"] == "Wei Lanfang" and c["seat"] == "security" for c in council), "canon seat: Wei Lanfang holds security at Utopia")
    if colony == "Corvane Arcadia":
        check(any(c["name"] == "Daniel Reyes" and c["seat"] == "liaison" for c in council), "canon seat: Daniel Reyes is the Accord liaison at Arcadia")
    hidden_ok = page.evaluate("() => Object.values(window.__ctx.state.leader.council).every(id => { const q = window.__ctx.state.people[id]; return q.court && q.court.competence >= 1 && q.court.loyalty >= 0 && q.court.ambition >= 0 && q.secrets && q.ring === 'circle'; })")
    check(hidden_ok, "council members have hidden competence, loyalty, ambition and a secret")
    rep_names = page.locator(".ld-report .ld-rep-name").all_inner_texts()
    check(sorted(rep_names) == sorted(c["name"] for c in council), "every council member's report is shown under their name")
    check("OPENING-REPORT" in page.locator(".ld-report").first.inner_text(), "reports come from the briefing call")
    rep_intel = S(page, "s.intel.filter(i => i.source === 'report' && i.by)")
    check(len(rep_intel) >= 1 and rep_intel[0]["by"] in [c["name"] for c in council], "report items become intel with source 'report' and the member's name")
    check(page.locator(".ld-intel-list li", has_text="Phlegra Montes").count() == 1, "noted-from-reports list on the Briefing")
    seed_canaries(page)
    page.screenshot(path=str(SHOTS / f"{tag}-01-briefing.png"), full_page=True)

    # ---------- the dashboard ----------
    tab(page, "colony")
    w = S(page, "({ c: s.world.colonies[s.leader.colony], l: s.leader.legitimacy })")
    dash = page.locator(".ld-dash").inner_text()
    pop = f"{w['c']['stats']['population']:,}"
    check(pop in dash, f"dashboard shows the colony's population ({pop})")
    air = page.locator('.ld-link[data-link="air"] .ld-link-v').inner_text()
    check(air == str(round(w["c"]["stats"]["airReserveDays"])), "dashboard shows the true air reserve")
    check(f"{w['c']['economy']['treasury']:,}" in dash and "Income a month" in dash, "dashboard shows treasury and monthly books")
    check(page.locator(".ld-legit .meter", has_text="With the people").count() == 1 and page.locator(".ld-legit .meter", has_text="With your backer").count() == 1, "legitimacy shown as two bars: people and backer")
    check(str(w["l"]["people"]) in page.locator(".ld-legit .meter", has_text="With the people").inner_text(), "people legitimacy number shown")
    check(page.locator(".ld-group").count() == len(w["c"]["groups"]), "interest groups with mood and demand")
    check(page.locator(".ld-council-list li").count() == 5, "council listed on the dashboard (seat, name, manner)")
    small = small_targets(page, ".ld-screen button, .ld-lines summary")
    check(not small, f"Colony: 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-02-colony.png"), full_page=True)

    # ---------- orders ----------
    tab(page, "orders")
    page.locator("#order-text").fill("Open the grain stores to the night shift <img src=x onerror=window.__o=1> INJECT")
    page.get_by_role("button", name="Add order").click()
    page.locator("#order-text").fill("Send a crawler team to survey the ice beyond the perimeter")
    page.locator("#order-text").press("Control+Enter")
    page.locator("#order-text").fill("This one goes away")
    page.get_by_role("button", name="Add order").click()
    n_dec = page.locator(".ld-decree").count()
    check(4 <= n_dec <= 6, f"4-6 suggested decrees offered ({n_dec})")
    labels0 = page.locator(".ld-decree").all_inner_texts()
    check(any("yard crews" in x for x in labels0), f"the opening briefing's own suggestions are offered ({labels0})")
    page.locator(".ld-decree").first.click()
    expect(page.locator(".ld-order")).to_have_count(4)
    page.locator(".ld-order-x").nth(2).click()
    expect(page.locator(".ld-order")).to_have_count(3)
    first = page.locator(".ld-order-text").nth(1)
    first.fill("Send TWO crawler teams to survey the ice beyond the perimeter")
    first.blur()
    page.wait_for_timeout(100)
    orders = S(page, "s.leader.orders")
    check(len(orders) == 3 and orders[1]["text"].startswith("Send TWO") and orders[2]["from"] == "decree", "orders editable; decree added as an order line")
    check(page.locator(".ld-order img").count() == 0, "markup in an order stays text")
    small = small_targets(page, ".ld-screen button")
    check(not small, f"Orders: 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-03-orders.png"), full_page=True)

    # ---------- nudges and ask from the leader screens ----------
    page.locator(".ld-author .nudges-btn").click()
    d = page.locator(".drawer")
    d.locator("#nudge-text").fill("The Accord should send an envoy about Phlegra")
    d.get_by_role("group", name="Scope").get_by_role("button", name="Story + world", exact=True).click()
    d.get_by_role("button", name="Add nudge").click()
    d.locator("#nudge-text").fill("Someone on my council should be hiding something")
    d.get_by_role("button", name="Add nudge").click()
    check(S(page, "s.nudges.filter(n => n.status === 'active').length") == 2, "two nudges added from the Orders screen")
    page.keyboard.press("Escape")
    tab(page, "briefing")
    page.locator(".ld-author .btn.ask").click()
    page.locator("#ask-q").fill("How much air do we have, and what did my security chief say?")
    page.locator(".ask-go").click()
    expect(page.locator(".qa")).to_have_count(1, timeout=8000)
    ap = page.evaluate("window.__prompts.filter(p => p.includes('YOU ANSWER OUT-OF-CHARACTER QUESTIONS')).at(-1)")
    check("THEIR OFFICE" in ap and f"Air {round(w['c']['stats']['airReserveDays'])} days" in ap and "OPENING-REPORT" in ap, "Ask reads the office: own colony numbers and the council's reports")
    check(H not in ap and "HIDDEN" not in ap and "competence" not in ap and "987654" not in ap, "Ask prompt holds no hidden state (council secrets, other colonies, plans)")
    page.keyboard.press("Escape")

    # ---------- end the month: ONE combined call ----------
    before = page.evaluate("window.__prompts.length")
    tab(page, "orders")
    t0 = S(page, "s.time")
    col0 = S(page, "JSON.parse(JSON.stringify(s.world.colonies[s.leader.colony]))")
    l0 = S(page, "({...s.leader.legitimacy})")
    page.locator(".ld-endmonth").click()
    wait_idle(page)
    new = page.evaluate(f"window.__prompts.slice({before})")
    check(len(new) == 1 and "YOU RESOLVE ONE MONTH OF A MARS LEADER GAME" in new[0], f"End month makes exactly one combined call ({len(new)} calls)")
    check(not any("YOU ARE THE WORLD ENGINE" in p for p in new), "no separate world-turn call")
    rp = new[0] if new else ""
    print(f"  info  combined prompt {len(rp) / 1024:.1f} KB")
    check(len(rp) <= 58000, f"combined prompt within ~56 KB ({len(rp)} chars)")
    check("Send TWO crawler teams" in rp and "INJECT" in rp and "OTHER COLONIES (hidden numbers)" in rp and "FLEET ROSTER" in rp, "the call carries the orders and the world")
    check("The Accord should send an envoy" in rp and "Someone on my council" in rp, "nudges (story and world scope) are in the combined prompt")
    check("THE PLAYER'S POWER: never give it moves" in rp, "the leader's power is excluded from the world's moves")
    expect(page.locator("#tab-briefing")).to_have_attribute("aria-selected", "true")
    page.locator("#tab-orders").click()
    labels1 = page.locator(".ld-decree").all_inner_texts()
    check(labels1 != labels0 and any("Answer the" in x for x in labels1) and not any("yard crews" in x for x in labels1), f"suggested decrees change with the month ({labels1})")
    page.locator("#tab-briefing").click()
    check(S(page, "s.time") == "2110-04-01T08:00Z" and t0.startswith("2110-03") and S(page, "s.leader.month") == "2110-04", "time advanced one month")
    check(S(page, "s.world.lastTurn") == "2110-04", "world.lastTurn set: Phase 2 won't run this month again")
    oc = page.locator(".ld-last .ld-outcome").all_inner_texts()
    check(len(oc) == 3 and "OUTCOME-1" in oc[0] and "DONE" in oc[0].upper() and "PARTIAL" in oc[1].upper() and "ONGOING" in oc[2].upper(), "order outcomes shown with status and reason")
    check(page.locator(".ld-last").get_by_text("LEADER-CHRONICLE").count() == 1, "the month's chronicle shown")
    check(page.evaluate("window.__lx") is None and page.evaluate("window.__lr") is None and page.evaluate("window.__o") is None and page.locator(".ld-screen img").count() == 0, "model markup stays text")
    col1 = S(page, "s.world.colonies[s.leader.colony]")
    l1 = S(page, "s.leader.legitimacy")
    check(col1["stats"]["stability"] == min(100, col0["stats"]["stability"] + 3) and l1["people"] == min(100, l0["people"] + 4), "colony and legitimacy deltas applied")
    check(any(p["name"] == "Greenhouse bay" for p in col1["projects"]), "new project created")
    check(col1["economy"]["treasury"] != col0["economy"]["treasury"], "the books ran")
    carried = S(page, "s.leader.orders")
    check(len(carried) == 1 and carried[0]["from"] == "carried", "the ongoing order is carried into the next month")
    names = [c["name"] for c in page.evaluate("window.__ctx.leader.council()")]
    rep = page.locator(".ld-report").all_inner_texts()
    check(len(rep) == 5 and all(any(n in r for n in names) for r in rep) and "REPORT-" in rep[0], "next month's reports shown with member names")
    ri = S(page, "s.intel.filter(i => i.source === 'report' && i.by && /2110-03/.test(i.asOf))")
    check(len(ri) >= 2 and all(i["by"] in names for i in ri), "intel from reports carries the member's name")
    truth = S(page, "s.leader.truth.filter(t => t.month === '2110-04')")
    check(len(truth) >= 2 and all("reliability" in t for t in truth), "hidden truth kept for report items")
    check(S(page, "s.leader.pendingLetters.some(l => l.earth)") and "the quota must rise" not in body_html(page), "Earth letter is in transit, not shown yet")
    check(page.locator(".ld-letter", has_text="LOCAL-LETTER-2110-03").count() == 1 and page.locator(".ld-letter", has_text="ENVOY-2110-03").count() == 1, "local letter and envoy shown")
    check(S(page, "s.nudges.filter(n => n.progress).length") == 2 and "LEADERNOTE" not in json.dumps(S(page, "s.nudges")), "nudge statuses applied; the combined call's notes replaced by the generic line")
    page.screenshot(path=str(SHOTS / f"{tag}-04-briefing-after.png"), full_page=True)
    tab(page, "colony")
    check(page.locator('.ld-link[data-link="air"] .ld-link-v').inner_text() == str(round(col1["stats"]["airReserveDays"])), "dashboard shows the new air reserve")
    page.screenshot(path=str(SHOTS / f"{tag}-05-colony-after.png"), full_page=True)

    # ---------- a scene ----------
    tab(page, "briefing")
    sc = page.locator(".ld-scene")
    check(sc.count() == 1 and "challenge at the store" in sc.inner_text(), "a flagged scene is offered")
    sc.get_by_role("button", name="Play scene").click()
    expect(page.locator(".ld-scene-banner")).to_be_visible(timeout=8000)
    wait_idle(page)
    check("STORY" in page.locator("nav.tabs").inner_text().upper(), "the Story tab appears for the scene")
    sp = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
    check("THE SCENE TO PLAY NOW" in sp and "foreman blocks the store door" in sp, "the scene opening goes to the person-mode engine")
    check(page.locator(".turn.now").count() == 1, "scene narrated in the Story tab")
    page.locator("#action").fill("I hear him out, then refuse the duel and double his ration")
    page.locator(".composer .send").click()
    wait_idle(page)
    page.screenshot(path=str(SHOTS / f"{tag}-06-scene.png"), full_page=width < 600)
    page.locator(".ld-endscene").click()
    expect(page.locator("#tab-briefing")).to_have_attribute("aria-selected", "true")
    check("STORY" not in page.locator("nav.tabs").inner_text().upper(), "back from the scene: Story tab hidden again")
    played = S(page, "s.leader.scenes.find(x => x.status === 'played')")
    check(played and "refuse the duel" in played["outcome"], "scene outcome recorded")
    check(S(page, "s.world.lastTurn") == "2110-04", "the scene did not trigger a world turn")

    # ---------- second month: the scene feeds the call ----------
    page.evaluate("window.__leaderNoScene = true")
    before = page.evaluate("window.__prompts.length")
    tab(page, "orders")
    page.locator(".ld-endmonth").click()
    wait_idle(page)
    new = page.evaluate(f"window.__prompts.slice({before})")
    check(len(new) == 1 and "PLAYED up close" in new[0] and "refuse the duel" in new[0], "second month: one call; the played scene's outcome feeds it")
    check(S(page, "s.time").startswith("2110-05-01") and S(page, "s.leader.turns") == 2, "second month resolved")

    # ---------- fog of war across every tab ----------
    fog_check(page, tag)

    # ---------- save, reload, load ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot", has_text=leader).get_by_role("button", name="Load").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=8000)
    check(S(page, "s.mode") == "leader" and S(page, "s.leader.turns") == 2 and S(page, "Object.keys(s.leader.council).length") == 5, "leader save loads: mode, months and council")
    check(page.locator(".ld-report").count() == 5 and S(page, "s.leader.history.length") == 2, "briefing and history survive the save")
    check(S(page, "s.intel.some(i => i.by)"), "report intel keeps the member's name through the save")
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def run_custom(width, height, port, browser, colony, background, expect_family):
    tag = f"leader-{width}-custom"
    print(f"\n== {tag}: {background} of {colony} ==")
    ctx, page, errors = setup(browser, width, height)
    title_page(page, port)
    start_custom(page, colony, "Mara Lindqvist", background, ["Brave", "Calm", "Just"], "A feud")
    L = S(page, "s.leader")
    check(S(page, "s.mode") == "leader" and L["colony"] == colony and L["notable"] == "" and S(page, "s.player.name") == "Mara Lindqvist", "custom leader game started")
    check(S(page, "s.player.job.id") == "leader" and L["title"] in S(page, "s.player.job.label"), f"title from the background ({L['title']})")
    check(len(L["displaced"]) >= 1, f"the canon holder of the office is displaced in this game ({L['displaced']})")
    seats = set(L["council"].keys())
    check(({"spouse", "heir"} <= seats) == expect_family, f"family seats only for family backgrounds ({sorted(seats)})")
    check(page.locator(".ld-report").count() == len(seats), "a report from every seat")
    tab(page, "colony")
    pop = S(page, "s.world.colonies[s.leader.colony].stats.population")
    check(f"{pop:,}" in page.locator(".ld-dash").inner_text(), "dashboard shows the custom leader's colony")
    page.screenshot(path=str(SHOTS / f"{tag}-colony.png"), full_page=True)
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def run_person_and_offline(port, browser):
    print("\n== person mode still the default; offline leader ==")
    ctx, page, errors = setup(browser, 1400, 900, caps_off=["sample"])
    title_page(page, port)
    page.get_by_role("button", name="Lead a colony").click()
    page.locator("label.opt", has_text="Bountiful").first.click()
    page.locator("label.opt", has_text="Samuel Ashby").click()
    page.get_by_role("button", name="Take office").click()
    expect(page.locator(".ld-report")).to_have_count(5, timeout=8000)
    check("from the ledgers" in page.locator(".ld-reports .ld-count").inner_text().lower(), "offline: a rules briefing from the ledgers")
    tab(page, "orders")
    check(page.locator(".ld-endmonth").is_disabled() and "offline" in page.locator(".ld-end").inner_text(), "offline: End month disabled with a notice")
    s = S(page, "s.world.colonies['Bountiful'].economy")
    check(s["quota"] == 0, "Bountiful owes no Earth quota")
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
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
            run_main(1400, 1000, port, browser, "Corvane Arcadia", "Julian Corvane")
            run_main(390, 844, port, browser, "Utopia settlements", "Zhao Ming")
            run_custom(1400, 1000, port, browser, "Gaia's Gate", "Elected steward", False)
            run_custom(390, 844, port, browser, "Corvane Arcadia", "House heir", True)
            run_person_and_offline(port, browser)
            browser.close()
    finally:
        srv.terminate()
    print()
    if failures:
        print(f"{len(failures)} FAILED")
        sys.exit(1)
    print("ALL PASSED")


if __name__ == "__main__":
    main()
