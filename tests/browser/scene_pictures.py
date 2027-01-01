"""Run against a production server. Set SCREEN_DIR to keep the phone screenshots."""
import base64
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story"
long_line = ("Watch the ridge for a second lantern. If the light goes out, cross the bridge "
             "together and wait for the signal from the old tower.")
assert len(long_line) == 130


def check_line(dialogue):
    expect(dialogue).to_contain_text(long_line)
    expect(dialogue.locator(".more")).to_have_text("Tap to go on")
    assert dialogue.evaluate("""box => {
        const text = document.createRange()
        text.selectNodeContents(box.querySelector("strong").nextSibling)
        const hint = box.querySelector(".more").getBoundingClientRect()
        return text.getBoundingClientRect().bottom <= hint.top &&
            hint.bottom <= box.getBoundingClientRect().bottom && box.scrollWidth <= box.clientWidth
    }""")


def check_battle(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
    page.set_default_timeout(15000)
    story = json.loads(Path("tests/fixtures/ridge.json").read_text())
    story["schema_version"] = "1.11"
    story["scenes"][0]["picture"] = "pass_dusk"
    story["scenes"][0]["next"]["talk"]["start"][0]["text"] = long_line
    page.goto(base + "/playtest/tools")
    page.locator("#story-paste").fill(json.dumps(story))

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    tap("Load it")
    tap("Play from where I was")
    page.locator("button.dialogue").tap()
    expect(page.locator(".scene-picture")).to_be_visible()
    tap("Begin battle")
    expect(page.locator(".prepare")).to_be_visible()
    expect(page.locator(".scene-picture")).to_have_count(0)
    tap("To formation")
    page.locator("canvas").wait_for()
    tap("Start battle")
    box = page.locator(".battle-speech .dialogue")
    check_line(box)
    assert box.bounding_box()["height"] == (98 if width == 320 else 124)
    expect(page.locator(".scene-picture")).to_have_count(0)
    print("battle speech", width, flush=True)
    page.close()


def check(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
    page.set_default_timeout(10000)
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url.split("/")[-1]) if "/art/places/" in r.url else None)
    page.add_init_script("""window.fades = 0;
      document.addEventListener("animationstart", e => { if (e.animationName === "scene-in") window.fades++ })""")
    picture = page.locator(".scene-picture")
    dialogue = page.locator("button.dialogue")
    hint = dialogue.locator(".more")

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def loaded(name):
        expect(picture).to_be_visible()
        expect(picture.locator("img")).to_have_attribute("src", "/art/places/" + name)
        page.wait_for_timeout(350)
        assert picture.bounding_box() == dict(x=0, y=0, width=width, height=height)
        assert picture.evaluate("""el => el.ariaHidden === "true" && el.firstChild.alt === "" &&
            getComputedStyle(el).pointerEvents === "none" """)

    def inspect(label):
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{label}-{width}.png")
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight &&
            document.querySelector("main").scrollHeight <= innerHeight"""), label
        assert page.locator("main :is(button,a):visible").evaluate_all("""els => els.every(e =>
            e.offsetWidth >= 44 && e.offsetHeight >= 44 && e.getBoundingClientRect().bottom <= innerHeight)"""), label
        assert page.locator("main *:visible").evaluate_all("""els => els.every(e =>
            !e.innerText || parseFloat(getComputedStyle(e).fontSize) >= 12)"""), label
        assert not errors, errors
        print(label, width, flush=True)

    def start():
        page.goto(base + "/the-pass-at-dusk?begin")
        tap("Next")
        expect(picture).to_have_count(0)
        tap("Begin the story")
        loaded("pass_dusk.svg")
        expect(hint).to_have_text("Tap to go on")

    def choices():
        for _ in range(8):
            dialogue.tap()
        expect(dialogue).to_be_disabled()
        expect(hint).to_have_count(0)

    start()
    assert requests == ["pass_dusk.webp", "pass_dusk.svg"], requests
    assert page.evaluate("window.fades") == 1
    inspect("dusk")
    choices()
    inspect("choices")
    tap("Hold the pass.")
    for _ in range(6):
        dialogue.tap()
    expect(page.get_by_role("region", name="Battle ahead")).to_be_visible()
    assert requests == ["pass_dusk.webp", "pass_dusk.svg"]
    assert page.evaluate("window.fades") == 1
    inspect("battle")
    page.get_by_role("link", name="Camp first").tap()
    expect(page.get_by_role("heading", name="Camp")).to_be_visible()
    expect(picture).to_have_count(0)

    start()
    choices()
    tap("Fall back and bar the gate.")
    loaded("gate_night.svg")
    assert page.evaluate("window.fades") == 2
    inspect("gate")
    for _ in range(4):
        dialogue.tap()
    expect(page.locator(".ending")).to_be_visible()
    expect(picture).to_be_visible()

    page.emulate_media(reduced_motion="reduce")
    start()
    choices()
    tap("Send Mira ahead to warn the garrison.")
    loaded("pass_night.svg")
    assert page.evaluate("window.fades") == 0
    inspect("night")

    # Two identical scenes. Compare the rendered screen after a failed lookup to no lookup.
    file = json.loads(Path("tests/fixtures/places.json").read_text())
    opening = file["scenes"][0]
    opening.pop("remember")
    file["places"][0].pop("picture")
    opening["lines"] = [dict(speaker="char_player", expression="neutral", text=long_line)]
    closing = dict(type="chapter_end", recap=dict(chapter=1, title="The road", text="You made it."), scene="home")
    file["scenes"] = [
        opening,
        dict(opening, id="arrival", picture="absent", next=dict(type="goto", scene="city")),
        dict(opening, id="city", at="mossgate", next=closing),
        dict(file["scenes"][1], id="home", chapter="Two"),
    ]
    requests.clear()
    page.goto(base + "/playtest/tools")
    page.locator("#story-paste").fill(json.dumps(file))
    tap("Load it")
    tap("Play from where I was")
    expect(picture).to_have_count(0)
    assert requests == []
    check_line(dialogue)
    inspect("plain")
    plain = page.screenshot()
    dialogue.tap()
    page.wait_for_function("performance.getEntriesByType('resource').some(r => r.name.endsWith('absent.svg'))")
    expect(picture).to_have_count(0)
    assert requests == ["absent.webp", "absent.svg"]
    assert page.screenshot() == plain

    # A place can supply a WebP. Motion off also suppresses the fade.
    page.emulate_media(reduced_motion="no-preference")
    page.evaluate('localStorage.setItem("legendsmith:motion", "off")')
    pixel = page.evaluate("""document.createElement("canvas").toDataURL("image/webp").split(",")[1]""")
    page.route("**/mossgate.webp", lambda route: route.fulfill(body=base64.b64decode(pixel), content_type="image/webp"))
    dialogue.tap()
    loaded("mossgate.webp")
    dialogue.tap()
    expect(page.get_by_role("region", name="Chapter complete")).to_be_visible()
    expect(picture).to_be_visible()
    assert requests == ["absent.webp", "absent.svg", "mossgate.webp"]
    assert page.evaluate("window.fades") == 0
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for size in [(320, 568), (390, 844)]:
            check(browser, *size)
            check_battle(browser, *size)
        browser.close()
