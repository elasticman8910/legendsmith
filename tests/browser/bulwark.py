"""Touch checks against the production build. Set BATTLE_URL to override the local URL."""
import os
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check(page):
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def press(name):
        button(name).tap()

    def layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("""[...document.querySelectorAll('main *')].every(el =>
          !el.getClientRects().length || !el.innerText || parseFloat(getComputedStyle(el).fontSize) >= 12)""")

    page.goto(os.getenv("BATTLE_URL", "http://localhost:3000") + "/battle/the-proving-ground")
    press("10")
    for name, promoted in [("Guard", "Bulwark"), ("Scout", "Assassin")]:
        page.locator(".member-name b").get_by_text(name, exact=True).tap()
        press("Promote to " + promoted)
        press("Prepare")
    press("To formation")
    page.locator("canvas").wait_for()
    press("Start battle")
    press("Menu")
    press("Off")
    press("Resume")
    board = page.locator("canvas").bounding_box()

    def tap(x, y):
        page.touchscreen.tap(board["x"] + board["width"] * (x + .5) / 10,
                             board["y"] + board["height"] * (y + .5) / 10)

    def card():
        options = page.locator(".shield-choice .actions button")
        expect(options).to_have_text(["Raise Shield", "Hold the Line", "Wait"])
        rects = [b.bounding_box() for b in options.all()]
        left, right, wait = rects
        assert left["x"] < right["x"] and left["y"] == right["y"] < wait["y"]
        assert wait["width"] >= left["width"] + right["width"]
        assert all(b["height"] >= 44 and b["y"] + b["height"] <= page.viewport_size["height"] for b in rects)
        layout()

    tap(4, 9)
    press("Skills")
    page.get_by_text("Shield Wall", exact=True).tap()
    press("Confirm")
    expect(page.locator(".unit-info")).to_contain_text("Shield Wall")
    press("Wait")
    card()
    press("Hold the Line")
    tap(4, 8)
    tap(4, 8)
    expect(button("Undo")).to_be_enabled()
    layout()
    press("Undo")
    press("Menu")
    page.get_by_role("switch", name="Direction pad").tap()
    press("Resume")
    press("Select")
    press("Select")
    card()
    press("Hold the Line")
    press("Left")
    press("Select")
    expect(page.locator(".unit-info")).to_contain_text("Hold the Line, facing left")
    press("Select")
    expect(button("Undo")).to_be_enabled()
    layout()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            page = browser.new_page(viewport={"width": width, "height": height}, is_mobile=True, has_touch=True)
            page.set_default_timeout(4500)
            check(page)
            page.close()
            print(f"Passed {width}x{height}", flush=True)
        browser.close()
