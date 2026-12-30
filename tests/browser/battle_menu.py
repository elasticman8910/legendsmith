"""Run with Python Playwright and Chromium against npm run start on port 3000."""
import os
from shutil import which

from playwright.sync_api import expect, sync_playwright
from turn_helpers import confirm_end

BASE = os.getenv("BATTLE_URL", "http://localhost:3000")


def check(page):
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def press(name):
        button(name).tap()

    def switch(name):
        return page.get_by_role("switch", name=name)

    def cursor(column, row):
        expect(button("Select")).to_have_attribute("aria-description", f"Column {column}, row {row}")

    def start():
        press("To formation")
        page.locator("canvas").wait_for()
        expect(button("Menu")).to_have_count(0)
        press("Start battle")
        page.locator("canvas").wait_for()
        expect(button("Menu")).to_be_visible()

    def resume():
        press("Resume")
        expect(button("Menu")).to_be_focused()

    def layout():
        assert page.locator("canvas").bounding_box() == board
        assert page.evaluate("scrollY === 0 && document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("""[...document.querySelectorAll('main *')].every(el =>
            !el.getClientRects().length || !el.innerText || parseFloat(getComputedStyle(el).fontSize) >= 12)""")

    page.goto(BASE + "/battle/the-proving-ground")
    start()
    board = page.locator("canvas").bounding_box()
    expect(button("Select")).to_have_count(0)
    expect(page.locator(".pad-cursor")).to_have_count(0)
    assert page.evaluate("""() => {
        const title = document.querySelector("h1").getBoundingClientRect();
        return document.querySelector(".menu-trigger").getBoundingClientRect().right <= title.left &&
            document.querySelector(".reach").getBoundingClientRect().left >= title.right;
    }""")
    press("Menu")
    layout()
    button("Normal").focus()
    page.keyboard.press("Shift+Tab")
    expect(page.get_by_role("link", name="Leave battle")).to_be_focused()
    page.keyboard.press("Tab")
    expect(button("Normal")).to_be_focused()
    press("Fast")
    switch("Direction pad").tap()
    switch("Enemy reach").tap()
    resume()
    expect(button("Reach")).to_have_attribute("aria-pressed", "false")
    layout()
    cursor(4, 10)
    press("Reach")
    press("Menu")
    expect(switch("Enemy reach")).to_be_checked()
    page.keyboard.press("Escape")
    expect(button("Menu")).to_be_focused()
    press("Menu")
    page.touchscreen.tap(12, 22)
    expect(button("Menu")).to_be_focused()

    page.reload()
    start()
    press("Menu")
    expect(button("Fast")).to_have_attribute("aria-pressed", "true")
    page.emulate_media(reduced_motion="reduce")
    expect(button("Off")).to_have_attribute("aria-pressed", "true")
    expect(button("Fast")).to_be_disabled()
    page.emulate_media(reduced_motion="no-preference")
    expect(button("Fast")).to_have_attribute("aria-pressed", "true")
    press("Normal")
    resume()
    press("Down")
    cursor(4, 10)
    right = button("Right").bounding_box()
    touch = page.context.new_cdp_session(page)
    touch.send("Input.dispatchTouchEvent", {
        "type": "touchStart", "touchPoints": [{"x": right["x"] + 10, "y": right["y"] + 12}]
    })
    cursor(10, 10)
    touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    def tap_column(column):
        page.touchscreen.tap(board["x"] + (column - .5) * board["width"] / 10,
                             board["y"] + .95 * board["height"])
        cursor(column, 10)

    tap_column(4)
    expect(page.locator(".remaining")).to_have_text("Move + act")
    page.keyboard.press("ArrowUp")
    cursor(4, 9)
    page.keyboard.press("Enter")
    expect(button("Undo")).to_be_enabled()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Space")
    cursor(5, 9)
    expect(button("Undo")).to_be_enabled()
    press("Undo")
    tap_column(5)
    press("Wait")
    press("Raise Shield")
    press("Left")
    press("Select")
    expect(page.locator(".unit-info")).to_contain_text("Raise Shield, facing left")
    layout()
    press("Confirm")
    expect(button("Undo")).to_be_enabled()

    page.reload()
    start()
    press("Select")
    press("Select")
    expect(button("Undo")).to_be_enabled()
    press("Undo")
    expect(page.locator(".remaining")).to_have_text("Move + act")
    press("Skills")
    page.get_by_text("Sweep", exact=True).tap()
    press("Up")
    for _ in range(3):
        press("Select")
    expect(page.locator(".area-preview")).to_contain_text("uses Sweep")
    layout()
    press("Select")
    expect(button("Confirm")).to_have_count(0)
    press("Select")  # Consume the effect without moving the Fighter.
    expect(page.locator(".remaining")).to_have_text("Can move")
    press("Wait")
    tap_column(6)
    press("Up")
    press("Select")
    press("Select")
    expect(button("Undo")).to_be_enabled()
    expect(page.locator(".remaining")).to_have_count(0)

    page.reload()
    start()
    press("End turn")
    confirm_end(page)
    press("Menu")
    paused_event = page.locator(".event").text_content()
    page.wait_for_timeout(1600)
    expect(page.locator(".event")).to_have_text(paused_event)
    expect(page.locator(".turn")).to_contain_text("Enemy phase")
    resume()
    expect(page.locator(".turn")).to_contain_text("Turn 2", timeout=12000)
    tap_column(6)
    for _ in range(6):
        page.keyboard.press("ArrowUp")
    cursor(6, 4)
    press("Select")
    press("Select")
    expect(page.locator(".approach")).to_contain_text("Attack from this position?")
    press("Select")
    press("Select")
    expect(page.locator(".event")).to_contain_text("twice")
    press("Menu")
    page.get_by_role("link", name="Leave battle").tap()
    page.wait_for_url(BASE + "/battle")

    page.goto(BASE + "/story/the-pass-at-dusk")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    press("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    press("Begin battle")
    start()
    press("Menu")
    press("Leave battle")
    expect(page.locator(".battle-menu")).to_contain_text("Your progress in this fight will be lost")
    press("Stay")
    expect(button("Menu")).to_be_focused()
    press("Menu")
    press("Leave battle")
    page.get_by_role("link", name="Leave", exact=True).tap()
    expect(button("Begin battle")).to_be_visible()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            phone = browser.new_page(viewport={"width": width, "height": height},
                                     is_mobile=True, has_touch=True)
            check(phone)
            phone.close()
            print(f"Passed {width}x{height}", flush=True)
        browser.close()
