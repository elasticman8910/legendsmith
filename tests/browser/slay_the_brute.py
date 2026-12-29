"""Run against npm start, or set BATTLE_URL to the local test server."""
import os
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check(page):
    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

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
    expect(page.locator(".level-choice")).to_have_count(0)
    for name in ("Change enemy", "Default five", "Shuffle"):
        expect(page.get_by_role("button", name=name)).to_have_count(0)
    expect(page.locator(".enemy-picker .party-row")).to_have_count(5)
    layout("prepare")
    page.locator(".member-name b").get_by_text("The Brute", exact=True).tap()
    expect(page.locator(".unit-details")).to_contain_text("Lv 13")
    expect(page.locator("header")).to_contain_text("Juggernaut")
    expect(page.locator(".enemy-skills")).to_contain_text("Body Slam")
    expect(page.get_by_role("button")).to_have_count(1)
    layout("enemy")
    tap("Prepare")
    tap("To formation")
    page.locator("canvas").wait_for()
    tap("Start battle")
    expect(page.get_by_role("button", name="Menu")).to_be_visible()
    page.locator("canvas").wait_for()
    layout("first-turn")
    assert page.evaluate("""() => {
      const lineup = JSON.parse(localStorage.getItem("legendsmith:lineup:slay-the-brute"));
      return lineup.level === 10 && lineup.lineup.length === 4 && !lineup.enemy
          && !localStorage.getItem("legendsmith:lineup:the-proving-ground");
    }""")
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
