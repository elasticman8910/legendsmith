"""Run against a production build with BATTLE_URL and optional SCREEN_DIR."""
import os
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("BATTLE_URL", "http://localhost:3000")


def check(page, kind, mode, view):
    width = page.viewport_size["width"]
    story = kind == "story"
    ambush = kind == "ambush"
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(15000)
    expect.set_options(timeout=15000)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def tap(label):
        button(label).tap()

    def save():
        if story:
            data = page.context.storage_state()["origins"][0]["localStorage"]
            return next(entry["value"] for entry in data if entry["name"] == "legendsmith:story:the-pass-at-dusk")

    def menu_shot(name):
        dialog = page.get_by_role("dialog")
        expect(dialog).to_be_visible()
        assert dialog.evaluate("""el => {
            const box = el.getBoundingClientRect();
            return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
                [...el.querySelectorAll('a, button')].every(b => b.getBoundingClientRect().height >= 44);
        }""")
        if story and mode == "Easy" and (folder := os.getenv("SCREEN_DIR")):
            page.screenshot(path=f"{folder}/{width}-{view.split()[0]}-{name}.png")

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
        page.get_by_text(mode, exact=True).tap()
        tap("Begin the story")
        for _ in range(8):
            page.locator("button.dialogue").tap()
        tap("Hold the pass.")
        for _ in range(6):
            page.locator("button.dialogue").tap()
        tap("Begin battle")
    else:
        page.goto(BASE + ("/battle/bandit-ambush" if ambush else "/battle/hold-the-pass"))
        tap(mode)
    tap("To formation")
    page.locator("canvas").wait_for()
    pad = page.get_by_role("switch", name="Direction pad")
    other = "Top view" if view == "Diamonds" else "Diamonds"
    tap("Menu")
    expect(page.get_by_role("switch", name="Enemy reach")).to_have_count(0)
    expect(button("Restart battle")).to_have_count(0)
    expect(button("Leave battle")).to_have_count(0)
    tap(other)
    tap("Off")
    pad.tap()
    tap("Resume")
    # Move the first ally one row forward, then change view without resetting it.
    tap("Select")
    tap("Up")
    tap("Select")
    expect(button("Select")).to_have_attribute("aria-description", "Column 4, row 9")
    tap("Menu")
    tap(view)
    pad.tap()
    menu_shot("placement")
    tap("Resume")
    if view == "Diamonds":
        tap("Whole board")
    tile(3,8)
    expect(page.locator(".unit-info")).to_contain_text("You" if story else "Fighter")
    if ambush:
        expect(page.locator(".grid")).not_to_have_attribute("aria-label", re.compile("enemy "))
    tap("Start battle")
    expect(page.locator("strong.ally")).to_be_visible()
    before = save()
    if view == "Diamonds":
        tap("Whole board")
    if story:
        # Wound the hero by friendly fire and actually spend a Bandage.
        tile(6,9)
        tap("Skills")
        page.get_by_text("Flame Cross", exact=True).tap()
        tile(3,8)
        tap("Confirm")
        tap("Wait")
        tile(3,8)
        tap("Items")
        page.get_by_text("Bandage", exact=True).tap()
        tile(3,8)
        tap("Confirm")
        expect(page.locator(".event")).to_contain_text("Bandage")
    else:
        tile(3,8)
        tile(3,7)
        expect(button("Undo")).to_be_enabled()
    state = page.locator(".battle-stage").inner_text()
    tap("Menu")
    expect(button(view)).to_have_attribute("aria-pressed", "true")
    expect(button("Off")).to_have_attribute("aria-pressed", "true")
    menu_shot("fight")
    tap("Restart battle")
    expect(page.get_by_role("dialog").locator("p")).to_have_text(
        "Restart battle? Your progress in this fight will be lost.")
    expect(button("Stay")).to_be_focused()
    menu_shot("question")
    tap("Stay")
    expect(button("Menu")).to_be_focused()
    assert page.locator(".battle-stage").inner_text() == state
    assert save() == before

    tap("Menu")
    tap("Restart battle")
    tap("Restart")
    if ambush:
        expect(page.locator(".turn")).to_contain_text("Turn 1")
        expect(button("Start battle")).to_have_count(0)
        expect(button("Undo")).to_be_disabled()
        expect(page.locator("strong.ally")).to_be_visible()
    else:
        expect(button("Start battle")).to_be_visible()
    page.locator("canvas").wait_for()
    if view == "Diamonds":
        tap("Whole board")
    tile(3,8)
    expect(page.locator(".unit-info")).to_contain_text("You" if story else "Fighter")
    assert save() == before
    if not ambush:
        tap("Menu")
        page.get_by_role("link", name="Story" if story else "Battles", exact=True).tap()
        page.wait_for_url(BASE + ("/story/the-pass-at-dusk" if story else "/battle"))
        if story:
            expect(button("Begin battle")).to_be_visible()
            assert save() == before
    assert not errors, errors
    print(width, kind, mode, view, "passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for kind, mode in [("ambush", "Easy"), ("story", "Easy"), ("practice", "Standard"),
                               ("story", "Standard"), ("practice", "Easy")]:
                for view in ["Diamonds", "Top view"]:
                    phone = browser.new_page(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
                    try:
                        check(phone, kind, mode, view)
                    except Exception:
                        print(phone.locator("body").inner_text()[:900])
                        phone.screenshot(path="/tmp/menu-fail.png")
                        raise
                    phone.close()
        browser.close()
