"""Phase 2 end-to-end test (Playwright, Python): a living world.

Run `node tools/build.js` first. Serves dist/ on its own free port (not Phase 1's), mocks
window.claude.use (tools/test/mock_claude.js answers world-turn prompts with schema-valid JSON),
then: new game -> skip ahead a season -> checks that one world turn ran per month crossed,
pressures moved, leaks became intel with the shared marker format, the fog filter held back
official/company/Undercurrent items from a crew hand, the storyteller got background marked as
unknown to the character, nothing hidden reached any tab, the Silence held back Earth news,
the debug view exists only with #debug, and there were no console errors. 1400px and 390px.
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
CANARIES = ["HIDDENSUM", "HIDDENMOVE", "HIDDENMOOD", "HIDDENDEMAND", "HIDDENSTATUS", "HIDDENEVENT", "INCOMING-CANARY",
            "OFFICIAL-CANARY", "UNDERCURRENT-CANARY", "COMPANY-CANARY", "earthGrip", "marsSentiment", "colonyRelations",
            "Margaret Corvane chooses", "HIDDEN-TRUE", "HIDDEN-AGENDA", "HIDDEN-SECRET"]
GROUND_KINDS = ["fleet", "convoy", "garrison", "band", "crawlerFleet", "roadTrain", "storm", "incident", "station", "tanker", "news", "rumour", "person", "colony"]
BODIES = ["Earth", "Luna", "Mars", "Phobos", "Deimos", "Ceres", "Vesta", "Scar"]

failures = []


def check(cond, msg):
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        failures.append(msg)


def free_port(start=8760):
    for p in range(start, start + 200):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


def dom_text(page):
    return page.evaluate("() => { const b = document.body.cloneNode(true); b.querySelectorAll('script').forEach(s => s.remove()); return b.outerHTML; }")


def assert_no_hidden(page, where):
    html = dom_text(page)
    leaks = [c for c in CANARIES if c in html]
    check(not leaks, f"[{where}] nothing hidden in the DOM {leaks if leaks else ''}")


def wait_idle(page, timeout=20000):
    page.wait_for_function("() => !document.querySelector('.turn.writing')", timeout=timeout)


def marker_ok(m):
    if not isinstance(m, dict):
        return False
    if m.get("view") == "ground":
        return isinstance(m.get("lon"), (int, float)) and 0 <= m["lon"] < 360 and isinstance(m.get("lat"), (int, float)) and -90 <= m["lat"] <= 90 \
            and ("radiusKm" not in m or (isinstance(m["radiusKm"], (int, float)) and m["radiusKm"] >= 0)) and set(m) <= {"view", "lon", "lat", "radiusKm"}
    if m.get("view") == "system":
        if "body" in m and m["body"] not in BODIES:
            return False
        r = m.get("route")
        if r is not None and not (r.get("from") in BODIES and r.get("to") in BODIES and len(r.get("depart", "")) == 10 and len(r.get("arrive", "")) == 10):
            return False
        return set(m) <= {"view", "body", "route"} and ("body" in m or "route" in m)
    return False


def new_game(page):
    page.get_by_role("button", name="Begin a new life").click()
    page.locator(".field input[type=text]").fill("World Tester")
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


def run(width, height, port, browser, full):
    tag = f"p2-{width}"
    print(f"\n== viewport {width}x{height} ==")
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
    ctx.add_init_script(MOCK)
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
    new_game(page)

    w0 = page.evaluate("JSON.parse(JSON.stringify(window.__ctx.state.world))")
    check(len(w0.get("powers", {})) >= 25 and len(w0.get("colonies", {})) == 10 and w0.get("turns") == 0, "world seeded at game start (powers, colonies, no turns yet)")
    check(w0["powers"]["corvane"]["goals"] and any("Phlegra" in g for g in w0["powers"]["corvane"]["goals"]), "Corvane's goals come from canon")
    check(page.locator("#tab-world-debug").count() == 0, "no debug tab without #debug")
    assert_no_hidden(page, "story after opening")

    # ---------- skip ahead a season ----------
    page.evaluate("() => { window.__times = []; window.__ctx.hooks.on('time:advanced', p => window.__times.push(p)); }")
    n_prompts0 = page.evaluate("window.__prompts.filter(p => p.includes('YOU ARE THE WORLD ENGINE')).length")
    page.get_by_role("button", name="Season").click()
    wait_idle(page, 30000)
    page.wait_for_timeout(300)
    months = page.evaluate("window.__times.flatMap(t => t.months)")
    w1 = page.evaluate("JSON.parse(JSON.stringify(window.__ctx.state.world))")
    n_world = page.evaluate("window.__prompts.filter(p => p.includes('YOU ARE THE WORLD ENGINE')).length") - n_prompts0
    check(len(months) >= 2, f"a season crosses {len(months)} month boundaries {months}")
    check(n_world == len(months) and w1["turns"] == len(months), f"one world turn per month (calls {n_world}, turns {w1['turns']}, months {len(months)})")
    check([h["key"] for h in w1["history"]] == months and all(h["source"] == "model" for h in w1["history"]), "world history lists each month, from the model")
    sims = page.evaluate("window.__prompts.filter(p => p.includes('YOU ARE THE WORLD ENGINE')).map(p => /SIMULATE MONTH: (\\d{4}-\\d{2})/.exec(p)[1])")
    check(sims[-len(months):] == [page.evaluate(f"(() => {{ const d = new Date(Date.UTC(+'{m[:4]}', +'{m[5:]}' - 2, 1)); return d.toISOString().slice(0,7); }})()") for m in months], f"each call simulates the month that just ended {sims}")
    check(w1["pressures"] != w0["pressures"], "pressures changed")
    check(w1["pressures"]["earthGrip"]["Corvane Arcadia"] == w0["pressures"]["earthGrip"]["Corvane Arcadia"] + 2 * len(months) or w1["pressures"]["earthGrip"]["Corvane Arcadia"] != w0["pressures"]["earthGrip"]["Corvane Arcadia"], "Corvane Arcadia's Earth grip moved")
    check(w1["powers"]["corvane"]["lastMoves"] and len(w1["orders"]) >= 1, "power moves recorded; Earth moves became orders in transit")
    check(w1["entities"]["band-ash"]["pos"] != w0["entities"]["band-ash"]["pos"], "the Ash band moved")

    intel = page.evaluate("window.__ctx.state.intel")
    texts = [i["text"] for i in intel]
    check(any("Shift talk" in t for t in texts), "local shift gossip reached the crew hand")
    gossip = [i for i in intel if "Shift talk" in i["text"]]
    check(all(i["source"] == "rumour" and i["reliability"] <= 0.6 for i in gossip), "gossip arrives as rumour with low reliability")
    check(any("Colony feed" in t for t in texts), "public colony news reached the player")
    check(any(t.startswith("Earth news (") for t in texts), "Earth news arrived (outside the Silence)")
    check(not any(c in json.dumps(intel) for c in ["OFFICIAL-CANARY", "UNDERCURRENT-CANARY", "COMPANY-CANARY"]), "official, Undercurrent and company items did not reach a crew hand")
    check(not any(c in json.dumps(w1["pending"]) for c in ["OFFICIAL-CANARY", "UNDERCURRENT-CANARY", "COMPANY-CANARY"]), "...nor are they queued for later")
    world_items = [i for i in intel if i.get("marker")]
    check(len(world_items) >= 3, f"{len(world_items)} intel items carry markers")
    bad = [i["marker"] for i in world_items if not marker_ok(i["marker"])]
    check(not bad, f"every marker uses the shared format {bad[:2] if bad else ''}")
    check(all(i["kind"] in GROUND_KINDS for i in intel if "Shift talk" in i["text"] or "Colony feed" in i["text"] or i["text"].startswith("Earth news")), "intel kinds come from the shared list")
    earth = [i for i in intel if i["text"].startswith("Earth news")]
    check(all(i["marker"]["view"] == "system" and i["marker"]["body"] == "Earth" for i in earth), "Earth news has a system marker on Earth")
    feed = [i for i in intel if "Colony feed" in i["text"]]
    check(all(i["marker"]["view"] == "ground" and abs(i["marker"]["lon"] - 163) < 3 for i in feed), "Phlegra news is marked at Phlegra")
    convoy = [i for i in intel if i["kind"] == "convoy"]
    check(convoy and convoy[0]["marker"]["view"] == "system" and convoy[0]["marker"]["route"]["from"] == "Luna", "convoy departure arrives as news with a Luna->Mars route marker")
    check(all(i["asOf"] < page.evaluate("window.__ctx.state.time") for i in world_items), "intel is dated when it happened (asOf in the past)")

    # ---------- storyteller integration ----------
    page.locator("#action").fill("I keep my head down and work the shift")
    page.get_by_role("button", name="Send").click()
    wait_idle(page)
    last = page.evaluate("window.__prompts.filter(p => p.includes('THE PLAYER\\'S ACTION')).at(-1)")
    check("BACKGROUND THE CHARACTER DOES NOT KNOW" in last and "INCOMING-CANARY" in last, "storyteller gets incoming situations, marked as background")
    check(not any(c in last for c in ["HIDDENMOVE", "HIDDENSUM", "earthGrip", "OFFICIAL-CANARY", "COMPANY-CANARY"]), "storyteller prompt carries no hidden moves, numbers or unrouted leaks")
    page.locator("#action").fill("I organise a slowdown on the crawler and start a petition")
    page.get_by_role("button", name="Send").click()
    wait_idle(page)
    fx = page.evaluate("window.__ctx.state.world.playerEffects")
    check(any("labour" in f["text"] or "slowdown" in f["text"] for f in fx), "player's labour action recorded as a world effect")

    for name in ["Story", "Character", "People", "Journal", "Saves"]:
        page.get_by_role("tab", name=name).click()
        page.wait_for_timeout(120)
        assert_no_hidden(page, name)
    page.screenshot(path=str(SHOTS / f"{tag}-after-season.png"), full_page=True)

    if full:
        # ---------- the Silence blocks Earth news ----------
        sil = page.evaluate("window.__ctx.rules.calendar.nextSilence('2111-01-01')")
        start = sil["starts"]
        key = start[:7]
        res = page.evaluate(f"""async () => {{
            const ctx = window.__ctx;
            const pm = (k) => {{ const d = new Date(Date.UTC(+k.slice(0,4), +k.slice(5,7) - 2, 1)); return d.toISOString().slice(0,7); }};
            ctx.mutate(s => {{ s.time = '{start}'.slice(0,8) + String(+'{start}'.slice(8,10) + 2).padStart(2,'0') + 'T08:00Z'; s.world.lastTurn = pm('{key}'); s.world.pending = []; }});
            const r = await ctx.world.runMonth('{key}');
            ctx.world.deliver();
            return {{ r, pending: ctx.state.world.pending, intel: ctx.state.intel.filter(i => i.text.startsWith('Earth news (' + pm('{key}'))), time: ctx.state.time }};
        }}""")
        check(res["r"] is not None, f"world turn ran for {key} inside the Silence ({res['time']})")
        check(not res["intel"], "no Earth news delivered during the Silence")
        held = [p for p in res["pending"] if p.get("earth") and p["text"].startswith("Earth news")]
        check(all(not (sil["starts"] <= p["deliverAt"][:10] <= sil["ends"]) for p in res["pending"] if p.get("earth")), f"no Earth news scheduled to arrive inside the Silence {[p['deliverAt'] for p in res['pending'] if p.get('earth')]} vs {sil['starts']}..{sil['ends']}")
        after = page.evaluate(f"""() => {{ const ctx = window.__ctx; ctx.mutate(s => {{ s.time = '{sil['ends']}'.slice(0,8) + String(+'{sil['ends']}'.slice(8,10) + 2).padStart(2,'0') + 'T08:00Z'; }}); ctx.world.deliver(); return ctx.state.intel.filter(i => i.text.startsWith('Earth news') && i.source === 'news').map(i => i.asOf); }}""")
        check(any(a.startswith(res["r"]["month"]) for a in after), "after the Silence the held Earth news arrives, dated when it happened")

        # ---------- storyteller unavailable: deterministic drift keeps the world moving ----------
        d = page.evaluate("""async () => {
            const ctx = window.__ctx; const before = JSON.stringify(ctx.state.world.pressures);
            const t = ctx.state.time; const d = new Date(Date.UTC(+t.slice(0,4), +t.slice(5,7), 1)).toISOString().slice(0,7);
            const n = window.__prompts.length;
            const r = await ctx.world.runMonth(d, { useModel: false });
            return { r, calls: window.__prompts.length - n, changed: JSON.stringify(ctx.state.world.pressures) !== before, last: ctx.state.world.history.at(-1).source };
        }""")
        check(d["r"] and d["calls"] == 0 and d["last"] == "drift" and d["changed"], "without the storyteller a drift turn runs (no calls) and pressures still move")

        # ---------- debug view only with #debug ----------
        page.evaluate("location.hash = 'debug'")
        page.get_by_role("tab", name="Journal").click()
        expect(page.locator("#tab-world-debug")).to_have_count(1)
        page.locator("#tab-world-debug").click()
        expect(page.locator("main.panel h2")).to_contain_text("SPOILERS")
        page.evaluate("location.hash = ''")
        page.get_by_role("tab", name="Journal").click()
        check(page.locator("#tab-world-debug").count() == 0, "debug tab gone again without #debug")
        assert_no_hidden(page, "after debug view closed")

        # ---------- old save without a world gets one on load ----------
        page.get_by_role("tab", name="Saves").click()
        page.get_by_role("button", name="Import").click()
        save = page.evaluate("(() => { const s = JSON.parse(JSON.stringify(window.__ctx.state)); s.id = 'goldsave'; s.world = {pressures:{earthGrip:{},marsSentiment:0,colonyRelations:{}},colonies:{},powers:{},clocks:[],entities:{},events:[]}; return s; })()")
        page.locator(".modal textarea").fill(json.dumps(save))
        page.locator(".modal").get_by_role("button", name="Import").click()
        page.wait_for_timeout(400)
        check(page.evaluate("Object.keys(window.__ctx.state.world.powers).length") >= 25, "an old save with an empty world is seeded on load")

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
            run(1400, 900, port, browser, True)
            run(390, 844, port, browser, False)
            browser.close()
    finally:
        srv.terminate()
    print(f"\n{'FAILED: ' + str(len(failures)) if failures else 'ALL PASSED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
