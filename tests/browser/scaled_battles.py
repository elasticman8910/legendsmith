"""Run against npm start with optional BATTLE_URL and SCREEN_DIR."""
import os
from shutil import which

from playwright.sync_api import expect, sync_playwright
from turn_helpers import confirm_end


def check(page):
    base = os.getenv("BATTLE_URL", "http://localhost:3000")
    width = page.viewport_size["width"]
    page.set_default_timeout(20000)
    expect.set_options(timeout=20000)

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def choose(group, value):
        button = page.get_by_role("group", name=group, exact=True).get_by_role("button", name=str(value), exact=True)
        button.tap()
        expect(button).to_have_attribute("aria-pressed", "true")

    def capture(name):
        page.wait_for_timeout(150)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{name}.png", full_page=True)
        print(width, name, flush=True)

    def start(name):
        tap("To formation")
        page.locator("canvas").wait_for()
        capture(name + "-formation")
        tap("Start battle")
        expect(page.get_by_role("button", name="Menu", exact=True)).to_be_visible()
        page.locator("canvas").wait_for()
        if page.locator("strong.ally").count():
            tap("End turn")
            confirm_end(page)
        expect(page.locator("strong.enemy")).to_be_visible()
        capture(name + "-enemy")

    for battle in ["hold-the-pass", "bandit-ambush", "protect-the-villager", "the-ember-circle", "slay-the-brute"]:
        page.goto(base + "/battle/" + battle)
        expect(page.get_by_role("group", name="Party size")).to_be_visible()
        if battle == "hold-the-pass":
            choose("Party size", 3)
            expect(page.locator(".enemy-picker .party-row")).to_have_count(4)
            expect(page.locator(".lineup-chips > .ally")).to_have_count(3)
            capture("size-3")
            choose("Party size", 6)
            expect(page.locator(".enemy-picker .party-row")).to_have_count(7)
            expect(page.locator(".lineup-chips > .ally")).to_have_count(3)
            capture("size-6")
            choose("Level", 10)
            expect(page.locator(".lineup-chips")).to_contain_text("Slayer")
            page.get_by_text("Bandit Archer", exact=True).tap()
            expect(page.locator("header")).to_contain_text("Ranger")
            expect(page.locator(".unit-details")).to_contain_text("Bow")
            tap("Prepare")
        elif battle == "bandit-ambush":
            for n in (3, 4, 5, 6):
                choose("Party size", n)
                expect(page.get_by_text("You cannot see the enemy.", exact=True)).to_be_visible()
                assert "bandit_cutthroat" not in page.content()
                assert "Bandit Leader" not in page.content()
        elif battle == "protect-the-villager":
            expect(page.get_by_text("all party members are out", exact=False)).to_be_visible()
            expect(page.get_by_text("Joining you: Villager")).to_be_visible()
            expect(page.locator(".lineup-chips > .ally")).to_have_count(4)
        capture(battle)
        start(battle)
        if battle == "hold-the-pass":
            page.reload()
            for group, value in [("Party size", "6"), ("Level", "10")]:
                expect(page.get_by_role("group", name=group).locator('[aria-pressed="true"]')).to_have_text(value)
            expect(page.locator(".lineup-chips > .ally")).to_have_count(3)
            capture("reload")

    page.goto(base + "/story/the-pass-at-dusk")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    tap("Begin battle")
    expect(page.get_by_text("To formation")).to_be_visible()
    expect(page.locator(".level-choice")).to_have_count(0)
    capture("story-hold")
    start("story-hold")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            phone = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
            check(phone)
            phone.close()
        browser.close()
