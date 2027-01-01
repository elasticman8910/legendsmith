"""Reader stops, map travel and help, including arrival without entering."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
out = os.getenv("SCREEN_DIR")
reader = base + "/story/playtest"
key = "legendsmith:story:playtest"
story = json.loads(Path("tests/fixtures/story-waits.json").read_text())


def check(page, width):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(12000)
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')

    def save(key=key):
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path=""):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key, state])
        page.goto(reader + path)

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def screen(name, full=False):
        page.wait_for_timeout(450)
        print(width, name, flush=True)
        if out and width == 320 and name != "help-away":
            page.screenshot(path=f"{out}/{name}.png", full_page=full)
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        issues = page.locator("main *").evaluate_all("""els => els.filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,label') && (b.height<44 || b.width<44)) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, issues

    def paste(file):
        page.goto(reader + "/tools")
        page.locator("#story-paste").fill(json.dumps(file))
        tap("Load it")
        page.get_by_text("Loaded.", exact=False).first.wait_for()
        tap("Play from where I was")

    def win_watch():
        tap("To formation")
        tap("Start battle")
        for _ in range(9):
            page.wait_for_function("""() => [...document.querySelectorAll("button")].some(b=>
              b.textContent.trim()==='Continue' || b.textContent.trim()==='End turn' && !b.disabled)""",
                                   timeout=30000)
            if text("Continue").is_visible():
                break
            tap("End turn")
            confirm = page.get_by_role("dialog").get_by_text("End turn", exact=True)
            if confirm.is_visible():
                confirm.tap()
            page.wait_for_timeout(350)
        tap("Continue")
        page.get_by_role("heading", name="Victory", exact=True).wait_for()

    def link(label):
        page.get_by_role("link", name=label, exact=True).tap()

    def text(label):
        return page.get_by_text(label, exact=True).first

    def trip(name=None):
        if name:
            page.locator(".map-pin").filter(has_text=name).tap()
        tap("Travel there")
        tap("Travel")
        tap("Go on")
        page.locator(".location").wait_for()

    def check_card(description, shot=None):
        text(description).wait_for()
        before = save()
        page.reload()
        text(description).wait_for()
        assert save() == before
        if shot:
            screen(shot)
        link("Open the map")
        page.locator(".map-pin.waiting").wait_for()
        page.reload()
        page.locator(".map-pin.waiting").wait_for()
        assert save() == before
        page.go_back()
        text(description).wait_for()
        link("Notes")
        link("Speak")
        tap("What should I do next?")
        text(description).wait_for()
        assert page.locator(".suggestion h2").evaluate("e=>e.scrollWidth<=e.clientWidth")
        screen("storyteller" if before.get("after") else "help-away")
        page.reload()
        tap("What should I do next?")
        text(description).wait_for()
        assert save() == before
        link("Open the map")
        page.locator(".map-pin.waiting").wait_for()
        page.go_back()
        tap("What should I do next?")
        text(description).wait_for()
        link("Notes")
        link("Story")
        text(description).wait_for()
        assert save() == before

    paste(story)
    page.locator("button.dialogue").tap()
    text("Battle ahead").wait_for()
    fight = save()
    link("Camp")
    trip("The North Road")
    tap("Map")
    link("Story")
    check_card("A battle is ahead there · 1 day south", "waits")
    link("Open the map")
    trip()
    text("The story continues here").tap()
    page.locator(".skip-trigger").tap()
    page.get_by_role("group", name="Mira").get_by_text("Down", exact=True).tap()
    page.get_by_role("dialog").get_by_text("Continue story").tap()
    page.locator(".results").wait_for()
    tap("Continue story")
    check_card("The Market · 2 days north", "continues")
    assert "My light" not in page.locator("main").inner_text()
    assert "The lamp stall" not in page.locator("main").inner_text()
    pending = save()
    assert pending["after"] == "gate" and len(pending["party"]) == 3
    # Keep a local quest on the route regardless of the clock used for the board.
    pending["quests"]["board"] = [dict(quest="a-purse-in-the-mud", at="road", days=6, size=3, level=5)]
    restore(pending, "/camp?tab=map")
    trip("The North Road")
    assert save()["resting"][0]["behind"]
    tap("Map")
    tap("Quests")
    page.locator(".quest-board button").first.tap()
    page.get_by_text("Skip: done", exact=False).first.tap()
    page.locator(".results").wait_for()
    assert save()["quest_log"][-1]["before"] and save()["resting"][0]["left"] == 1
    tap("Return to Camp")
    tap("Map")
    trip()
    page.locator(".location a.site-row").wait_for()
    here = save()
    assert here["place"] == "town" and here["after"] == "gate"
    for path in ["/camp?tab=map", "/camp", "/notes", "/storyteller", "/camp?place"]:
        page.goto(reader + path)
        page.locator("main").wait_for()
        page.reload()
        page.locator("main").wait_for()
        assert save() == here
        assert "My light" not in page.locator("main").inner_text()
    text("The story continues here").tap()
    page.locator("button.dialogue").wait_for()
    assert len(save()["party"]) == 4 and "after" not in save()
    opened = save()
    page.reload()
    page.locator("button.dialogue").tap()
    text("Light the lamp").wait_for()
    assert save()["bag"] == opened["bag"]
    link("Camp")
    trip("The North Road")
    tap("Map")
    link("Story")
    page.get_by_text("A choice waits there", exact=False).wait_for()
    link("Open the map")
    trip()
    text("The story continues here").tap()
    tap("Light the lamp")
    page.locator("button.dialogue").tap()
    tap("Next chapter")
    page.get_by_text("The story continues at", exact=False).wait_for()
    assert "The watch" not in page.locator("main").inner_text()
    assert save()["after"] == "bell" and save()["recaps"][0]["finished"]
    link("Open the map")
    trip()
    text("The story continues here").tap()
    text("The watch").wait_for()
    assert not save().get("after")
    # Keep the defenders standing through an actual eight-turn victory.
    for member in fight["progress"]:
        member.update(level=30, xp=0)
    restore(fight)
    tap("Begin battle")
    win_watch()
    assert save()["after"] == "gate"
    tap("Continue story")
    text("The Market · 2 days north").wait_for()
    page.goto(base + "/story/the-pass-at-dusk")
    tap("Next")
    tap("Begin the story")
    page.locator("button.dialogue").tap()
    line = page.locator("button.dialogue").inner_text()
    link("Camp")
    page.locator(".map-pin.here").wait_for()
    assert page.locator(".map-pin").count() == 7
    page.go_back()
    assert page.locator("button.dialogue").inner_text() == line
    for _ in range(7):
        page.locator("button.dialogue").tap()
    tap("Fall back and bar the gate.")
    page.locator("button.dialogue").wait_for()
    gate = save("legendsmith:story:the-pass-at-dusk")
    assert gate["scene_id"] == "gate" and "after" not in gate and gate["trips"][-1]["story"]
    assert not errors, errors
    print(width, "passed", flush=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
    for w, h in [(320, 568), (390, 844)]:
        check(browser.new_page(viewport={"width": w, "height": h}, has_touch=True), w)
    browser.close()
