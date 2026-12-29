"""Run against npm start, or set BATTLE_URL to the local test server."""
import os
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check(page):
    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def party(*names):
        chips = page.locator(".lineup-chips > .ally")
        expect(chips).to_have_count(len(names))
        for i, name in enumerate(names):
            expect(chips.nth(i)).to_have_text(re.compile(re.escape(name) + r"$"))

    def layout(view):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), view
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{page.viewport_size['width']}-{view}.png", full_page=True)

    base = os.getenv("BATTLE_URL", "http://localhost:3000")
    page.goto(base + "/battle")
    expect(page.locator("nav a")).to_have_count(6)
    layout("list")
    page.locator('a[href="/battle/slay-the-brute"]').tap()
    expect(page.get_by_text("Level 10", exact=True).first).to_be_visible()
    expect(page.locator(".level-choice")).to_have_count(2)
    for name in ("Change enemy", "Default five", "Shuffle"):
        expect(page.get_by_role("button", name=name)).to_have_count(0)
    expect(page.locator(".enemy-picker .party-row")).to_have_count(5)
    party("Slayer", "Guardian", "Assassin", "Archmage")
    layout("prepare")
    page.locator(".member-name b").get_by_text("The Brute", exact=True).tap()
    expect(page.locator(".unit-details")).to_contain_text("Lv 13")
    expect(page.locator("header")).to_contain_text("Juggernaut")
    expect(page.locator(".enemy-skills")).to_contain_text("Body Slam")
    expect(page.get_by_role("button")).to_have_count(1)
    layout("enemy")
    tap("Prepare")
    tap("Change party")
    page.get_by_role("button", name=re.compile("^Slayer")).tap()
    tap("Undo")
    tap("Prepare")
    tap("Done")
    party("Fighter", "Guardian", "Assassin", "Archmage")
    tap("To formation")
    page.locator("canvas").wait_for()
    tap("Start battle")
    expect(page.get_by_role("button", name="Menu")).to_be_visible()
    page.locator("canvas").wait_for()
    layout("first-turn")
    assert page.evaluate("""() => {
      const lineup = JSON.parse(localStorage.getItem("legendsmith:lineup:slay-the-brute"));
      return lineup.level === 10 && lineup.lineup.length === 4 && lineup.enemy.size === 4
          && !localStorage.getItem("legendsmith:lineup:the-proving-ground");
    }""")
    page.reload()
    party("Fighter", "Guardian", "Assassin", "Archmage")
    layout("saved")
    tap("Change party")
    page.get_by_role("checkbox", name="Guardian", exact=True).tap()
    page.get_by_role("checkbox", name="Juggernaut", exact=True).tap()
    tap("Done")
    party("Fighter", "Assassin", "Archmage", "Juggernaut")
    layout("reserve")

    page.goto(base + "/battle/the-proving-ground")
    tap("10")
    expect(page.get_by_role("button", name="10", exact=True)).to_have_attribute("aria-pressed", "true")
    party("Fighter", "Guard", "Scout", "Mage")
    layout("proving-ground")
    for battle in ("the-rearguard", "the-burning-ford", "the-night-riders"):
        page.goto(base + "/battle/" + battle)
        expect(page.get_by_role("heading", name="Battle not found")).to_be_visible()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            page = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
            check(page)
            print(f"Passed {width}x{height}")
            page.close()
        browser.close()
