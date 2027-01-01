"""Run against the production build with BATTLE_URL and optional SCREEN_DIR."""
from copy import deepcopy
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright, expect

reader = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/the-pass-at-dusk"
out = os.getenv("SCREEN_DIR")
key = "legendsmith:story:the-pass-at-dusk"


def run(page, width):
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')
    page.goto(reader)

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key,state])
        page.goto(reader + path)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def tap(label):
        button(label).tap()

    def double(b):
        expect(b).to_be_enabled()
        r = b.bounding_box()
        for _ in range(2):
            page.touchscreen.tap(r["x"] + r["width"]*.5, r["y"] + r["height"]*.5)
        page.wait_for_timeout(430)

    def screen(name):
        page.wait_for_timeout(500)
        print(width, name, flush=True)
        if out and width == 320:
            page.screenshot(path=f"{out}/{name}.png",full_page=name=="retry")
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        issues = page.locator("main *").evaluate_all("""els => els.filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,label') && (b.height<44 || b.width<44)) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, issues

    restore(json.loads(Path("tests/fixtures/camp-5411b90.json").read_text()), "/camp?settings")
    switch = page.get_by_role("switch", name="Random encounters")
    expect(switch).to_have_attribute("aria-checked", "false")
    switch.tap()
    page.reload()
    expect(switch).to_have_attribute("aria-checked", "true")
    screen("settings")
    initial = save()

    def trip(seed, title, hurt=False, warning=False, mode=False):
        state = deepcopy(initial)
        state["story_mode"] = mode
        state["quests"]["seed"] = seed
        if warning:
            state["quests"]["board"] = [dict(quest="boars-in-the-barley",days=3,at="harrow_farms",size=3,level=6)]
        if hurt:
            state["resting"] = [dict(character="char_mira",left=1,fate="wounded"),
                                dict(character="char_tobin",left=2,fate="downed")]
        restore(state,"/camp?tab=map")
        page.locator(".map-pin").filter(has_text="Harrow's Ford").tap()
        tap("Travel there")
        double(button("Travel"))
        expect(page.locator(".road-trip h2")).to_have_text(title)
        opened = save()
        page.reload()
        expect(page.locator(".road-trip h2")).to_have_text(title)
        assert save() == opened
        page.wait_for_timeout(400)
        return opened

    trip(19,"The Broken Wheel",warning=True)
    expect(page.locator(".urgent")).to_have_text("Boars in the Barley would be over.")
    screen("choice")
    double(page.locator(".road-actions .gold"))
    expect(page.locator(".road-trip b")).to_have_text("Healing Draught")
    screen("outcome")
    assert save()["day"] == 4
    double(button("Go on"))
    page.locator(".vista").wait_for()
    page.reload()
    page.locator(".vista").wait_for()
    page.go_back()
    page.locator(".map-pin.here").wait_for()
    assert save()["day"] == 4
    trip(19,"The Broken Wheel")
    double(button("Keep walking"))
    page.locator(".vista").wait_for()
    assert save()["day"] == 3 and not save()["trips"][-1]["encounter"]["stopped"]
    trip(28,"Too Much Soup",hurt=True)
    page.locator(".road-actions .gold").tap()
    expect(page.locator(".road-trip b")).to_have_text("Everybody is well again")
    assert not save()["resting"]
    trip(6,"The Map Seller")
    tap("Look closer")
    expect(page.locator(".road-trip b")).to_contain_text("is on your map")
    screen("news")
    opened = trip(64,"Wolves at the Milestone")
    screen("fight")
    page.locator(".road-actions .gold").tap()
    page.locator(".prepare").wait_for()
    page.go_back()
    page.locator(".road-actions").wait_for()
    assert save() == opened
    # The travel day is already paid. Sending pays for the encounter once.
    trip(64,"Wolves at the Milestone",mode=True)
    page.locator(".road-actions .gold").tap()
    button("Send them").wait_for()
    page.reload()
    button("Send them").wait_for()
    page.go_back()
    page.locator(".road-actions .gold").tap()
    tap("−2")
    tap("Double")
    tap("Send them")
    tap("Continue")
    page.locator(".results").wait_for()
    assert save()["day"] == 4 and save()["quest_log"][-1]["xp"] == "double"
    assert save()["quest_log"][-1]["enemy_shift"] == -2
    tap("Go on")
    page.locator(".vista").wait_for()
    page.go_back()
    page.wait_for_timeout(500)
    assert len(save()["quest_log"]) == 1

    def start():
        tap("To formation")
        button("Start battle").wait_for()
        page.locator(".formation canvas").wait_for()
        page.wait_for_timeout(350)
        page.evaluate("""()=>{ const original=crypto.getRandomValues.bind(crypto); crypto.getRandomValues=a=>{
          if(!(a instanceof Uint32Array && a.length===1))return original(a);
          delete crypto.getRandomValues;
          return a.fill(1);
        }}""")
        tap("Start battle")
        page.locator(".formation").wait_for(state="hidden")

    def end_turn():
        button("End turn").first.tap()
        confirm = page.get_by_role("dialog").get_by_text("End turn",exact=True)
        if confirm.is_visible():
            confirm.tap()
        page.wait_for_timeout(400)

    # An isolated low-level hero falls. Accepting the loss costs exactly one day.
    loss = deepcopy(opened)
    loss["progress"][0].update(level=1,xp=0)
    restore(loss,"/camp?place")
    page.locator(".road-actions .gold").tap()
    page.locator(".prepare").wait_for()
    page.reload()
    for i in (1,2,3):
        page.get_by_role("checkbox").nth(i).tap()
    start()
    for _ in range(12):
        page.wait_for_function("""() => [...document.querySelectorAll("button")].some(b=>
          b.textContent.trim()==='Return to Camp' || b.textContent.trim()==='End turn' && !b.disabled)""")
        if button("Return to Camp").is_visible():
            break
        end_turn()
    button("Try again").wait_for()
    tap("Return to Camp")
    page.locator(".vista").wait_for()
    assert save()["day"] == 4 and save()["quest_log"][-1]["outcome"] == "failed"

    # A fixed wolf board. Field just Mira and Tobin. The wolves strike
    # Tobin down before Mira's fourth shot, and he runs out of time.
    for member in opened["progress"]:
        member.update(level=40 if member["character"] == "char_mira" else 1,xp=0)
    restore(opened,"/camp?place")
    page.locator(".road-actions .gold").tap()
    for i in (0,1):
        page.get_by_role("checkbox").nth(i).tap()
    start()
    def tile(x,y):
        canvas=page.locator("canvas")
        canvas.scroll_into_view_if_needed()
        b=canvas.bounding_box()
        page.touchscreen.tap(b["x"]+(x+.5)*b["width"]/10,b["y"]+(y+.5)*b["height"]/10)
        page.wait_for_timeout(220)

    for turn, target in enumerate([None,None,(3,7),(3,9),(4,8),(5,9)],1):
        expect(button("End turn")).to_be_enabled(timeout=18000)
        print("Turn",turn,page.locator(".grid").get_attribute("aria-label"))
        if target:
            tile(4,9)
            tap("Attack")
            tile(*target)
            tap("Confirm")
            page.wait_for_timeout(550)
            if turn == 6 or button("Continue").is_visible():
                break
            if button("Wait").is_visible() and button("Wait").is_enabled():
                tap("Wait")
            page.wait_for_timeout(300)
        end_turn()
    button("Continue").wait_for()
    button("Try again").scroll_into_view_if_needed()
    screen("retry")
    before=save()
    tap("Try again")
    button("Start battle").wait_for()
    assert save()==before and not before["quest_log"]
    assert not errors,errors

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
    for w,h in [(320,568),(390,844)]:
        page = browser.new_page(viewport=dict(width=w,height=h),has_touch=True)
        try:
            run(page,w)
        except Exception:
            print(page.url, page.locator("body").inner_text()[:900])
            page.screenshot(path="/tmp/error.png")
            raise
        page.close()
    browser.close()
