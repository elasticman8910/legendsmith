"""Two phone sizes, with a deterministic board for the travel warnings."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
out = os.getenv("SCREEN_DIR")
reader = base + "/story/playtest"
key = "legendsmith:story:playtest"
story = json.loads(Path("tests/fixtures/map.json").read_text())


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
        if out and width == 320:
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

    def finish_watch(limit, seed=None):
        tap("To formation")
        if seed is not None:
            page.get_by_role("button", name="Start battle", exact=True).wait_for()
            # Use the engine default for the first enemy roll only.
            page.evaluate("""seed => {
              const draw = crypto.getRandomValues.bind(crypto);
              crypto.getRandomValues = a => {
                if (!(a instanceof Uint32Array && a.length === 1)) return draw(a);
                delete crypto.getRandomValues;
                return a.fill(seed);
              };
            }""", seed)
        tap("Start battle")
        for _ in range(limit):
            page.wait_for_function("""() => [...document.querySelectorAll("button")].some(b=>
              b.textContent.trim()==='Continue' || b.textContent.trim()==='End turn' && !b.disabled)""")
            if page.get_by_text("Continue", exact=True).is_visible():
                break
            tap("End turn")
            confirm = page.get_by_role("dialog").get_by_text("End turn", exact=True)
            if confirm.is_visible():
                confirm.tap()
            page.wait_for_timeout(350)
        tap("Continue")
        page.locator(".results").wait_for()

    pass_reader = base + "/story/the-pass-at-dusk"
    pass_key = "legendsmith:story:the-pass-at-dusk"
    page.goto(pass_reader)
    tap("Next")
    tap("Begin the story")
    page.locator("button.dialogue").tap()
    line = page.locator("button.dialogue").inner_text()
    initial = save(pass_key)
    page.get_by_role("link", name="Camp", exact=True).tap()
    page.locator(".map-pin.here").wait_for()
    assert page.locator(".map-pin").count() == 7
    screen("pass-map")
    page.locator(".map-pin").filter(has_text="Harrow's Ford").tap()
    tap("Travel there")
    # Two physical taps at the same point, over the Stash tab behind the dialog.
    rect = page.get_by_role("button", name="Travel", exact=True).bounding_box()
    for _ in range(2):
        page.touchscreen.tap(rect["x"] + rect["width"] * .3, rect["y"] + rect["height"] / 2)
    page.locator(".road-trip").wait_for()
    screen("pass-road")
    assert save(pass_key)["trips"] == [dict(day=1, days=2, to="harrows_ford")]
    tap("Go on")
    page.get_by_text("Nothing keeps you here today.").wait_for()
    screen("pass-empty")
    tap("Map")
    tap("Travel there")
    tap("Travel")
    tap("Go on")
    page.locator('.vista .scene-picture:not([hidden]) img[src$="kind_hills.svg"]').wait_for()
    screen("pass-hills")
    page.get_by_text("The story continues here", exact=True).tap()
    assert page.locator("button.dialogue").inner_text() == line
    assert save(pass_key)["line_index"] == initial["line_index"] and save(pass_key)["day"] == 5

    # A promoted Guard and an unpromoted Scout must match their Camp badges.
    hurt = save(pass_key)
    hurt["resting"] = [dict(character="char_mira", fate="wounded", left=1),
                       dict(character="char_aldric", fate="downed", left=2)]
    next(m for m in hurt["progress"] if m["character"] == "char_aldric")["level"] = 25
    hurt["setups"] = [dict(character="char_aldric", setup=dict(promotion="unit_guard"), loadouts=[])]
    page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [pass_key, hurt])
    page.goto(pass_reader + "/camp")
    page.locator(".camp-member").first.wait_for()
    badges = page.locator(".camp-member .mini b").all_text_contents()
    assert badges[1:] == ["GD", "SC"], badges
    tap("Map")
    page.locator(".map-pin").filter(has_text="Harrow's Ford").tap()
    tap("Travel there")
    page.get_by_role("dialog").wait_for()
    assert page.locator(".traveller .mini b").all_text_contents() == badges[1:][::-1]
    screen("pass-trip")
    tap("Stay here")
    page.get_by_role("dialog").wait_for(state="hidden")

    page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [pass_key, initial])
    page.goto(pass_reader)
    for _ in range(7):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    page.get_by_text("Begin battle", exact=True).wait_for()
    fight = save(pass_key)
    for member in fight["progress"]:
        member.update(level=7 if member["character"] == "char_tobin" else 28, xp=0)
    page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [pass_key, fight])
    page.reload()
    tap("Begin battle")
    finish_watch(9, seed=1)
    page.get_by_role("heading", name="Victory", exact=True).wait_for()
    assert "Misses 1 battle" in page.locator(".hurt").text_content(), page.locator(".results").inner_text()
    assert any(r["fate"] == "wounded" and r["left"] == 1 for r in save(pass_key)["resting"])
    screen("pass-victory", True)

    paste(story)
    page.locator("button.dialogue").tap()
    page.get_by_text("Skip battle", exact=False).first.tap()
    page.get_by_role("dialog").get_by_text("Continue story").tap()
    page.locator(".results").wait_for()
    start = save()
    start["quests"]["seed"] = 18
    start["quests"]["board"] = [
        dict(quest=q, at=where, days=days, size=size, level=6) for q, where, days, size in [
            ("until-the-mill-stops-burning", "fenwick", 5, 3),
            ("the-ferrymans-killer", "crossing", 5, 3),
            ("the-grey-sow-of-fenwick", "woods", 5, 4),
            ("the-bell-must-ring", "mine", 6, 4),
            ("wolves-at-the-lambing-pens", "fenwick", 3, 4)]]
    restore(start)
    for _ in range(2):
        page.locator("button.dialogue").tap()
    page.get_by_text("Begin battle", exact=True).wait_for()
    page.get_by_role("link", name="Camp", exact=True).tap()
    page.locator(".map-pin").filter(has_text="Fenwick").tap()
    tap("Travel there")
    tap("Travel")
    page.locator(".road-trip").wait_for()
    page.reload()
    page.locator(".vista").wait_for()
    assert save()["place"] == "fenwick"
    page.go_back()
    page.locator(".map-pin.here").wait_for()
    away = save()
    away["resting"] = [dict(character="char_mira", fate="wounded", left=1)]
    for route in ["/battle", "/send"]:
        restore(dict(away, story_mode=True), route)
        page.get_by_text("Open the map").wait_for()
        assert page.url == reader
    restore(away)
    page.get_by_text("Open the map").wait_for()
    screen("waiting")
    page.get_by_text("Open the map").tap()
    page.locator(".map-pin.here").wait_for()
    page.reload()
    page.locator(".map-pin.here").wait_for()
    screen("map")
    tap("Quests")
    page.reload()
    page.locator(".quest-board").wait_for()
    screen("quests")
    page.get_by_text("The Ferryman’s Killer").first.tap()
    page.get_by_text("Travel there").wait_for()
    page.reload()
    page.get_by_text("Travel there").wait_for()
    page.go_back()
    page.locator(".quest-board").wait_for()
    tap("Map")
    tap("Travel there")
    page.reload()
    page.get_by_role("dialog").wait_for()
    screen("trip")
    page.go_back()
    tap("Travel there")
    page.get_by_role("dialog").get_by_text("Travel", exact=True).evaluate("b=>{b.click();b.click()}")
    page.locator(".road-trip").wait_for()
    screen("road")
    assert save()["day"] == 5 and save()["resting"][0]["behind"]
    tap("Go on")
    screen("town")
    page.get_by_text("Stay the night", exact=False).first.tap()
    page.get_by_role("dialog").get_by_text("Catching up").wait_for()
    page.go_back()
    page.get_by_role("dialog").wait_for(state="hidden")
    page.reload()
    page.get_by_text("The story continues here", exact=True).tap()
    page.get_by_text("Begin battle", exact=True).wait_for()
    assert save()["line_index"] == away["line_index"]
    restore(start, "/quest?id=the-ferrymans-killer")
    page.get_by_text("Travel there").wait_for()
    assert page.locator(".prepare").count() == 0
    assert page.get_by_text("Skip: done", exact=False).count() == 0
    tap("Travel there")
    tap("Travel")
    tap("Go on")
    screen("river", True)
    page.reload()
    page.locator(".site-quest").wait_for()
    tap("Map")
    tap("Quests")
    page.get_by_text("The Ferryman’s Killer").first.tap()
    page.get_by_text("Skip: done", exact=False).first.tap()
    page.locator(".results").wait_for()
    assert save()["quest_log"][-1]["outcome"] == "done"
    restore(dict(start, story_mode=True), "/camp?tab=quests")
    page.get_by_text("The Ferryman’s Killer").first.tap()
    tap("Send them")
    tap("Change what happened")
    tap("Victory")
    tap("Confirm")
    page.locator(".results").wait_for()
    assert save()["day"] == 3 and save()["place"] == "crossing"

    # Fight a five-turn Watch on site. Give these four enough HP to hold still.
    away["resting"][0]["behind"] = True
    for member in away["progress"]:
        member.update(level=35, xp=0)
    restore(away, "/camp?tab=quests")
    page.get_by_text("Until the Mill Stops Burning").first.tap()
    page.get_by_role("link", name="Choose party").tap()
    page.get_by_text("Catching up").first.wait_for()
    finish_watch(7)
    assert save()["quest_log"][-1]["outcome"] == "done" and save()["place"] == "fenwick"
    print(width, "local victory")
    page.evaluate("localStorage.clear()")
    large = json.loads(json.dumps(story))
    large["places"] += [dict(id=str(i), kind="town", near=["greywater"]) for i in range(6)]
    for i, site in enumerate(large["places"]):
        site.update(name="The Mountain of Winds " + str(i), known=True)
    paste(large)
    page.get_by_role("link", name="Camp", exact=True).tap()
    page.locator(".map-pin.here").wait_for()
    assert page.locator(".map-pin").count() == 12
    screen("twelve")
    assert page.evaluate("""() => {
      const pins = [...document.querySelectorAll(".map-pin")].map(e=>{
        const a=e.getBoundingClientRect(), b=e.querySelector('.caption').getBoundingClientRect()
        return {top:a.top,bottom:b.bottom,left:b.left,right:b.right}
      })
      return pins.every((a,i)=>a.left>=0 && a.right<=innerWidth && pins.slice(i+1).every(b=>
        a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top))
    }""")
    if out and width == 320:
        page.add_style_tag(content=".camp.atlas {height:auto}.map-frame{flex:none}.atlas nav{position:static}")
        page.locator(".parchment").screenshot(path=f"{out}/all-pins.png")
    page.evaluate("localStorage.clear()")
    plain = json.loads(json.dumps(story))
    del plain["places"]
    for scene in plain["scenes"]:
        for field in ("at", "spot", "carried"):
            scene.pop(field, None)
    paste(plain)
    page.get_by_role("link", name="Camp", exact=True).tap()
    page.locator(".camp-row").first.wait_for()
    assert page.locator("nav button").count() == 3
    assert not errors, errors

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
    for w, h in [(320, 568), (390, 844)]:
        check(browser.new_page(viewport={"width": w, "height": h}, has_touch=True), w)
    browser.close()
