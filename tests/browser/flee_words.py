"""Run a pasted encounter against a local production build."""
import json
import os
import re
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright
from turn_helpers import BASE, confirm_end


def check(page, view, motion):
    width = page.viewport_size["width"]
    print(width, view, motion, flush=True)
    page.set_default_timeout(10000)
    page.add_init_script("""const draw = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(22) : draw(a);""")
    page.add_init_script(f"""localStorage.setItem("legendsmith:view", "{view}");
        localStorage.setItem("legendsmith:motion", "{motion}")""")
    # Synchronize the screenshot to the label, even on a slow browser.
    page.add_init_script("""const paintText = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
            if (text === 'Fled') window.sawFlight = true;
            return paintText.call(this, text, ...args);
        };""")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def capture(name):
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{view}-{motion}-{name}.png")

    def tile(c, r):
        box = page.locator("canvas").bounding_box()
        if view == "diamonds":
            x, y = .5 + .049*(c-r), .5 + .0245*(c+r-9)
        else:
            x, y = (c+.5)/10, (r+.5)/10
        page.touchscreen.tap(box["x"] + box["width"]*x, box["y"] + box["height"]*y)
        page.wait_for_timeout(220)

    story = json.loads((Path(__file__).parents[1] / "fixtures/ridge.json").read_text())
    story["party"][0].update(unit="unit_scout", weapon="bow")
    battle = story["scenes"][0]["next"]
    del battle["talk"]
    battle["lineup"]["max"] = 2
    battle["encounter"].update(goal={"type": "defeat_all"}, difficulty="easy",
        guests=[{"character": "guide", "class": "unit_fighter", "weapon": "bow"}],
        cast=[{"class": "unit_acolyte", "character": "watch", "flees": True}, {"class": "unit_guard"}])
    page.goto(BASE + "/story/playtest/tools")
    page.locator("#story-paste").fill(json.dumps(story))
    with page.expect_response(re.compile("/api/playtest")) as response:
        tap("Load it")
    assert response.value.ok, response.value.text()
    tap("Play from where I was")
    page.locator("button.dialogue").tap()
    tap("Begin battle")
    tap("To formation")
    page.locator("canvas").wait_for()
    tap("Start battle")
    expect(page.locator("strong.ally")).to_be_visible()
    if view == "diamonds":
        tap("Whole board")
    for turn in [2, 3, 4]:
        tap("End turn")
        confirm_end(page)
        expect(page.locator(".turn")).to_contain_text(f"Turn {turn}")
        expect(page.locator("strong.ally")).to_be_visible()
    page.wait_for_timeout(550)
    for start, dest, words, name in [(5, 4, "21 damage (18 + 3)", "double"),
                                      (4, 3, "25 damage (14 + 11), will flee", "forecast")]:
        tile(start, 9)
        tile(dest, 8 if start == 5 else 9)
        tap("Attack")
        tile(3, 6)
        preview = page.locator(".attack-preview")
        expect(preview).to_contain_text(words)
        assert preview.evaluate("el => el.scrollWidth <= el.clientWidth")
        capture(name)
        tap("Confirm")
        if start == 5:
            expect(page.locator(".event")).to_contain_text("18 and 3")
            page.wait_for_timeout(1200 if motion == "normal" else 200)
    expect(page.locator(".event")).to_contain_text("Varkas fled the battle.")
    page.wait_for_function("window.sawFlight")
    page.wait_for_timeout(130)
    expect(page.locator(".turn-prompt")).not_to_be_visible()
    capture("label")
    expect(page.locator(".turn-prompt")).to_be_visible()
    expect(page.locator(".event")).to_contain_text("You hit Varkas twice for 14 and 11")
    assert page.locator(".event").evaluate("el => el.getBoundingClientRect().bottom <= innerHeight")
    capture("message")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for view in ["top", "diamonds"]:
                for motion in ["off", "normal"]:
                    phone = browser.new_page(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
                    try:
                        check(phone, view, motion)
                    except Exception:
                        print(phone.locator("body").inner_text()[-750:])
                        raise
                    phone.close()
        browser.close()
