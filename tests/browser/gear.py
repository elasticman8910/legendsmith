"""Run against a production build with test tools. Set SCREEN_DIR to refresh phone captures."""
import json
import os
from pathlib import Path
from shutil import which

from playwright.sync_api import expect, sync_playwright

reader = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/the-pass-at-dusk"
key = "legendsmith:story:the-pass-at-dusk"
weapons = json.loads(Path("data/weapons.json").read_text())["weapons"]
green = "rgb(150, 231, 174)"


def run(page):
    page.set_default_timeout(30000)
    width = page.viewport_size["width"]
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()

    def saved():
        return page.evaluate("k => JSON.parse(localStorage.getItem(k))", key)

    def camp(state):
        page.evaluate("([k,s]) => localStorage.setItem(k, JSON.stringify(s))", [key, state])
        page.goto(reader + "/camp")
        page.locator(".camp-member").first.wait_for()

    def check(name, full=False):
        page.wait_for_timeout(200)
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        issues = page.locator("main *").evaluate_all("""els => els.filter(e => {
          const {width, height} = e.getBoundingClientRect();
          return width && height && ((e.matches("button,a") && height < 44) ||
            ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
              && parseFloat(getComputedStyle(e).fontSize) < 12));
        }).map(e => e.outerHTML.slice(0,100))""")
        assert not issues, (name, issues)
        print(width, name, flush=True)
        if width == 320 and (folder := os.getenv("SCREEN_DIR")):
            page.screenshot(path=f"{folder}/{name}.png", full_page=full)

    def icon(row):
        return row.locator(".slot-art path").first.get_attribute("d")

    def check_gains(rows):
        gains = rows.locator("small.gear-gain")
        assert gains.count() > 0
        for line in gains.all():
            expect(line).to_have_css("color", green)
        for other in rows.locator("small:not(.gear-gain)").all():
            expect(other).to_have_css("color", "rgb(189, 181, 161)")

    page.goto(reader)
    tap("Next")
    tap("Begin the story")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    tap("Skip battle TEST")
    tap("Continue story")
    page.locator(".results").wait_for()
    state = saved()
    # Hold the same Watch notice and reward fixed while changing only the Scout's weapon.
    state["quests"]["board"] = [
        dict(quest="the-bell-must-ring", size=4, level=6, days=3, piece="bow:fine"),
        dict(quest="the-ferrymans-killer", size=3, level=6, days=1, piece="sword:fine"),
        dict(quest="the-grain-thieves", size=4, level=6, days=1, piece="staff:fine"),
    ]
    state["gear"] = [dict(piece=w["id"] + ":fine", count=1) for w in weapons]
    state["gear"].append(dict(piece="unit_fighter:fine", count=1))
    state["setups"] = [dict(character="char_player", setup={"weapon": "sword"}, loadouts=[],
                            worn=dict(weapon="sword:fine", armor="unit_fighter:fine"))]
    camp(state)
    members = page.locator(".camp-member")
    sword, bow, staff = [icon(members.nth(i)) for i in [0, 2, 3]]
    check("camp")
    tap("Rest for a day")
    stay = page.get_by_role("button", name="Stay up", exact=True)
    stay.wait_for()
    color = stay.evaluate("b => getComputedStyle(b).color")
    check("rest")
    stay.tap()
    members.first.tap()

    def sheet(prefix):
        rows = page.locator(".equipment .slot-line > .piece-row")
        expect(rows).to_have_count(4)
        assert icon(rows.first) == sword
        check_gains(rows)
        check("unit" if not prefix else "prepare")
        rows.first.tap()
        picker = page.get_by_role("dialog")
        close = picker.get_by_role("button", name="Close")
        expect(close).to_have_css("color", color)
        check_gains(picker)
        assert icon(picker.locator(".piece-row").filter(has_text="Fine bow")) == bow
        assert icon(picker.locator(".piece-row").filter(has_text="Plain, always there").last) == bow
        check(prefix + "choose")
        close.tap()
        expect(picker).to_have_count(0)

    sheet("")
    tap("Camp")
    tap("Stash")
    stock = page.locator("section").filter(has_text="Weapons").locator(".piece-row")
    expect(stock).to_have_count(len(weapons))
    paths = {w["id"]: icon(row) for w, row in zip(weapons, stock.all())}
    assert all(paths.values()) and len(set(paths.values())) == len(weapons)
    assert [paths[k] for k in ("sword", "bow", "staff")] == [sword, bow, staff]
    check("stash")
    stock.last.evaluate("e => e.scrollIntoView({block: 'center'})")
    check("stash-more")

    tap("Quests")
    page.locator(".quest-board button").filter(has_text="The Bell Must Ring").tap()
    page.get_by_role("link", name="Choose party").tap()
    page.locator(".party-row button").first.tap()
    sheet("prepare-")
    tap("Prepare")
    page.get_by_role("link", name="Back").tap()
    page.locator(".notice").wait_for()

    state["gear"] = []
    state["setups"] = []
    for holder in [True, False]:
        if not holder:
            state["setups"].append(dict(character="char_mira", setup={"weapon": "daggers"}, loadouts=[]))
        camp(state)
        tap("Quests")
        page.locator(".quest-board button").filter(has_text="The Bell Must Ring").tap()
        reward = page.locator(".reward")
        for screen in ("quest", "found"):
            expect(reward).to_contain_text("Fits You, Mira")
            assert icon(reward) == bow
            if holder:
                expect(reward).to_contain_text("Attack +2.0 on Mira")
                check_gains(reward)
            else:
                expect(reward).not_to_contain_text("better than worn")
                expect(reward.locator(".gear-gain")).to_have_count(0)
            check(screen + ("" if holder else "-stash"), True)
            if screen == "quest":
                tap("TEST Skip: done")
                page.locator(".results .reward").wait_for()
        if holder:
            tap("Put on")
            expect(reward).to_contain_text("Worn by Mira")
            assert saved()["setups"][0]["worn"]["weapon"] == "bow:fine"
        else:
            expect(reward).to_contain_text("In the stash")
            expect(reward.locator("button")).to_have_count(0)
        assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            phone = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
            run(phone)
            phone.close()
