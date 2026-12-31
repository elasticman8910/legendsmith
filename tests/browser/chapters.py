"""Read and edit a closed chapter, then ask for help with no requests left."""
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/playtest"
fixture = Path("tests/fixtures/chapters.json")


def check(page):
    width = page.viewport_size["width"]
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.set_default_timeout(20000)
    expect.set_options(timeout=20000)

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def link(name):
        page.get_by_role("link", name=name, exact=True).tap()

    def inspect(name):
        page.wait_for_timeout(150)
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{name}-{width}.png")
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight &&
            [...document.querySelectorAll('main, .chapter-complete')].every(e => e.scrollHeight <= e.clientHeight)""")
        assert page.locator("main :is(button,a,textarea)").evaluate_all("""els => els.every(e =>
            e.offsetWidth >= 44 && e.offsetHeight >= 44 && e.getBoundingClientRect().bottom <= innerHeight)""")
        assert page.locator("main *").evaluate_all("""els => els.every(e => !e.innerText ||
            parseFloat(getComputedStyle(e).fontSize) >= 12)""")
        assert not errors, errors
        print(name, width, flush=True)

    page.goto(base + "/tools")
    page.locator("#story-paste").fill(fixture.read_text())
    tap("Load it")
    page.locator("#jump-scene").select_option("bell")
    tap("Jump")
    expect(page.get_by_text("Jumped to bell.")).to_be_attached()
    tap("Play from where I was")
    for _ in range(2):
        page.locator("button.dialogue").tap()
    card = page.get_by_role("region", name="Chapter complete")
    expect(card).to_contain_text("Chapter 1 complete")
    page.reload()
    expect(card).to_contain_text("Ash and Roots")
    expect(page.locator(".pin, button.dialogue")).to_have_count(0)
    expect(page.get_by_role("link", name="Camp")).to_be_visible()
    inspect("chapter")
    link("Notes")
    expect(page.locator(".chapter")).to_contain_text("Chapter 1 - Ash and Roots")
    link("Speak")
    for text in ["Remember the tower.", "Ask about the smoke.", "Give Dace a chance.",
                 "Let the bells answer.", "Tell me who heard us."]:
        page.locator("textarea").fill(text)
        tap("Send")
    expect(page.locator("textarea")).to_be_disabled()
    for _ in range(2):
        tap("What should I do next?")
    log = page.get_by_role("log")
    expect(log.locator(".answer")).to_have_count(1)
    expect(log.locator("p").last).to_contain_text("A chapter has closed behind you.")
    expect(log.locator(".answer")).to_be_in_viewport(ratio=1)
    expect(log).not_to_contain_text("What can help")
    inspect("help")
    link("Notes")
    link("Story")
    link("Edit recap")
    long_text = (
        "I gripped the rope while the smoke climbed the tower. The bell was heavier than I "
        "thought. Hesta put her hands over mine, and together we pulled. We heard nothing at "
        "first but the wings of startled birds. Then a second bell answered from the ridge, and "
        "a third from the far side of the valley. By dusk the path was full of people carrying "
        "lanterns. Tomorrow the council will ask who called them home."
    )
    assert len(long_text) == 400
    page.locator("#note-text").fill(long_text)
    tap("Save")
    expect(card.locator("p")).to_have_text(long_text)
    inspect("long")
    page.reload()
    expect(card.locator("p")).to_have_text(long_text)
    tap("Next chapter")
    expect(page.locator(".turn")).to_contain_text("Chapter 2 - Roots")
    expect(page.locator("button.dialogue")).to_contain_text("The council gathers.")
    link("Notes")
    link("Speak")
    expect(page.locator("textarea")).to_be_enabled()
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
            try:
                check(page)
            except Exception:
                print(page.url, page.locator("body").inner_text()[:800])
                raise
            finally:
                page.close()
