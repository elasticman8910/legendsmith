"""Check the local storyteller on both phone sizes against a production build."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/"
reader = base + "the-pass-at-dusk"


def check(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    width = page.viewport_size["width"]
    page.set_default_timeout(15000)
    expect.set_options(timeout=15000)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def link(name):
        page.get_by_role("link", name=name, exact=True).tap()

    def inspect(name):
        page.wait_for_timeout(150)
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{name}.png")
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight &&
            [...document.querySelectorAll('.story-start section, main')].every(e => e.scrollHeight <= e.clientHeight)"""), name
        assert page.locator("main :is(button,a,label,textarea)").evaluate_all(
            "els => els.every(e => e.offsetHeight >= 44 && e.offsetWidth >= 44)"), name
        assert not errors, errors
        print(width, name, flush=True)

    def save(slug="the-pass-at-dusk"):
        return page.evaluate("slug => JSON.parse(localStorage.getItem('legendsmith:story:' + slug))", slug)

    page.goto(reader + "/storyteller")
    expect(page).to_have_url(reader)
    radios = page.get_by_role("radio")
    expect(radios).to_have_count(5)
    expect(radios.first).to_be_checked()
    inspect("voices")
    page.get_by_text("Echo", exact=True).tap()
    button("Next").tap()
    expect(radios.last).to_be_checked()
    inspect("difficulty")
    page.get_by_text("Easy", exact=True).tap()
    button("Back").tap()
    expect(radios.nth(1)).to_be_checked()
    button("Next").tap()
    expect(radios.first).to_be_checked()
    assert not save()
    page.get_by_text("Standard", exact=True).tap()
    button("Begin the story").tap()
    link("Notes")
    expect(page.locator(".speaker")).to_contain_text("the Bard")
    expect(page.get_by_text("? ? ? ?", exact=True)).to_be_visible()
    inspect("chapters")
    button("Items").tap()
    expect(page.locator(".list")).to_contain_text("Aldric's shield")
    expect(page.locator(".list")).not_to_contain_text("Bag")
    expect(page.locator(".list")).not_to_contain_text("Item notes")
    expect(button("Add a note")).to_be_visible()
    inspect("items")
    button("Story").tap()
    link("Speak")
    ask = button("What should I do next?")
    box = page.get_by_placeholder("Ask or tell Echo…")
    send = button("Send")
    expect(send).to_be_disabled()
    ask.tap()
    ask.tap()
    expect(page.locator(".reply")).to_have_count(2)
    box.fill("x" * 250)
    expect(page.get_by_text("250 / 300")).to_be_visible()
    inspect("counter")
    box.fill("  Find  the\n  bell. ")
    send.tap()
    expect(page.locator(".request")).to_have_text("Find the bell.")
    expect(page.locator(".reply").last).to_have_text("Oh, that is good. I am stealing it.")
    expect(box).to_have_value("")
    inspect("request")
    page.reload()
    expect(page.locator(".reply")).to_have_count(2)
    for i in range(4):
        box.fill(f"Request {i + 2}")
        send.tap()
    expect(box).to_be_disabled()
    expect(send).to_be_disabled()
    expect(page.locator(".reply").last).to_contain_text("Five requests")
    expect(page.locator(".reply").nth(4)).to_have_text("Oh, that is good. I am stealing it.")
    inspect("limit")
    link("Notes")
    link("Story")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    button("Hold the pass.").tap()
    for _ in range(6):
        page.locator("button.dialogue").tap()
    link("Notes")
    expect(page.get_by_text("You are here")).to_be_visible()
    link("Speak")
    ask.tap()
    expect(page.get_by_role("log")).to_contain_text("To win: survive until the end of turn 8.")
    link("Notes")
    link("Story")
    button("Begin battle").tap()
    expect(page.locator(".party-row")).to_have_count(4)
    link("Story")
    page.reload()
    link("Notes")
    link("Speak")
    ask.tap()
    expect(page.get_by_text("What can help")).to_be_visible()
    expect(page.locator(".suggestion b")).to_have_text(["Camp", "Easier difficulty", "Story mode"])
    assert save()["tried"] == "hold" and len(save()["requests"]) == 5
    inspect("help")
    link("Open")
    expect(page).to_have_url(reader + "/camp")

    previous = save()
    page.goto(base.rstrip("/"))
    button("Start over").tap()
    button("Start over").tap()
    page.get_by_text("Fate", exact=True).tap()
    button("Next").tap()
    link("Stories")
    assert save() == previous

    page.goto(base + "playtest/tools")
    page.locator("#story-paste").fill(Path("data/stories/the_pass_at_dusk.json").read_text())
    button("Load it").tap()
    expect(button("Dawn")).to_have_attribute("aria-pressed", "true")
    expect(button("Dawn")).to_be_enabled()
    assert page.locator(".voices button").evaluate_all(
        "els => els.length === 5 && els.every(e => e.offsetWidth >= 44 && e.offsetHeight >= 44)")
    button("Ink").tap()
    button("Play from where I was").tap()
    link("Notes")
    link("Speak")
    page.get_by_placeholder("Ask or tell Ink…").fill("Remember this.")
    send.tap()
    expect(page.get_by_text("Noted.", exact=True)).to_be_visible()
    page.goto(base + "playtest/tools")
    page.on("dialog", lambda dialog: dialog.accept())
    button("Start over").tap()
    expect(page.get_by_text("Started over.")).to_be_attached()
    assert save("playtest")["storyteller"] == "ink" and save("playtest")["requests"] == []
    page.locator("#jump-scene").select_option("runner")
    button("Jump").tap()
    expect(page.get_by_text("Jumped to runner.")).to_be_attached()
    button("Play from where I was").tap()
    for _ in range(5):
        page.locator("button.dialogue").tap()
    link("Notes")
    expect(page.get_by_text("? ? ? ?", exact=True)).to_have_count(0)
    link("Speak")
    expect(page.get_by_placeholder("Ask or tell Ink…")).to_be_disabled()
    ask.tap()
    expect(page.get_by_role("log")).to_contain_text("The record is complete.")
    inspect("finished")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            phone = browser.new_page(viewport=dict(width=w, height=h), is_mobile=True, has_touch=True)
            try:
                check(phone)
            except Exception:
                print(phone.url, phone.locator("body").inner_text()[:800])
                raise
            finally:
                phone.close()
