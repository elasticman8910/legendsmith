"""Run against npm start, or set BATTLE_URL for another local test server."""
import os
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check(page):
    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def sheet(name):
        page.locator(".member-name b").get_by_text(name, exact=True).tap()
        expect(page.locator("header h1")).to_contain_text("Enemy " + name)

    def layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("""[...document.querySelectorAll('main button')].every(
            el => !el.getClientRects().length || el.getBoundingClientRect().height >= 44)""")

    def badge(name, letters):
        row = page.locator(".party-row").filter(has=page.get_by_role("checkbox", name=name, exact=True))
        expect(row.locator(".mini b")).to_have_text(letters)

    page.goto(os.environ.get("BATTLE_URL", "http://localhost:3000") + "/battle/the-proving-ground")
    tap("40")
    tap("Change enemy")
    sheet("Slayer")
    tap("Promote to Battlemage")
    expect(page.locator(".focus-summary")).to_contain_text("Attack + Magic")
    page.locator(".weapon-choice button").filter(has_text="Staff").tap()
    page.locator(".tree-choices button").filter(has_text="Magic").first.tap()
    expect(page.locator(".class-tree")).to_contain_text("Lightning Bolt")
    expect(page.get_by_text("Change focus", exact=True)).to_have_count(0)
    layout()
    tap("Enemy")
    badge("Battlemage", "BM")
    sheet("Assassin")
    tap("Promote to Beastmaster")
    options = page.locator(".beast-choice button")
    expect(options.filter(has_text=re.compile("^(Wolf|Bear|Hawk|Horse)"))).to_have_count(4)
    expect(options.filter(has_text=re.compile("^(Boar|Spider)"))).to_have_count(2)
    expect(options).to_have_count(6)
    page.locator(".beast-choice button").filter(has_text="Hawk").tap()
    layout()
    tap("Enemy")
    badge("Beastmaster", "BS")
    sheet("Beastmaster")
    expect(page.locator(".beast-choice [aria-pressed=true]")).to_contain_text("Hawk")
    tap("Enemy")
    tap("Default five")
    for name, letters in [("Slayer", "SL"), ("Guardian", "GD"), ("Assassin", "AS"),
                          ("Archmage", "AR"), ("Juggernaut", "JU")]:
        badge(name, letters)
    layout()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            page = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
            check(page)
            print(f"Passed {width}x{height}")
            page.close()
        browser.close()
