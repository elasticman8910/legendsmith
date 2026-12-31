"""Playwright touch checks against a local production build."""
import os
import re
from shutil import which
from playwright.sync_api import expect, sync_playwright
from turn_helpers import confirm_end

BASE = os.getenv("BATTLE_URL", "http://localhost:3000")


def check(page, case="controls"):
    width = page.viewport_size["width"]
    page.set_default_timeout(12000)
    expect.set_options(timeout=12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def tap(name):
        button(name).tap()

    def capture(name):
        page.wait_for_timeout(400)
        print(width, name, errors, flush=True)
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{name}.png")
        assert not errors, errors
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight && scrollY === 0"""), name

    def start():
        tap("To formation")
        page.locator("canvas").wait_for()
        tap("Start battle")
        page.locator("canvas").wait_for()
        expect(button("Menu")).to_be_visible()
        page.wait_for_timeout(600)

    def menu(*options):
        tap("Menu")
        for choice in options:
            if choice == "pad":
                page.get_by_role("switch", name="Direction pad").tap()
            else:
                tap(choice)
        tap("Resume")

    # A Whole square spans 9.8% of the board. Probe ground positions
    # independently of the renderer so hit-testing regressions are visible.
    def point(col, row, turns=0):
        box = page.locator("canvas").bounding_box()
        for _ in range(turns % 4):
            col, row = 9-row, col
        mid_y = min(box["y"] + box["height"]/2,
                    button("Turn left").bounding_box()["y"] - 9 - .245*box["width"])
        return (box["x"] + box["width"] * (.5 + .049*(col-row)),
                mid_y + box["height"] * .0245*(col+row-9))

    def square(*args):
        page.touchscreen.tap(*point(*args))
        page.wait_for_timeout(180)

    if case != "controls":
        # Fix the formation seed. Play to defeat, then win by keeping the
        # Scout out of reach until the end of Hold the Pass.
        page.add_init_script("""const draw = crypto.getRandomValues.bind(crypto);
            crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(10) : draw(a);""")
        if case == "practice":
            page.goto(BASE + "/battle/hold-the-pass")
            tap("Easy")
        else:
            page.goto(BASE + "/story/the-pass-at-dusk")
            tap("Next")
            page.get_by_text(case, exact=True).tap()
            tap("Begin the story")
            for _ in range(8):
                page.locator("button.dialogue").tap()
            tap("Hold the pass.")
            for _ in range(6):
                page.locator("button.dialogue").tap()
            tap("Begin battle")
            if case == "Easy":
                page.locator(".party-row").nth(2).locator("button").first.tap()
                tap("Daggers")
                tap("Prepare")
        start()
        menu("Diamonds", "Off", "pad")

        def play(win):
            turn = page.locator(".turn")
            for n in range(1, 10):
                expect(turn).to_contain_text(re.compile(f"Turn {n} - Ally phase|Battle over"))
                if "Battle over" in turn.inner_text():
                    return
                if win and n <= 3:
                    route = [(5,9), (9,9), (9,4), (9,0)]
                    square(*route[n-1])
                    square(*route[n])
                    tap("Wait")
                if win and n == 7:
                    square(9,0)
                    tap("Skills")
                    page.get_by_text("Stealth", exact=True).tap()
                    tap("Confirm")
                    tap("Wait")
                prompt = page.locator(".turn-prompt .primary")
                if prompt.is_visible():
                    prompt.tap()
                else:
                    tap("End turn")
                    confirm_end(page)
            raise AssertionError("Hold the Pass should be over")

        def result(name, *labels):
            controls = page.locator(".battle-result .actions, .game-over .actions").locator("button,a")
            for label in labels:
                expect(controls.filter(has_text=label)).to_be_visible()
            capture(name)
            for control in controls.all():
                assert control.evaluate("""el => {
                    const r = el.getBoundingClientRect();
                    return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
                        el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
                }"""), control.inner_text()

        play(False)
        back = "Back to before the battle"
        if case == "Standard":
            result("standard-loss", "Try again", back)
            return
        if case == "Easy":
            result("easy-loss", "Try again", "Continue story", back)
        else:
            result("practice-loss", "Try again")
        tap("Try again")
        tap("Start battle")
        expect(page.locator("strong.ally")).to_be_visible()
        menu("pad")
        tap("Whole board")
        play(True)
        if case == "Easy":
            result("story-win", "Continue story")
        else:
            result("practice-win", "Restart battle")
        return

    page.goto(BASE + "/battle/hold-the-pass")
    start()
    menu("Diamonds", "Fast")
    expect(page.locator("strong.ally")).to_be_visible()
    page.wait_for_timeout(500)
    if button("Reach").get_attribute("aria-pressed") == "true":
        tap("Reach")
    page.reload()
    tap("To formation")
    page.locator("canvas").wait_for()
    expect(button("Whole board")).to_be_visible()
    tap("Whole board")
    capture("formation")

    square(3, 9)
    expect(page.locator(".unit-info")).to_contain_text("Fighter")
    square(3, 8)
    tap("Start battle")
    expect(page.locator("strong.enemy")).to_be_visible()
    expect(page.locator("strong.ally")).to_be_visible()
    page.wait_for_timeout(700)
    tap("Whole board")
    square(3, 8)
    expect(page.locator(".remaining")).to_have_text("Move + act")
    capture("whole")
    tap("Zoom in")
    capture("close")
    tap("Menu")
    capture("menu")
    page.get_by_role("switch", name="Direction pad").tap()
    tap("Resume")
    capture("pad")
    for turn, key in enumerate(["Up", "Right", "Down", "Left"], 1):
        tap("Turn right")
        page.wait_for_timeout(350)
        page.keyboard.press("Arrow" + key)
        expect(button("Select")).to_have_attribute("aria-description", "Column 3, row 9")
        tap({"Up": "Down", "Right": "Left", "Down": "Up", "Left": "Right"}[key])
        expect(button("Select")).to_have_attribute("aria-description", "Column 4, row 9")
    menu("pad", "Off")
    tap("Whole board")
    for turn, name in enumerate(["Guard", "Scout", "Mage", "Fighter"], 1):
        tap("Turn right")
        if turn == 1:
            capture("turned")
        square(*[(4,9),(5,9),(6,9),(3,8)][turn-1], turn)
        expect(page.locator(".unit-info")).to_contain_text(name)
    square(3, 7)
    expect(button("Undo")).to_be_enabled()
    tap("Undo")

    touch = page.context.new_cdp_session(page)
    def gesture(steps):
        for i, points in enumerate(steps):
            touch.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if i else "touchStart",
                "touchPoints": [{"x": x, "y": y, "id": j} for j, (x, y) in enumerate(points)]})
            page.wait_for_timeout(90)
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_timeout(250)

    gesture([[point(3,8)], [point(3,7)], [point(3,6)]])
    expect(button("Undo")).to_be_enabled()
    tap("Undo")
    x,y = point(4.5,4.5)
    gesture([[(x-40,y), (x+40,y)], [(x-65,y), (x+65,y)], [(x-84,y), (x+84,y)]])
    expect(button("Whole board")).to_be_visible()
    gesture([[(x,y)], [(x+50,y+38)]])
    capture("pinch")
    tap("Whole board")
    # Friendly fire produces a reproducible wounded ally for an item.
    if not button("Skills").is_enabled():
        square(3,8)
    tap("Skills")
    page.get_by_text("Sweep", exact=True).tap()
    square(3,9)
    capture("area")
    tap("Confirm")
    if button("Wait").is_enabled():
        tap("Wait")
    square(4,9)
    tap("Items")
    page.get_by_text("Healing Tonic", exact=True).tap()
    square(4,9)
    tap("Confirm")
    capture("item")
    tap("Wait")
    if page.locator(".shield-choice").is_visible():
        page.locator(".shield-choice").get_by_role("button", name="Wait", exact=True).tap()
    square(5,9)
    tap("Attack")
    square(6,9)
    tap("Confirm")
    capture("attack")
    menu("Top view")
    expect(button("Whole board")).to_have_count(0)
    expect(page.locator("strong.ally")).to_be_visible()
    menu("Diamonds", "Normal")
    capture("switched")
    tap("End turn")
    confirm_end(page)
    expect(page.locator("strong.enemy")).to_be_visible()
    expect(page.locator("strong.ally")).to_be_visible()
    capture("after-enemy")
    menu("Off")
    tap("Whole board")
    for pad in [False, True]:
        if pad:
            menu("pad")
            capture("whole-pad")
        for turn in range(4):
            corners = [(0,0), (9,0), (9,9), (0,9)]
            tip = max(point(c,r,turn)[1] for c,r in corners) + .0245*page.locator("canvas").bounding_box()["width"]
            assert tip <= button("Turn left").bounding_box()["y"] - 8
            for c,r in corners:
                square(c,r,turn)
                if pad:
                    expect(button("Select")).to_have_attribute("aria-description", f"Column {c+1}, row {r+1}")
            tap("Turn right")
    gesture([[point(4,4)], [point(6,5)], [point(8,6)]])
    square(4,4)
    expect(button("Select")).to_have_attribute("aria-description", "Column 5, row 5")
    menu("pad")
    menu("Top view")
    page.goto(BASE + "/battle/the-proving-ground")
    start()
    expect(button("Whole board")).to_have_count(0)
    expect(page.locator("strong.ally")).to_be_visible()
    box = page.locator("canvas").bounding_box()
    page.touchscreen.tap(box["x"] + .35*box["width"], box["y"] + .95*box["height"])
    expect(page.locator(".unit-info")).to_contain_text("Fighter")
    tap("End turn")
    confirm_end(page)
    expect(page.locator("strong.enemy")).to_be_visible()
    expect(page.locator("strong.ally")).to_be_visible()
    assert not errors, errors
    print(width, "top view passed")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for case in ["Easy", "Standard", "practice", "controls"]:
                phone = browser.new_page(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
                try:
                    check(phone, case)
                except Exception:
                    print(phone.locator("body").inner_text()[:800])
                    phone.screenshot(path="/tmp/failed.png")
                    raise
                phone.close()
        browser.close()
