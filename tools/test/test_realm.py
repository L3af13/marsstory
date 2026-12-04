"""Leader mode L3 (territory and relations): end-to-end test (Playwright, Python, mocked capabilities).

Run `node tools/build.js` first. At 1400px (Julian Corvane, Corvane Arcadia) and 390px (Zhao Ming, Utopia):
- Mars tab: the Realm layer shades the leader's own districts by stage and other powers' public holdings;
  contested and lawless ground hatched; the Realm chip replaces the atlas holdings.
- District card: stage, holder, claimants, registry; Survey/Claim/Outpost/Road/Contest buttons add orders
  (disabled with a reason when they can't be given); the pending order is outlined on the map.
- End month: survey applied; a far-away claim rejected by the game even when the storyteller says done; a
  champion duel offered as a scene and settled the next month; another power's registry claim appears on the
  map and as a registry notice.
- Relations tab: every power with the attitude as the envoys read it (a word and a 5-step bar); propose a
  treaty -> mocked acceptance recorded; break it -> legitimacy and renown fall.
- A quota letter to Earth written in the Silence waits it out and the answer takes months.
- FOG: true attitudes, powers' goals, other powers' secret surveys and plans never reach the DOM.
- No console errors; 44px targets. Screenshots: tools/test/shots/realm-*.png
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_leader as T  # noqa: E402  (setup, title page, start, canaries, fog check)

SHOTS = T.SHOTS
H = T.H
failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


S, tab, wait_idle = T.S, T.tab, T.wait_idle
FAR = "10"  # Noachis Terra: half a planet from either colony


def click_district(page, did):
    """Click a district on the chart where nothing else sits on top of it."""
    pt = page.evaluate("""(id) => {
      const p = document.querySelector(`.gm-dist path[data-i="${id}"]`); if (!p) return null;
      const svg = p.ownerSVGElement, m = svg.getScreenCTM(), b = p.getBBox(), q = svg.createSVGPoint();
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        q.x = b.x + b.width * i / 12; q.y = b.y + b.height * j / 12;
        if (!p.isPointInFill(q)) continue;
        const s = q.matrixTransform(m);
        const st = document.querySelector('.gm-stage').getBoundingClientRect();
        if (s.x < st.left + 4 || s.x > st.right - 4 || s.y < st.top + 4 || s.y > st.bottom - 4) continue;
        if (document.elementFromPoint(s.x, s.y) === p) return [s.x, s.y];
      }
      return null; }""", did)
    if not pt:
        return False
    page.mouse.click(pt[0], pt[1])
    page.wait_for_timeout(150)
    return True


def zoom_to(page, did, w=40):
    # centre the chart on a district by zooming at its centre (test helper: wheel over it)
    page.locator('.map-btn[aria-label="Whole planet"]').click()
    page.wait_for_timeout(150)
    page.evaluate("""([id]) => { const p = document.querySelector(`.gm-dist path[data-i="${id}"]`); p.scrollIntoView({block: 'center'}); }""", [did])
    box = page.evaluate("""(id) => { const r = document.querySelector(`.gm-dist path[data-i="${id}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }""", did)
    page.mouse.move(box[0], box[1])
    for _ in range(4):
        page.mouse.wheel(0, -300)
        page.wait_for_timeout(60)
    page.wait_for_timeout(250)


def realm_paths(page, kind=None, did=None):
    sel = ".gm-ov-realm [data-realm" + (f'="{kind}"' if kind else "") + "]" + (f'[data-d="{did}"]' if did else "")
    return page.locator(sel).count()


def card_btn(page, label):
    return page.locator(".rl-card .rl-act", has=page.locator("button", has_text=label)).locator("button")


def end_month(page):
    tab(page, "orders")
    page.locator(".ld-endmonth").click()
    wait_idle(page)


def run(width, height, port, browser, colony, leader, own, own_near, other, other_near):
    tag = f"realm-{width}"
    print(f"\n== {tag}: {leader} of {colony} ==")
    ctx, page, errors = T.setup(browser, width, height)
    T.title_page(page, port)
    T.start_notable(page, colony, leader)
    T.seed_canaries(page)
    # hidden realm canaries: another power's secret survey and plan, true attitudes, a planned claim
    page.evaluate(f"""() => window.__ctx.mutate(s => {{
      const d = s.world.districts;
      d['{FAR}'] = {{ holder: null, stage: null, claimants: [], since: '', contested: false, registry: '', log: [], surveys: ['{other}'], planned: ['{other}'] }};
      d['{other_near}'] = {{ holder: null, stage: null, claimants: [], since: '', contested: false, registry: '', log: [], surveys: ['{other}', '{H}-surveyor'], planned: ['{H}-planner'] }};
      for (const row of Object.values(s.world.attitudes)) for (const k of Object.keys(row)) row[k] = 77;
      for (const p of Object.values(s.world.powers)) p.goals = p.goals.map(g => g + ' {H}-goal');
    }})""")
    check(S(page, "Object.keys(s.world.districts).length") >= 15 and S(page, "s.world.districts['57'].contested"), "districts seeded from the canon holdings (Phlegra contested)")
    check(S(page, "Object.keys(s.leader.relations).length") >= 25, "relations for every other power")

    # ---------- the Realm layer ----------
    tab(page, "map")
    page.wait_for_selector(".gm-ov-realm path", timeout=10000)
    page.wait_for_timeout(300)
    check(page.locator(".map-chip-ov", has_text="Realm").get_attribute("aria-pressed") == "true", "Realm layer chip, on")
    check(page.locator(".gm-hold").evaluate("g => g.style.display") == "none", "the Realm replaces the atlas holdings layer")
    check(realm_paths(page, "own-settled") >= 1 and realm_paths(page, "own-held") >= 1, "own districts shaded by stage (settled, held)")
    check(realm_paths(page, "own-claimant", "57") == 1, "own contested claim on Phlegra drawn as a claim")
    check(realm_paths(page, "other-settled") >= 6, f"other powers' public holdings drawn ({realm_paths(page, 'other-settled')})")
    check(realm_paths(page, "contested", "57") == 1 and realm_paths(page, "contested", "82") == 1 and realm_paths(page, "lawless", "187") == 1, "contested Phlegra and Deuteronilus hatched, Medusae lawless")
    check(realm_paths(page, None, FAR) == 0 and realm_paths(page, None, other_near) == 0, "another power's secret survey and plan are not on the chart")
    page.screenshot(path=str(SHOTS / f"{tag}-01-map.png"), full_page=width < 600)

    # ---------- the district card ----------
    zoom_to(page, own_near)
    check(click_district(page, own_near), "district clicked")
    expect(page.locator(".rl-card")).to_be_visible()
    check(page.locator(".rl-card .rl-stage").inner_text() == "No claim of yours", "card: your standing")
    check(card_btn(page, "Survey").is_enabled() and card_btn(page, "Claim").is_disabled() and "survey it first" in page.locator(".rl-act[data-act=claim]").inner_text(), "card: Survey offered; Claim disabled with a reason")
    check(card_btn(page, "Outpost").is_disabled() and card_btn(page, "Contest").is_disabled(), "card: Outpost and Contest disabled on open ground")
    small = T.small_targets(page, ".rl-card button, .rl-card select")
    check(not small, f"card: 44px targets ({small})")
    card_btn(page, "Survey").click()
    page.wait_for_timeout(200)
    orders = S(page, "s.leader.orders")
    check(any(o.get("decree") == f"realm:survey:{own_near}" for o in orders), "Survey button added a structured order")
    check(realm_paths(page, "pending", own_near) == 1, "the pending order is outlined on the chart")
    check(card_btn(page, "Survey").is_disabled() and "already ordered" in page.locator(".rl-act[data-act=survey]").inner_text(), "the card knows it's ordered")
    page.screenshot(path=str(SHOTS / f"{tag}-02-card.png"), full_page=width < 600)
    # Phlegra: contest by champion duel
    page.locator(".map-close").click()
    zoom_to(page, "57")
    check(click_district(page, "57"), "Phlegra clicked")
    expect(page.locator(".rl-card")).to_be_visible()
    check("compact" not in page.locator(".rl-card").inner_text() and ("Continental Compact" in page.locator(".rl-card").inner_text() or "House Corvane" in page.locator(".rl-card").inner_text()), "card: claimants by name")
    page.locator(".rl-act[data-act=contest] select").select_option("duel")
    page.wait_for_timeout(100)
    card_btn(page, "Contest").click()
    page.wait_for_timeout(150)
    check(any(o.get("decree") == "realm:contest:57:duel" for o in S(page, "s.leader.orders")), "Contest by duel added")
    # a far-away claim given anyway (the UI wouldn't offer it): the month must reject it
    page.evaluate(f"window.__ctx.leader.addOrder('File a claim on Noachis Terra', {{from: 'decree', decree: 'realm:claim:{FAR}:accord'}})")
    page.evaluate(f"window.__realmWorld = [{{district: '#{other_near}', power: '{other}', action: 'claim', registry: 'accord'}}]")

    # ---------- relations: an envoy and a treaty ----------
    tab(page, "relations")
    rows = page.locator(".rl-pw")
    check(rows.count() >= 25, f"Relations lists the powers ({rows.count()})")
    check(page.locator(".rl-gh").all_inner_texts()[0].upper() == "YOUR BACKER", "the backer listed first")
    words = [w.split(" · ")[0] for w in page.locator(".rl-pw-meta").all_inner_texts()]
    check(all(w in ("hostile", "cold", "wary", "friendly", "warm") for w in words), "each power shows its read attitude as a word")
    check(page.locator(".rl-pw .rl-bar").first.locator("i").count() == 5, "and a rough 5-step bar")
    page.locator(".rl-pw[data-power=accord]").click()
    page.wait_for_timeout(100)
    expect(page.locator(".rl-detail .rl-name")).to_have_text("Accord state colony (Chryse)")
    page.locator("#rl-action").select_option("envoy")
    page.wait_for_timeout(80)
    page.locator("#rl-add").click()
    page.locator("#rl-action").select_option("treaty")
    page.wait_for_timeout(80)
    page.locator("#rl-type").select_option("trade")
    page.wait_for_timeout(80)
    page.locator("#rl-terms").fill("ice from the glaciers for parts from Chryse")
    page.locator("#rl-add").click()
    page.wait_for_timeout(150)
    decs = [o.get("decree", "") for o in S(page, "s.leader.orders")]
    check(any(d.startswith("realm:envoy:accord:") for d in decs) and "realm:treaty:accord:trade" in decs, "envoy and treaty orders added from Relations")
    check("ice from the glaciers" in [o for o in S(page, "s.leader.orders") if o.get("decree") == "realm:treaty:accord:trade"][0]["text"], "treaty terms in the order line")
    small = T.small_targets(page, ".rl-screen button, .rl-screen select, .rl-screen input")
    check(not small, f"Relations: 44px targets ({small})")
    page.screenshot(path=str(SHOTS / f"{tag}-03-relations.png"), full_page=True)

    # ---------- end the month ----------
    l0 = S(page, "({...s.leader.legitimacy})")
    before = page.evaluate("window.__prompts.length")
    end_month(page)
    new = page.evaluate(f"window.__prompts.slice({before})")
    check(len(new) == 1 and "THE LEADER'S REALM" in new[0] and "REALM ORDER" in new[0], "one combined call carrying the realm and its orders")
    check(f"NOT POSSIBLE" in new[0], "the far claim is flagged to the storyteller")
    d = S(page, f"s.world.districts['{own_near}']")
    check(d and own in d["surveys"], "survey applied")
    check(S(page, f"s.world.districts['{FAR}'].holder") is None and own not in (S(page, f"s.world.districts['{FAR}'].claimants") or []), "far-away claim rejected: nothing changed")
    notes = " ".join(S(page, "s.leader.history.at(-1).notes"))
    check("out of reach" in notes, "the rejection is noted in the month's reckoning")
    check(page.locator(".ld-last .ld-notes", has_text="out of reach").count() == 1, "and shown on the Briefing")
    check(S(page, "s.leader.scenes.some(x => x.kind === 'duel' && /Champion duel/.test(x.title) && x.status === 'offered')"), "the champion duel is offered as a scene")
    check(S(page, f"s.world.districts['{other_near}'].holder") == other, "another power's world-turn claim applied")
    check(S(page, f"s.intel.some(i => /Registry notice/.test(i.text))"), "its registry notice became intel")
    rel = S(page, "s.leader.relations.accord")
    check(any(t["type"] == "trade" and t["status"] == "active" for t in rel["treaties"]) and rel["envoy"], "treaty accepted (mocked) and recorded; envoy posted")
    tab(page, "map")
    page.wait_for_timeout(300)
    check(realm_paths(page, "other-claimed", other_near) == 1, "the other power's new claim appears publicly on the chart")
    check(realm_paths(page, "own-surveyed", own_near) == 1, "own survey shown as surveyed")
    page.locator(".map-close").click() if page.locator(".map-close").is_visible() else None
    zoom_to(page, own_near)
    click_district(page, own_near)
    check(card_btn(page, "Claim").is_enabled(), "Claim now offered on surveyed ground")
    card_btn(page, "Claim").click()
    page.wait_for_timeout(150)

    # ---------- break the treaty ----------
    tab(page, "relations")
    page.locator(".rl-pw[data-power=accord]").click()
    page.wait_for_timeout(100)
    check(page.locator(".rl-treaty[data-status=active]").count() == 1 and "REALM-REASON" in page.locator(".rl-detail").inner_text(), "Relations shows the active treaty and the envoy's report")
    page.locator(".rl-break").click()
    page.wait_for_timeout(150)
    renown0 = S(page, "s.player.stats.renown")
    page.evaluate("window.__leaderNoScene = true")
    end_month(page)
    l2 = S(page, "({...s.leader.legitimacy})")
    lh = S(page, "s.leader.history.at(-1).legitimacy")  # after the month's own changes, before the broken word
    check(l2["people"] == max(0, lh["people"] - 3) and l2["backer"] == max(0, lh["backer"] - 3), f"breaking the treaty cost legitimacy ({lh} -> {l2})")
    check(S(page, "s.player.stats.renown") == renown0 - 5, "and renown")
    check(any(t["status"] == "broken" for t in S(page, "s.leader.relations.accord.treaties")), "the treaty is broken")
    check(S(page, f"s.world.districts['{own_near}'].holder") == own and S(page, f"s.world.districts['{own_near}'].stage") == "claimed", "the claim was filed")
    check(S(page, "s.world.districts['57'].holder") == own, "the duel was settled the next month: Phlegra is yours")

    # ---------- the quota letter and the Silence ----------
    page.evaluate("() => window.__ctx.mutate(s => { s.time = '2111-07-01T08:00Z'; s.leader.month = '2111-07'; s.leader.pendingLetters = []; })")
    tab(page, "relations")
    bid = S(page, "s.leader.backer.id")
    page.locator(f".rl-pw[data-power={bid}]").click()
    page.wait_for_timeout(100)
    page.locator("#rl-action").select_option("quota")
    page.wait_for_timeout(80)
    page.locator("#rl-add").click()
    page.wait_for_timeout(100)
    end_month(page)
    ob = S(page, "s.leader.realm.outbox.at(-1)")
    check(ob and ob["sent"] == "2111-07-22" and "Silence" in ob["held"], f"the quota letter waited out the Silence (sent {ob and ob['sent']})")
    tab(page, "relations")
    page.locator(f".rl-pw[data-power={bid}]").click()
    page.wait_for_timeout(100)
    check(page.locator(".rl-outbox .rl-letter").count() == 1 and "held by the Silence" in page.locator(".rl-outbox").inner_text(), "the letter shown with its delay")
    page.screenshot(path=str(SHOTS / f"{tag}-04-relations-letter.png"), full_page=True)
    end_month(page)  # August: no answer yet
    check(not S(page, "s.leader.letters.some(l => /EARTH-REPLY/.test(l.text))"), "no answer a month later")
    q0 = S(page, "s.world.colonies[s.leader.colony].economy.quota")
    end_month(page)  # September: Earth answers; the reply arrives at the end of the month
    got = S(page, "s.leader.letters.find(l => /EARTH-REPLY/.test(l.text))")
    check(got and got["arrived"] >= "2111-09-29", f"Earth's answer arrived months later ({got and got['arrived']})")

    # ---------- fog ----------
    tab(page, "map")
    page.wait_for_timeout(300)
    html = T.body_html(page)
    for t in ["relations", "map", "briefing", "orders", "colony"]:
        tab(page, t)
        page.wait_for_timeout(250 if t == "map" else 80)
        html = T.body_html(page)
        bad = [w for w in (H, "REALM-OUTCOME-", "true 77", "77/100", "HIDDENMOVE") if w in html]
        if t == "relations":
            bad += re.findall(r"\btrue attitude\b|\b77\b", page.locator(".rl-screen").inner_text())
        check(not bad, f"fog: nothing hidden in the {t} tab ({bad})")
    T.fog_check(page, tag)
    page.screenshot(path=str(SHOTS / f"{tag}-05-relations-end.png"), full_page=True)
    errs = [e for e in errors if "favicon" not in e]
    check(not errs, f"no console errors ({errs[:3]})")
    ctx.close()


def main():
    SHOTS.mkdir(exist_ok=True)
    port = T.free_port(9560)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(T.DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run(1400, 1000, port, browser, "Corvane Arcadia", "Julian Corvane", "corvane", "269", "compact", "18")
            run(390, 844, port, browser, "Utopia settlements", "Zhao Ming", "compact", "261", "corvane", "269")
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
