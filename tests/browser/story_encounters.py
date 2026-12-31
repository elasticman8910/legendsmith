"""Exercise a pasted encounter and a catalog battle on the production server."""
import json
import os
import re
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright, expect
from turn_helpers import confirm_end

base = os.getenv("BATTLE_URL", "http://localhost:3000")
fixture = Path(__file__).parents[1] / "fixtures" / "ridge.json"


def exercise(page, view, case):
    width = page.viewport_size["width"]
    print(width, view, case, flush=True)
    page.set_default_timeout(14000)
    page.add_init_script("""const draw = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(22) : draw(a);""")
    page.add_init_script(f"""localStorage.setItem("legendsmith:view", "{view}");
        localStorage.setItem("legendsmith:motion", "off")""")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def check(name):
        page.wait_for_timeout(150)
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{view}-{name}.png")

    if case == "practice":
        page.goto(base + "/battle/hold-the-pass")
        page.locator(".enemy-picker .party-row").first.locator("button").tap()
        expect(page.locator(".unit-details")).to_contain_text("Bandit Raider")
        check("details")
        tap("Prepare")
    elif case == "story":
        page.goto(base + "/story/the-pass-at-dusk")
        tap("Next")
        tap("Begin the story")
        for _ in range(8):
            page.locator("button.dialogue").tap()
        tap("Hold the pass.")
        for _ in range(6):
            page.locator("button.dialogue").tap()
        expect(page.locator(".fight")).to_contain_text("Bandit Raider")
        check("hold")
        tap("Begin battle")
        expect(page.locator(".prepare")).to_contain_text("Bandit Raider x2")
    else:
        story = json.loads(fixture.read_text())
        battle = story["scenes"][0]["next"]
        fight = battle["encounter"]
        if case != "survive":
            fight["goal"] = {"type": case}
            fight["ambush"] = case == "defeat_all"
            fight["difficulty"] = "hard"
            battle["lineup"]["max"] = 6
            story["party"][0]["unit"] = "unit_class_mage"
            battle["talk"]["during"].append(dict(when={"down":"traveller"},lines=[
                dict(speaker="watch",expression="neutral",text="You have fallen.")]))
        page.goto(base + "/story/playtest/tools")
        page.locator("#story-paste").fill(json.dumps(story))
        with page.expect_response(re.compile("/api/playtest")) as response:
            tap("Load it")
        assert response.value.ok, response.value.text()
        tap("Play from where I was")
        page.locator("button.dialogue").tap()
        expect(page.locator(".fight")).to_contain_text(fight["title"])
        check(case + "-ahead")
        if case == "survive":
            tap("Skip battle TEST")
            expect(page.locator("dialog")).to_contain_text("Others in this fight")
            check("skip")
            tap("Cancel")
        if fight["ambush"]:
            expect(page.locator(".fight")).not_to_contain_text("Bandit Captain")
        tap("Begin battle")
        expect(page.locator(".prepare")).to_contain_text(fight["title"])
        if fight["ambush"]:
            expect(page.locator(".prepare")).not_to_contain_text("Bandit Captain")
        check(case + "-prepare")
    tap("To formation")
    page.locator("canvas").wait_for()
    check(case + "-placement")
    if case == "defeat_all":
        expect(page.locator(".formation")).not_to_contain_text("Bandit Captain")
    tap("Start battle")
    if case in ["story", "practice"]:
        page.locator(".battle:not(.formation)").wait_for()
        check(case + "-battle")
        return
    line = page.locator(".battle-speech .dialogue")
    expect(line).to_contain_text("Varkas")
    check(case + "-start")
    line.tap()
    seen = []
    for _ in range(80):
        page.wait_for_timeout(100)
        if line.is_visible():
            text = line.inner_text()
            assert text not in seen
            seen.append(text)
            check(case + "-line-" + str(len(seen)))
            line.tap()
        elif page.locator(".turn-panel:not([inert]) button:enabled").filter(has_text="End turn").count() and not line.is_visible():
            page.locator(".turn-panel:not([inert]) button:enabled").filter(has_text="End turn").tap()
            confirm_end(page)
        elif page.get_by_text("Game over", exact=True).count() or page.get_by_text("Continue story", exact=True).count():
            break
        else:
            page.wait_for_timeout(450)
    print(seen, flush=True)
    assert not errors, errors
    if case == "survive":
        assert "Behind me" in str(seen) and "We made it" in str(seen)
    else:
        assert "ridge is ours" in str(seen)
    return str(seen)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320,568), (390,844)]:
            for view in ["top","diamonds"]:
                seen = ""
                for case in ["survive","defeat_all","defeat_leader","practice","story"]:
                    phone = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
                    try:
                        seen += exercise(phone, view, case) or ""
                    except Exception:
                        print(phone.locator("body").inner_text()[-850:])
                        raise
                    phone.close()
                assert "cracked" in seen and "fallen" in seen
        browser.close()
