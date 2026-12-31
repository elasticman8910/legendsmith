"""Production phone checks. MAIN_SAVE optionally supplies a 1.9 hold_victory save."""
from copy import deepcopy
import json
import os
import re
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
folder = os.getenv("SCREEN_DIR")
pool = json.loads(Path("data/quests.json").read_text())


def check(page, story):
    width = page.viewport_size["width"]
    print(width, story, flush=True)
    page.set_default_timeout(20000)
    page.on("pageerror", lambda e: print(e))
    reader = base + "/story/" + story
    key = "legendsmith:story:" + story
    board = reader + "/camp?tab=quests"

    def saved():
        return page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)

    def capture(name):
        page.wait_for_timeout(160)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        issues = page.evaluate("""() => [...document.querySelectorAll('main *')].filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button') && b.height<44) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        if issues:
            raise AssertionError((name, issues))
        if width == 320 and story != "playtest" and folder:
            page.screenshot(path=f"{folder}/{name}.png")

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    if story == "playtest":
        pack = json.loads(Path("data/stories/the_pass_at_dusk.json").read_text())
        page.goto(reader + "/tools")
        page.locator("#story-paste").fill(json.dumps(pack))
        with page.expect_response(re.compile("/api/playtest")) as response:
            tap("Load it")
        assert response.value.ok, response.value.text()
        tap("Play from where I was")
    else:
        page.goto(reader)
        tap("Next")
        page.get_by_text("Easy", exact=True).tap()
        tap("Begin the story")
    page.locator(".camp-link").tap()
    tap("Quests")
    expect(page.locator(".quest-board")).to_have_text("No word has reached you yet.")
    capture("empty")
    page.locator("header a").tap()
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    tap("Skip battle TEST")
    tap("Won")
    tap("Continue story")
    expect(page.locator(".results h1")).to_have_text("Victory")
    expect(page.locator(".results")).not_to_contain_text("Fallen")
    tap("See level-ups")
    expect(page.locator(".changes")).to_be_visible()
    page.reload()
    page.locator(".camp-link").tap()
    tap("Quests")
    expect(page.locator(".quest-board button")).to_have_count(5)
    first = saved()
    page.reload()
    expect(page.locator(".quest-board button")).to_have_count(5)
    assert first == saved()
    if story != "playtest" and os.getenv("MAIN_SAVE"):
        legacy = json.loads(Path(os.environ["MAIN_SAVE"]).read_text())
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key,legacy])
        page.reload()
        expect(page.locator(".quest-board button")).to_have_count(5)
        assert saved()["battles"] == legacy["battles"]

    def seed(indices, mode="easy", level=6):
        state = deepcopy(first)
        state["mode"] = mode
        state["quests"]["board"] = [dict(quest=pool[i]["id"], size=min(4,pool[i]["max"]),
            days=[4,3,5,1,3][n], level=level) for n,i in enumerate(indices)]
        page.evaluate("""([k,s])=>{ localStorage.setItem(k,JSON.stringify(s))
            localStorage.setItem('legendsmith:motion','off') }""", [key,state])
        page.goto(board)
        page.reload()
        expect(page.locator(".quest-board button").first).to_contain_text(pool[indices[0]]["fight"]["title"])

    def open_card(i):
        page.locator(".quest-board button").filter(has_text=pool[i]["fight"]["title"]).tap()
        expect(page.locator(".notice")).to_be_visible()

    def prepare():
        page.get_by_role("link", name="Choose party").tap()
        expect(page.locator(".prepare")).to_be_visible()

    seed([1,30,0,20,23])
    expect(page.locator(".difficulty.even").first).to_have_css("color", "rgb(244, 212, 141)")
    capture("board")
    for i in [1,20,23,30]:
        open_card(i)
        capture(pool[i]["kind"])
        tap("Leave it")
    open_card(30)
    page.reload()
    prepare()
    expect(page.locator(".prepare")).to_contain_text("Joining you: Nella")
    page.reload()
    page.get_by_role("checkbox").first.tap()
    expect(page.get_by_role("checkbox").first).to_have_attribute("aria-checked","false")
    capture("prepare")
    page.get_by_role("link",name="Back").tap()
    expect(page.locator(".notice")).to_contain_text("Nella")
    tap("TEST Skip: done")
    expect(page.locator(".results")).to_contain_text("Found")
    expect(page.locator(".results h1")).to_have_text("Victory")
    capture("found")
    page.reload()
    expect(page.locator(".quest-board")).to_be_visible()
    assert saved()["day"] == 2
    open_card(0)
    prepare()
    expect(page.locator(".prepare")).to_contain_text("Pounce")
    capture("wolves")
    page.go_back()
    expect(page.locator(".notice")).to_be_visible()
    tap("TEST Skip: failed")
    tap("Return to Camp")
    expect(page.locator(".quest-board")).to_be_visible()
    assert saved()["day"] == 3
    seed([9,36], "standard", 10)
    open_card(9)
    expect(page.locator(".notice")).to_contain_text("Bring down the beast")
    capture("great-hunt")
    tap("TEST Skip: failed")
    expect(page.locator(".quest-board")).to_be_visible()
    assert saved()["day"] == 2
    calls = []
    def observe(route):
        if route.request.method != "POST":
            return route.continue_()
        response = route.fetch()
        calls.append(response.text())
        route.fulfill(response=response)
    page.route("**/quest?*", observe)
    open_card(36)
    capture("ambush")
    prepare()
    expect(page.locator(".prepare")).to_contain_text("You cannot see the enemy.")
    assert "Footpad" not in page.content()
    tap("To formation")
    expect(page.locator("canvas")).to_be_visible()
    assert "Footpad" not in page.content()
    assert calls and all("Footpad" not in call for call in calls)
    tap("Start battle")
    page.locator("button").filter(has_text="Reach").first.wait_for()
    assert "Footpad" in calls[-1]
    page.unroute("**/quest?*",observe)
    page.reload()
    expect(page.locator(".prepare")).to_be_visible()
    assert saved()["day"] == 2
    for mode, hero in [("easy",True), ("easy",False), ("standard",False), ("standard",True)]:
        print("fight",mode,hero)
        seed([22], mode, 40)
        open_card(22)
        prepare()
        checks = page.get_by_role("checkbox")
        keep = [0] if hero else [1, 2, 3]
        for i in range(4):
            if i not in keep:
                checks.nth(i).tap()
        tap("To formation")
        tap("Start battle")
        for _ in range(15):
            page.wait_for_function("""() => [...document.querySelectorAll("button")].some(b=>
              b.textContent.trim()==='Return to Camp' || b.textContent.trim()==='End turn' && !b.disabled)""")
            if page.get_by_text("Return to Camp", exact=True).is_visible():
                break
            page.get_by_role("button",name="End turn", exact=True).last.tap()
            confirm = page.get_by_role("dialog").get_by_text("End turn", exact=True)
            if confirm.is_visible():
                confirm.tap()
            page.wait_for_timeout(300)
        expect(page.get_by_text("Try again",exact=True)).to_be_visible()
        reset = mode == "standard" and hero
        if reset:
            expect(page.locator(".game-over h2")).to_have_text("Defeat")
            expect(page.locator(".game-over p")).to_have_text("You have fallen.")
            capture("game-over")
        tap("Return to Camp")
        if not reset:
            expect(page.locator(".results h1")).to_have_text("Defeat")
            fallen = page.locator(".results section").filter(has_text="Fallen")
            if mode == "standard":
                expect(fallen.locator(".paid > div > b")).to_have_text(["Ser Aldric", "Mira", "Tobin"])
                expect(fallen.locator(".mini")).to_have_count(3)
                capture("fallen")
            else:
                expect(fallen).to_have_count(0)
            tap("Return to Camp")
        expect(page.locator(".quest-board")).to_be_visible()
        assert saved()["day"] == 2


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for w,h in [(320,568),(390,844)]:
            for slug in ["the-pass-at-dusk","playtest"]:
                page = browser.new_page(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True)
                try:
                    check(page,slug)
                except Exception:
                    print(page.url,page.locator("body").inner_text()[:600])
                    raise
                page.close()
