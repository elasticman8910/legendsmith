"""Story mode on phones. Run against a production build with TEST_TOOLS."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright, TimeoutError

base = os.getenv("BATTLE_URL", "http://localhost:3000")
folder = os.getenv("SCREEN_DIR")
expect.set_options(timeout=30000)


def run(page, slug, easy):
    reader = base + "/story/" + slug
    key = "legendsmith:story:" + slug
    page.set_default_timeout(30000)
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')
    width = page.viewport_size["width"]
    print(width, slug, easy)

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path=""):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))",[key,state])
        page.goto(reader + path)
        page.reload()

    def tap(label):
        page.get_by_role("button",name=label,exact=True).tap()

    def check(label):
        page.wait_for_timeout(200)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), label
        issues = page.evaluate("""() => [...document.querySelectorAll('main *')].filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,textarea') && b.height<44) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, (label, issues)
        print(width,label)
        if folder and width == 320:
            page.screenshot(path=f"{folder}/320-{label}.png",full_page=label in ("send","quest"))

    def confirm(control, label, shot=None):
        sheet = page.get_by_role("dialog")
        for cancel in [lambda: page.keyboard.press("Escape"), page.go_back]:
            before = save()
            control.tap()
            expect(sheet).to_be_visible()
            cancel()
            expect(sheet).to_have_count(0)
            assert save() == before
        control.tap()
        expect(sheet).to_be_visible()
        if shot:
            check(shot)
        sheet.get_by_role("button", name=label, exact=True).evaluate("b=>{b.click();b.click()}")
        expect(sheet).to_have_count(0)

    def finish():
        for _ in range(28):
            page.wait_for_function("""() => document.querySelector(".skip-talk,.battle-copy,.game-over") ||
                [...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="End turn" && !b.disabled)""")
            if page.locator(".skip-talk").count():
                page.locator(".skip-talk").tap()
            elif page.locator(".battle-copy,.game-over").count():
                return
            else:
                try:
                    page.get_by_role("button",name="End turn",exact=True).last.tap(timeout=1800)
                except TimeoutError:
                    continue
                confirm = page.get_by_role("dialog").get_by_text("End turn",exact=True)
                if confirm.is_visible():
                    confirm.tap()
            page.wait_for_timeout(650)
        raise AssertionError("Unfinished fight")

    if slug == "playtest":
        page.goto(reader+"/tools")
        story = json.loads(Path("tests/fixtures/ridge.json").read_text())
        story["scenes"][0]["next"]["encounter"]["ambush"] = True
        page.locator("#story-paste").fill(json.dumps(story))
        tap("Load it")
        tap("Easy")
        tap("Play from where I was")
    elif os.getenv("MAIN_SAVE"):
        page.goto(base+"/story")
        restore(json.loads(Path(os.environ["MAIN_SAVE"]).read_text()))
    else:
        page.goto(reader)
        tap("Next")
        tap("Begin the story")
    page.locator(".camp-link").tap()
    tap("Settings")
    page.locator(".settings").wait_for()
    if not easy:
        check("before")
    confirm(page.get_by_role("switch"), "Turn on", None if easy else "enable")
    assert save()["story_mode"]
    target = "Change to " + ("Standard" if easy else "Easy")
    confirm(page.get_by_role("button",name=target), target, None if easy else "difficulty")
    assert save()["mode_changed"] and save()["mode"] == ("standard" if easy else "easy")
    if not easy:
        check("after")
    tap("Camp")
    page.locator("header a").tap()
    page.locator(".dialogue").wait_for()
    if easy:
        page.locator(".dialogue").tap()
    else:
        for _ in range(8-save()["line_index"]):
            page.locator(".dialogue").tap()
        tap("Hold the pass.")
        for _ in range(6):
            page.locator(".dialogue").tap()
    page.locator(".send-link").wait_for()
    state = save()
    if not easy:
        page.locator(".send-link").tap()
        tap("+2")
        tap("None")
        tap("Change")
        page.get_by_role("checkbox").last.tap()
        tap("Done")
        tap("Fight it yourself")
        page.locator(".prepare").wait_for()
        page.go_back()
        expect(page.locator(".party-pick .pick-row")).to_have_count(3)
        expect(page.get_by_role("button",name="None",exact=True)).to_have_attribute("aria-pressed","true")
        page.get_by_role("link",name="Story").tap()
        tap("Begin battle")
        page.locator(".prepare").wait_for()
        expect(page.locator(".prepare")).not_to_contain_text("Lv 7")
        expect(page.locator(".prepare")).to_contain_text("4 chosen")
        page.reload()
        page.locator(".send-link").tap()
        for label in ["Same","Normal"]:
            expect(page.get_by_role("button",name=label,exact=True)).to_have_attribute("aria-pressed","true")
        print(width,"direct battle defaults")
    for shift in ["−2","+2"]:
        restore(state)
        page.locator(".send-link").tap()
        for label in ["−2","−1","Same","+1","+2","None","Normal","Double",shift]:
            tap(label)
            expect(page.get_by_role("button",name=label,exact=True)).to_have_attribute("aria-pressed","true")
        if easy:
            assert "Varkas" not in page.locator("body").inner_text()
        elif shift == "−2":
            check("send")
        tap("Fight it yourself")
        page.locator(".prepare").wait_for()
        if easy:
            assert "Varkas" not in page.locator("body").inner_text()
        elif shift == "+2":
            check("prepare")
        tap("To formation")
        tap("Start battle")
        finish()
        if page.locator(".game-over").count():
            tap("Try again")
            page.locator(".game-over").wait_for(state="hidden")
            assert not save()["battles"]
        else:
            tap("Continue")
            page.locator(".results").wait_for()
            assert save()["battles"][-1]["enemy_shift"] == int(shift.replace("−","-"))
            assert save()["battles"][-1]["xp"] == "double"
            restore(state)
            page.locator(".send-link").tap()
            tap(shift)
            tap("Fight it yourself")
            page.locator(".prepare").wait_for()
        page.go_back()
        page.locator(".outing").wait_for()
        expect(page.get_by_role("button",name=shift,exact=True)).to_have_attribute("aria-pressed","true")
        tap("None")
        tap("Send them")
        page.get_by_text("No XP",exact=True).wait_for()
        tap("Continue")
        page.locator(".results").wait_for()
        assert save()["battles"][-1]["enemy_shift"] == int(shift.replace("−","-"))
        assert save()["battles"][-1]["xp"] == "none"
        if not easy and shift == "+2":
            check("results")
    if not easy:
        tap("Continue story")
        page.locator(".camp-link").tap()
        page.get_by_role("button",name="Rest for a day").wait_for()
        day = save()["day"]
        confirm(page.get_by_role("button",name="Rest for a day"), "Rest")
        assert save()["day"] == day + 1
        tap("Quests")
        page.locator(".quest-board button").first.tap()
        tap("−2")
        tap("Double")
        check("quest")
        tap("Fight it yourself")
        page.locator(".prepare").wait_for()
        page.reload()
        page.locator(".prepare").wait_for()
        assert "shift=-2&xp=double" in page.url
    assert not errors, errors
    print(width,slug,"passed")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for width,height in [(320,568),(390,844)]:
            for slug in ["the-pass-at-dusk","playtest"]:
                page = browser.new_page(viewport={"width":width,"height":height},has_touch=True,is_mobile=True)
                try:
                    run(page,slug,slug=="playtest")
                except Exception:
                    print(page.url,page.locator("body").inner_text()[:700])
                    raise
                finally:
                    page.close()
