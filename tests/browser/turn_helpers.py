"""Run against a local production build with BATTLE_URL and optional SCREEN_DIR."""
import os
from shutil import which

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("BATTLE_URL", "http://localhost:3000")


def confirm_end(page):
    dialog = page.get_by_role("dialog", name="Are you sure?")
    if dialog.is_visible():
        dialog.get_by_role("button", name="End turn").tap()


def check(page, story, view):
    width = page.viewport_size["width"]
    page.set_default_timeout(10000)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def tap(label):
        button(label).tap()

    def capture(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width == 320 and not story and view == "Top view" and (folder := os.getenv("SCREEN_DIR")):
            page.screenshot(path=f"{folder}/{name}.png")

    def tile(c, r):
        box = page.locator("canvas").bounding_box()
        if view == "Diamonds":
            x, y = .5 + .049*(c-r), .5 + .0245*(c+r-9)
        else:
            x, y = (c+.5)/10, (r+.5)/10
        page.touchscreen.tap(box["x"] + box["width"]*x, box["y"] + box["height"]*y)
        page.wait_for_timeout(200)

    if story:
        page.goto(BASE + "/story/the-pass-at-dusk")
        tap("Next")
        page.get_by_text("Easy", exact=True).tap()
        tap("Begin the story")
        for _ in range(8):
            page.locator("button.dialogue").tap()
        tap("Hold the pass.")
        for _ in range(6):
            page.locator("button.dialogue").tap()
        tap("Begin battle")
    else:
        page.goto(BASE + "/battle/hold-the-pass")
        tap("Standard")
    tap("To formation")
    page.locator("canvas").wait_for()
    tap("Menu")
    tap(view)
    tap("Off")
    tap("Resume")
    tap("Start battle")
    expect(page.locator("strong.ally")).to_be_visible()
    if view == "Diamonds":
        tap("Whole board")
    if button("Reach").get_attribute("aria-pressed") == "true":
        tap("Reach")
    question = page.get_by_role("dialog", name="Are you sure?")
    tile(3, 9)
    tap("Attack")
    tile(4, 9)
    tap("Confirm")
    expect(page.locator(".remaining")).to_have_text("Can move")
    tap("Wait")
    tap("End turn")
    expect(question.locator("p")).to_have_text("3 units still have actions remaining.")
    tap("Keep playing")
    tile(4, 9)
    tap("Items")
    page.get_by_text("Bandage" if story else "Healing Tonic", exact=True).first.tap()
    tile(4, 9)
    tap("Confirm")
    expect(page.locator(".remaining")).to_contain_text("Can move")
    capture("move-after-item")
    tap("Wait")
    expect(button("Raise Shield")).to_be_visible()
    capture("wait-after-item")
    page.get_by_role("dialog").get_by_role("button", name="Cancel").tap()
    tile(4, 8)
    expect(page.locator(".remaining")).to_contain_text("Can raise shield")
    tap("Wait")
    tap("Raise Shield")
    tap("Confirm")
    before = page.locator(".battle-stage").inner_text()
    tap("End turn")
    expect(question.locator("p")).to_have_text("2 units still have actions remaining.")
    expect(button("Keep playing")).to_be_focused()
    assert question.evaluate("""el => [...el.querySelectorAll('button')].every(b => {
        const r = b.getBoundingClientRect();
        return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    })""")
    capture("end-turn")
    tap("Keep playing")
    expect(question).to_have_count(0)
    assert before == page.locator(".battle-stage").inner_text()
    tile(5, 9)
    tap("Wait")
    tap("End turn")
    expect(question.locator("p")).to_have_text("1 unit still has actions remaining.")
    if story:
        confirm_end(page)
    else:
        tap("Keep playing")
        tile(6, 9)
        tap("Wait")
        page.locator(".turn-prompt .primary").tap()
    expect(page.locator(".turn")).to_contain_text("Turn 2")
    expect(question).to_have_count(0)
    print(width, story, view, "passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for is_story in [False, True]:
                for mode in ["Top view", "Diamonds"]:
                    phone = browser.new_page(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
                    try:
                        check(phone, is_story, mode)
                    except Exception:
                        print(phone.locator("body").inner_text()[:900])
                        phone.screenshot(path="/tmp/turn-fail.png")
                        raise
                    phone.close()
        browser.close()
