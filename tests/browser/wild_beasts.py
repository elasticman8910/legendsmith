"""Exercise story encounters against a local production server."""
import json
import os
import re
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright
from turn_helpers import BASE, confirm_end

packs = {
    "wolves": [{"beast": "wolf"}],
    "mixed": [{"beast": "bear", "leader": True}, {"beast": "wolf"}],
    "ambush": [{"beast": "spider"}],
    "tokens": [{"beast": "boar"}, {"beast": "spider"}],
}


def check(page, view, motion, pack):
    width = page.viewport_size["width"]
    print(width, view, motion, pack, flush=True)
    page.set_default_timeout(25000)
    page.add_init_script("""const draw = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(22) : draw(a);""")
    page.add_init_script(f"""localStorage.setItem("legendsmith:view", "{view}");
        localStorage.setItem("legendsmith:motion", "{motion}")""")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def check_screen(name=None):
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if name and width == 320 and (folder := os.getenv("SCREEN_DIR")):
            page.screenshot(path=f"{folder}/{name}.png")

    def tile(c, r):
        box = page.locator("canvas").bounding_box()
        x, y = (c+.5)/10, (r+.5)/10
        page.touchscreen.tap(box["x"] + box["width"]*x, box["y"] + box["height"]*y)
        page.wait_for_timeout(250)

    if pack in ["boar", "spider"]:
        save = dict(lineup=["unit_scout"], level=10, focus={"unit_scout": ["speed", "hp"]},
                    promotions=["unit_scout:beastmaster"], beasts={"unit_scout": pack},
                    enemy={"chosen": ["unit_fighter"]})
        page.add_init_script(f"""localStorage.setItem("legendsmith:lineup:the-proving-ground",
                             JSON.stringify({json.dumps(save)}))""")
        page.goto(BASE + "/battle/the-proving-ground")
        expect(page.locator("body")).to_contain_text("Beastmaster", timeout=20000)
        tap("To formation")
        tap("Start battle")
        for turn in [2, 3]:
            tap("End turn")
            confirm_end(page)
            expect(page.locator(".turn")).to_contain_text(f"Turn {turn}", timeout=30000)
            expect(page.locator("strong.ally")).to_be_visible(timeout=30000)
        tile(4, 8)
        tap("Skills")
        name = "Gore" if pack == "boar" else "Web"
        page.locator(".skill-list button").filter(has_text=name).tap()
        tile(4, 6 if pack == "boar" else 5)
        expect(page.locator(".attack-preview")).to_contain_text(name)
        check_screen(name.lower())
        return

    story = json.loads((Path(__file__).parents[1] / "fixtures/ridge.json").read_text())
    battle = story["scenes"][0]["next"]
    del battle["talk"]
    battle["encounter"].update(difficulty="mini-boss" if pack == "mixed" else "even",
                               ambush=pack == "ambush", cast=packs[pack], guests=[],
                               goal={"type": "survive", "turns": 3})
    page.goto(BASE + "/story/playtest/tools")
    page.locator("#story-paste").fill(json.dumps(story))
    with page.expect_response(re.compile("/api/playtest")) as response:
        tap("Load it")
    assert response.value.ok, response.value.text()
    tap("Play from where I was")
    page.locator("button.dialogue").tap()
    if pack == "wolves":
        expect(page.locator("body")).to_contain_text("Rend · Pounce")
    check_screen("wolf-ahead" if pack == "wolves" and view == "top" else None)
    tap("Begin battle")
    if pack == "ambush":
        expect(page.locator("body")).not_to_contain_text("Spider")
    tap("To formation")
    page.locator("canvas").wait_for()
    if pack == "ambush":
        expect(page.locator("body")).not_to_contain_text("Spider")
    if pack == "tokens":
        if view == "diamonds":
            # Slide from the opening party focus to a close look at the enemy tokens.
            frame = page.locator("canvas").bounding_box()
            def point(x, y):
                return frame["x"] + x*frame["width"], frame["y"] + y*frame["height"]
            page.mouse.move(*point(.94, .22))
            page.mouse.down()
            page.mouse.move(*point(.06, .54), steps=16)
            page.mouse.up()
        page.wait_for_timeout(700)
        check_screen("tokens-" + view)
        return
    if pack == "mixed" and view == "top":
        tile(3, 0)
        expect(page.locator("body")).to_contain_text("Thick Hide")
        check_screen("bear-details")
    tap("Start battle")
    for turn in [1, 2]:
        expect(page.locator(".turn")).to_contain_text(f"Turn {turn}",timeout=30000)
        expect(page.locator("strong.ally")).to_be_visible(timeout=30000)
        check_screen()
        tap("End turn")
        confirm_end(page)
    expect(page.locator(".turn")).to_contain_text("Turn 3",timeout=30000)
    check_screen()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for view in ["top", "diamonds"]:
                for pack in (["boar", "spider"] if w == 320 and view == "top" else []) + list(packs):
                    motion = "off" if (view == "top") == (w == 320) else "normal"
                    phone = browser.new_page(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
                    try:
                        check(phone, view, motion, pack)
                    except Exception:
                        print(phone.locator("body").inner_text()[-750:])
                        raise
                    phone.close()
        browser.close()
