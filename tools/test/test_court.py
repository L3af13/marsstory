"""Leader mode stage L2, the court (SPEC §14 "The court"): end-to-end test (Playwright, mocked capabilities).

Run `node tools/build.js` first. At 1400px (Julian Corvane of Corvane Arcadia) and 390px (a custom House heir
at Arcadia, with spouse and heir seats):
- Court tab after Colony: every seat with holder, manner, tenure and perceived reliability; vacant optional
  seats; the household (spouse, heir) or its absence; no champion yet.
- Court business as orders: appoint via the forge ("Find someone new"), dismiss, reward (costs marks),
  investigate, arrange a marriage, name a champion. Each appears on the Court tab and as an order line;
  one combined call resolves them all (the court's hidden context goes in as order context).
- After the month: the appointee is seated, the dismissed seat is vacant, the reward and the inquiry came
  out of the treasury, the investigation revealed the seeded secret (court record, briefing, intel, the
  member's known facts), the marriage and the champion are recorded, a seeded conspiracy ripened into a
  betrayal that surfaces in the briefing as a challenge, and a wrong treasury figure is perceived.
- Duels: the challenge is met (the champion at 1400, in person at 390) as a scene in the Story tab, and
  returned from; the duel is settled. At 390 the leader also declares and withdraws a challenge.
- FOG: hidden court fields (competence, loyalty, ambition, trueAttitude, agenda, secrets, personality,
  plots, subornation) never reach the DOM in any tab; only revealed facts do. Markup stays text.
- Save, reload, load: the court survives. Saints decline duels and keep no champions. 44px targets; no
  console errors. Screenshots: tools/test/shots/court-*.png
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_leader as T  # noqa: E402  (helpers: setup, title_page, start_notable, start_custom, wait_idle, tab, S, body_html, small_targets)

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
SHOTS = Path(__file__).resolve().parent / "shots"
H = "HIDDEN-CANARY"
SECRET = "SEEDED-SECRET keeps a second ledger under the floor"
failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


def seed(page):
    """Canaries on every hidden court field; the treasurer has a findable secret; the security chief's
    conspiracy is one tick from ripe; everyone else is loyal, so nothing else stirs."""
    page.evaluate(f"""() => window.__ctx.mutate(s => {{
      const L = s.leader, c = L.court;
      for (const [sid, id] of Object.entries(L.council)) {{
        const q = s.people[id];
        q.trueAttitude = '{H}-true'; q.agenda = '{H}-agenda'; q.secrets = '{H}-secret'; q.personality = '{H}-personality';
        q.court = {{ competence: 7, loyalty: 91, ambition: 9 }};
      }}
      const tr = s.people[L.council.treasury]; tr.secrets = '{SECRET}';
      const sec = s.people[L.council.security]; sec.court = {{ competence: 6, loyalty: 13, ambition: 88 }};
      c.hidden.plots.push({{ id: '{H}-plot', personId: sec.id, kind: 'conspire', clock: 3, max: 4, power: '', started: L.month, exposed: false }});
      c.hidden.suborned[s.people[L.council.liaison].id] = 'compact';
      L.legitimacy = {{ people: 60, backer: 60 }};
    }})""")


def fog(page, tag, allow_secret):
    leaks = {}
    for t in ["court", "briefing", "orders", "colony", "people", "journal", "character", "forge", "saves"]:
        if page.locator(f"#tab-{t}").count() == 0:
            continue
        T.tab(page, t)
        page.wait_for_timeout(60)
        html = T.body_html(page)
        bad = [w for w in (H, "HIDDEN-SEED", "HIDDENMOVE", "FORGED-SECRET", "FORGED-GOAL", "secretly serves") if w in html]
        if not allow_secret and "SEEDED-SECRET" in html:
            bad.append("SEEDED-SECRET")
        bad += [m.group(0) for m in re.finditer(r"(?i)\bcompetence\b|\b(loyalty|ambition)\s*:?\s*\d|\bsuborned\b|\bplots?\b\s*\d", html)]
        if bad:
            leaks[t] = bad
    check(not leaks, f"{tag}: no hidden court state in any tab ({leaks})")


def modal_ok(page, label):
    page.locator(".modal .modal-actions .btn.go", has_text=label).click()
    page.wait_for_timeout(80)


def run(width, height, port, browser, custom):
    tag = f"court-{width}"
    print(f"\n== {tag} ==")
    ctx, page, errors = T.setup(browser, width, height)
    T.title_page(page, port)
    if custom:
        T.start_custom(page, "Corvane Arcadia", "Mara Lindqvist", "House heir", ["Brave", "Calm", "Just"], "A feud")
    else:
        T.start_notable(page, "Corvane Arcadia", "Julian Corvane")
    seed(page)

    # ---------- the Court tab ----------
    tabs = [t.strip().title() for t in page.locator("nav.tabs .tab").all_inner_texts()]
    check("Court" in tabs and tabs.index("Court") == tabs.index("Colony") + 1, f"Court tab right after Colony ({tabs})")
    T.tab(page, "court")
    council = page.evaluate("window.__ctx.leader.council()")
    seats = page.locator(".ct-seat:not(.vacant)")
    check(seats.count() == len(council), f"a card for every seated member ({seats.count()} of {len(council)})")
    for c in council:
        card = page.locator(f'.ct-seat[data-seat="{c["seat"]}"]')
        txt = card.inner_text()
        check(c["name"].upper() in txt.upper() and c["title"].upper() in txt.upper() and (c["manner"] or "—").upper() in txt.upper(), f"{c['seat']}: holder, seat and manner shown")
    first = page.locator(".ct-seat:not(.vacant)").first.inner_text()
    check("New this month" in first and "Too early to judge" in first, "tenure and perceived reliability (nothing checked yet)")
    check(page.locator('.ct-seat.vacant[data-seat="spymaster"]').count() == 1 and page.locator('.ct-seat.vacant[data-seat="undercurrent"]').count() == 1, "optional seats shown vacant")
    hh = page.locator(".ct-household").inner_text()
    if custom:
        sp = T.S(page, "s.people[s.leader.council.spouse].name")
        heir = T.S(page, "s.people[s.leader.council.heir].name")
        check(sp in hh and heir in hh and "SPOUSE" in hh.upper() and "HEIR" in hh.upper(), "household: spouse and heir")
    else:
        check("No spouse or children" in hh, "household: none at court for Julian")
    check("No champion named" in page.locator(".ct-champion").inner_text(), "no champion yet")
    page.screenshot(path=str(SHOTS / f"{tag}-01-court.png"), full_page=True)
    fog(page, tag + " before", False)
    T.tab(page, "court")
    small = T.small_targets(page, ".ct-screen button")
    check(not small, f"Court: 44px targets ({small[:4]})")

    # ---------- appoint through the forge ----------
    page.locator('.ct-seat[data-seat="spymaster"] .ct-appoint').click()
    expect(page.locator(".modal")).to_be_visible()
    page.locator(".modal .ct-find").click()
    T.wait_idle(page)
    expect(page.locator(".modal")).to_be_visible(timeout=8000)
    cand = T.S(page, "s.people[s.leader.court.candidates.at(-1)]")
    check(cand and cand["courtCandidate"] == "spymaster" and not cand.get("forged") and cand.get("court"), "the forge found a candidate (hidden numbers, not a Forge-tab person)")
    check(page.locator(".modal .opt.sel", has_text=cand["name"]).count() == 1, "the candidate is preselected in the appoint dialog")
    check("FORGED-SECRET" not in T.body_html(page) and "FORGED-GOAL" not in T.body_html(page), "the candidate's forged secret and goal stay hidden")
    page.screenshot(path=str(SHOTS / f"{tag}-02-appoint.png"), full_page=width < 600)
    modal_ok(page, "Appoint")
    expect(page.locator('.ct-biz li[data-type="appoint"]')).to_have_count(1)

    # ---------- dismiss, reward, investigate ----------
    faith = T.S(page, "s.people[s.leader.council.faith].name")
    liaison = T.S(page, "s.people[s.leader.council.liaison].name")
    treas = T.S(page, "s.people[s.leader.council.treasury].name")
    page.locator('.ct-seat[data-seat="faith"] .ct-dismiss').click()
    page.locator(".modal .btn.danger").click()
    page.locator('.ct-seat[data-seat="liaison"] .ct-reward').click()
    page.locator(".modal label.opt", has_text="2,000 marks").click()
    modal_ok(page, "Add to orders")
    page.locator('.ct-seat[data-seat="treasury"] .ct-investigate').click()
    page.locator(".modal label.opt", has_text="A quiet inquiry").click()
    modal_ok(page, "Add to orders")
    # a reward beyond the treasury is refused
    tre = T.S(page, "s.world.colonies[s.leader.colony].economy.treasury")
    r = page.evaluate(f"window.__ctx.court.queue({{ type: 'reward', personId: window.__ctx.state.leader.council.lifeSupport, marks: {tre + 1} }})")
    check(r.get("error") and "can't cover" in r["error"], "a reward the treasury can't cover is refused")

    # ---------- marriage and champion ----------
    page.locator(".ct-marry").click()
    page.locator(".modal label.opt").first.click()
    page.locator("#ct-pname").fill("Asha Khatri <b>x</b>")
    page.locator("#ct-house").fill("Khatri-Mansour")
    modal_ok(page, "Add to orders")
    page.locator(".ct-name-champ").click()
    opts = page.locator(".modal label.opt")
    rourke = page.locator(".modal label.opt", has_text="Tobias Rourke")
    check(rourke.count() == 1, "a canon duelist of the house is offered as champion (Tobias Rourke)")
    (rourke if rourke.count() else opts.first).click()
    modal_ok(page, "Add to orders")
    biz = page.locator(".ct-biz li")
    check(biz.count() == 6, f"six items of court business listed ({biz.count()})")
    orders = T.S(page, "s.leader.orders.map(o => o.text)")
    check(len([o for o in orders if o.startswith("Court: ")]) == 6 and any(f"dismiss {faith}" in o for o in orders) and any("2,000 marks" in o for o in orders), "each is an order line too")
    check(page.locator(".ct-biz b").count() == 0, "markup in a name stays text")
    page.screenshot(path=str(SHOTS / f"{tag}-03-business.png"), full_page=True)

    # ---------- end the month ----------
    page.evaluate("window.__courtFind = 'secret'; window.__courtFigure = true; window.__leaderNoScene = true")
    t0 = tre
    before = page.evaluate("window.__prompts.length")
    T.tab(page, "orders")
    page.locator(".ld-endmonth").click()
    T.wait_idle(page)
    new = page.evaluate(f"window.__prompts.slice({before})")
    check(len(new) == 1, f"one combined call ({len(new)})")
    names = page.locator(".ld-report .ld-rep-name").all_inner_texts()
    check(len(names) == len(set(names)) and 0 < len(names) <= len(T.S(page, "Object.keys(s.leader.council)")), f"at most one report per seated member after the month ({names})")
    rp = new[0] if new else ""
    check("HOW EACH MEMBER BENDS THEIR REPORT" in rp and f"{treas} (seat treasury," in rp and "court action [" in rp and SECRET in rp, "the call carries report bias, court business and its hidden context")
    print(f"  info  combined prompt {len(rp) / 1024:.1f} KB")
    L = T.S(page, "s.leader")
    c = L["court"]
    check(L["council"].get("spymaster") == cand["id"], "the forged candidate sits as spymaster")
    check("faith" not in L["council"], "the faith seat is vacant after the dismissal")
    hist = L["history"][-1]
    t1 = T.S(page, "s.world.colonies[s.leader.colony].economy.treasury")
    expected = t0 + hist["deltas"]["treasury"] + hist["deltas"]["net"] - 2000 - 1000
    check(t1 == expected, f"the reward (2,000) and the inquiry (1,000) came out of the treasury ({t1} == {expected})")
    check(any("3,000 marks" in n for n in hist["notes"]), "the month's notes count the court's cost")
    check(len(c["marriages"]) == 1 and c["marriages"][0]["b"]["house"] == "Khatri-Mansour", "marriage recorded")
    champ = T.S(page, "s.leader.court.champion")
    check(champ and champ["name"] == ("Tobias Rourke" if rourke.count() else champ["name"]), f"champion named ({champ and champ['name']})")
    check(not c["actions"], "all court business settled")

    # briefing: the revelation and the betrayal surface
    sec_name = page.evaluate("() => { const s = window.__ctx.state; return Object.values(s.people).find(p => p.court && p.court.loyalty < 5 || p.apparentAttitude === 'hostile')?.name || '' }")
    extra = page.locator(".ld-extra").all_inner_texts()
    check(any("COURT:" in x.upper() and SECRET in x for x in extra), "the investigation's finding is in the briefing")
    check(any("CHALLENGES YOU" in x.upper() for x in extra), f"the ripe conspiracy surfaces in the briefing as a challenge ({[x[:60] for x in extra]})")
    intel = T.S(page, f"s.intel.filter(i => i.kind === 'person' && i.text.includes('SEEDED-SECRET'))")
    check(len(intel) == 1 and intel[0]["source"] == "report", "the revelation is intel")
    check(T.S(page, f"s.people[s.leader.council.treasury].knownFacts.some(f => f.includes('SEEDED-SECRET'))"), "and a known fact about the treasurer")
    page.screenshot(path=str(SHOTS / f"{tag}-04-briefing.png"), full_page=True)

    T.tab(page, "court")
    check(page.locator('.ct-seat[data-seat="spymaster"]:not(.vacant)', has_text=cand["name"]).count() == 1, "Court: the new spymaster")
    check(page.locator('.ct-seat.vacant[data-seat="faith"]').count() == 1, "Court: the faith seat vacant")
    check("REWARDED 2,000" in page.locator('.ct-seat[data-seat="liaison"]').inner_text().upper(), "Court: the reward is shown")
    tr_card = page.locator('.ct-seat[data-seat="treasury"]').inner_text()
    check("figures was later wrong" in tr_card, f"Court: the treasurer's wrong figure is perceived ({tr_card[:200]!r})")
    check(SECRET in tr_card, "Court: the revealed secret is listed on the card")
    check("Khatri-Mansour" in page.locator(".ct-household").inner_text(), "Court: the marriage under the household")
    check(champ["name"] in page.locator(".ct-champion").inner_text(), "Court: the champion")
    check(page.locator(".ct-record").get_by_text("challenges you").count() >= 1, "Court record: the betrayal")
    duel = page.locator(".ct-duel")
    check(duel.count() == 1 and "yield" in duel.inner_text() and "allowed" in duel.inner_text(), "the challenge with its terms")
    page.screenshot(path=str(SHOTS / f"{tag}-05-court-after.png"), full_page=True)

    # ---------- the duel: a scene, then back ----------
    if custom:
        # the leader also declares a challenge, then withdraws it
        page.locator('.ct-seat[data-seat="lifeSupport"] .ct-challenge').click()
        page.locator(".modal .seg button", has_text="Death").click()
        page.locator("#ct-stakes").fill("an insult at the air plant")
        page.locator(".modal .btn.go").click()
        expect(page.locator(".ct-duel")).to_have_count(2)
        check(T.S(page, "s.leader.scenes.filter(x => x.kind === 'duel' && x.status === 'offered').length") == 2, "the leader's own challenge is an offered duel scene")
        page.locator(".ct-duel", has_text="Your challenge").locator(".ct-decline").click()
        page.locator(".modal .btn.go, .modal .btn.danger").last.click()
        expect(page.locator(".ct-duel")).to_have_count(1)
        page.locator(".ct-duel .ct-fight").click()
    else:
        page.locator(".ct-duel .ct-send").click()
    expect(page.locator(".ld-scene-banner")).to_be_visible(timeout=8000)
    T.wait_idle(page)
    sp = page.evaluate("window.__prompts.filter(p => p.includes(\"THE PLAYER'S ACTION\")).at(-1)")
    who = "fights in person" if custom else "champion"
    check("THE DUEL" in sp and "to yield" in sp and who in sp, f"the duel scene prompt carries the terms and who fights ({who})")
    page.locator("#action").fill("Steady footing; I watch for the feint")
    page.locator(".composer .send").click()
    T.wait_idle(page)
    page.screenshot(path=str(SHOTS / f"{tag}-06-duel.png"), full_page=width < 600)
    page.locator(".ld-endscene").click()
    expect(page.locator("#tab-briefing")).to_have_attribute("aria-selected", "true")
    d = T.S(page, "s.leader.court.duels.find(d => d.toward === 'leader')")
    check(d and d["status"] == "fought" and d["fighter"] == ("leader" if custom else "champion") and "feint" in d["outcome"], "the duel is settled when the scene ends")
    T.tab(page, "court")
    check(page.locator(".ct-duel").count() == 0 and page.locator(".ct-record").get_by_text("was fought").count() == 1, "Court: the duel moved to the record")

    # second month: the duel's result comes back
    before = page.evaluate("window.__prompts.length")
    T.tab(page, "orders")
    page.locator(".ld-endmonth").click()
    T.wait_idle(page)
    rp2 = page.evaluate(f"window.__prompts.slice({before})")[0]
    check("court duel [" in rp2 and "PLAYED up close" in rp2, "the fought duel feeds the next call")
    check(T.S(page, "s.leader.court.duels.some(d => /Your side won/.test(d.outcome))"), "the storyteller's verdict is recorded")

    # ---------- fog and markup ----------
    fog(page, tag + " after", True)
    check(page.evaluate("window.__f") is None and page.locator(".ct-screen b").count() == 0, "no injected markup")

    # ---------- save, reload, load ----------
    page.evaluate("window.__ctx.game.autosave()")
    page.wait_for_timeout(300)
    page.reload()
    expect(page.locator("h1.title")).to_have_text("Red Dust", timeout=15000)
    page.locator(".title-saves .slot").first.get_by_role("button", name="Load").click()
    expect(page.locator("#tab-briefing")).to_be_visible(timeout=8000)
    c2 = T.S(page, "s.leader.court")
    check(c2 and c2["champion"] and len(c2["marriages"]) == 1 and len(c2["hidden"]["plots"]) >= 0 and c2["perceived"], "the court survives the save")
    T.tab(page, "court")
    check(page.locator(".ct-seat").count() >= 5, "Court tab renders after loading")
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def run_saint(port, browser):
    print("\n== court-saint: Samuel Ashby of Bountiful ==")
    ctx, page, errors = T.setup(browser, 1400, 900)
    T.title_page(page, port)
    T.start_notable(page, "Bountiful", "Samuel Ashby")
    T.tab(page, "court")
    check("Saints refuse duels" in page.locator(".ct-champion").inner_text() and page.locator(".ct-name-champ").count() == 0, "Saints keep no champions")
    check(page.locator(".ct-challenge").first.is_disabled(), "a Saint leader can't challenge")
    page.evaluate("""() => window.__ctx.mutate(s => { const q = s.people[s.leader.council.security]; q.court = { competence: 5, loyalty: 10, ambition: 90 };
      for (const sid of ['lifeSupport','treasury','liaison','faith']) s.people[s.leader.council[sid]].court = { competence: 5, loyalty: 95, ambition: 5 };
      s.leader.court.hidden.plots.push({ id: 'p', personId: q.id, kind: 'conspire', clock: 3, max: 4, power: '', started: s.leader.month, exposed: false }); })""")
    page.evaluate("window.__leaderNoScene = true")
    T.tab(page, "orders")
    page.locator(".ld-endmonth").click()
    T.wait_idle(page)
    d = T.S(page, "s.leader.court.duels")
    check(len(d) == 1 and d[0]["status"] == "declined" and not d[0]["sceneId"], "a challenge to a Saint is declined without a scene")
    check(any("as a saint you declined" in x.lower() for x in page.locator(".ld-extra").all_inner_texts()), "the briefing tells of it")
    page.screenshot(path=str(SHOTS / "court-saint.png"), full_page=True)
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def main():
    if not (DIST / "index.html").exists():
        sys.exit("dist/index.html missing: run node tools/build.js first")
    SHOTS.mkdir(exist_ok=True)
    port = T.free_port(9440)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run(1400, 1000, port, browser, False)
            run(390, 844, port, browser, True)
            run_saint(port, browser)
            browser.close()
    finally:
        srv.terminate()
    print()
    fl = failures + T.failures
    if fl:
        print(f"{len(fl)} FAILED")
        sys.exit(1)
    print("ALL PASSED")


if __name__ == "__main__":
    main()
