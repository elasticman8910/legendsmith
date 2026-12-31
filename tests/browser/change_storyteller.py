"""Exercise the private chat hand-over and compare the entire stored story."""
import os
from shutil import which
from playwright.sync_api import expect, sync_playwright

reader = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/the-pass-at-dusk"


def check(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    width = page.viewport_size["width"]
    page.set_default_timeout(20000)
    expect.set_options(timeout=20000)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def link(name):
        page.get_by_role("link", name=name, exact=True).tap()

    def save():
        return page.evaluate("JSON.parse(localStorage.getItem('legendsmith:story:the-pass-at-dusk'))")

    def inspect(name):
        assert not errors, errors
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight &&
            document.querySelector('main').scrollHeight <= innerHeight &&
            [...document.querySelectorAll('main *')].every(e =>
                !e.innerText || parseFloat(getComputedStyle(e).fontSize) >= 12)"""), name
        assert page.locator("main :is(button,textarea,a)").evaluate_all(
            "els => els.every(e => e.offsetWidth >= 44 && e.offsetHeight >= 44)"), name
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{name}-{width}.png")
        print(name, width, flush=True)

    page.goto(reader)
    button("Next").tap()
    button("Begin the story").tap()
    link("Notes")
    link("Speak")
    log = page.get_by_role("log")
    more = button("More")
    change = button("Change storyteller")
    ask = button("What should I do next?")
    box = page.get_by_role("textbox")
    box.fill("Let Mira tell me about the pass.")
    button("Send").tap()
    expect(log).to_contain_text("I hear you. It will shape what comes next.")
    original = save()
    assert original["storyteller"] == "dawn" and len(original["requests"]) == 1
    more.tap()
    expect(change).to_be_in_viewport(ratio=1)
    inspect("menu")
    log.locator(".request").tap()
    expect(change).to_have_count(0)
    more.tap()
    page.keyboard.press("Escape")
    expect(change).to_have_count(0)

    def open_card():
        more.tap()
        change.tap()
        expect(change).to_have_count(0)
        expect(ask).to_have_count(0)
        expect(box).to_have_count(0)
        expect(page.locator(".hint")).to_have_count(0)
        expect(page.get_by_role("region", name="Change storyteller?")).to_be_in_viewport(ratio=1)

    protest = "You would send me away? I have watched you since the first page."
    open_card()
    expect(log.locator(".reply").last).to_have_text(protest)
    expect(log.locator(".voice-option strong")).to_have_text(["Echo", "Ink", "Hush", "Fate"])
    inspect("card")
    button("Stay with Dawn").tap()
    expect(log.locator(".reply").last).to_have_text("Good. I had not finished watching.")
    expect(ask).to_be_visible()
    assert save() == original

    box.fill("A question for later")
    open_card()
    button("Echo the Bard").tap()
    expect(page.get_by_role("heading", name="Echo", exact=True)).to_be_visible()
    expect(page.get_by_text("the Bard · private")).to_be_visible()
    expect(box).to_have_accessible_name("Ask or tell Echo")
    expect(box).to_have_attribute("placeholder", "Ask or tell Echo…")
    expect(box).to_have_value("A question for later")
    expect(page.locator(".hint")).to_contain_text("4 of 5")
    assert save() == dict(original, storyteller="echo")
    assert log.locator("p").all_text_contents()[-4:] == [
        protest, "Go, then. I will still be watching. I always am.",
        "Echo now tells your story", "Ah, my favourite listener. What shall we do with the tale?",
    ]
    expect(log.locator("p").last).to_be_in_viewport(ratio=1)
    expect(log).to_contain_text("I hear you. It will shape what comes next.")
    inspect("handover")

    for request in ["Keep watch.", "Find the road.", "Where is the bell?", "Ring it."]:
        box.fill(request)
        button("Send").tap()
    expect(box).to_be_disabled()
    expect(log).to_contain_text("Consider it woven in.")
    exhausted = save()
    ask.tap()
    open_card()
    button("Fate the Destinykeeper").tap()
    expect(box).to_be_disabled()
    expect(page.locator(".hint")).to_contain_text("0 of 5")
    expect(log.locator("p").last).to_have_text("Hey. What do you need?")
    assert save() == dict(exhausted, storyteller="fate")
    ask.tap()
    expect(log.locator(".answer")).to_have_count(1)
    expect(log.locator("p").last).to_contain_text("Nothing is stopping you")
    link("Notes")
    expect(page.locator(".speaker")).to_contain_text("Fate")
    link("Speak")
    expect(log.locator(".reply").first).to_have_text("Hey. What do you need?")
    expect(log).not_to_contain_text(protest)
    expect(log.locator(".divider")).to_have_count(0)
    expect(log.locator(".request")).to_have_count(5)
    expect(log.locator(".reply").last).to_contain_text("That is five for this chapter.")

    link("Notes")
    link("Story")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    button("Send Mira ahead to warn the garrison.").tap()
    for _ in range(5):
        page.locator("button.dialogue").tap()
    link("Notes")
    link("Speak")
    expect(ask).to_be_visible()
    assert save()["finished"]
    expect(more).to_have_count(0)
    assert not errors, errors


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
