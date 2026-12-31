"""Use Chromium against the production server, optionally writing phone captures."""
import json
import os
import re
from shutil import which
from playwright.sync_api import expect, sync_playwright
from turn_helpers import confirm_end

BASE = os.getenv("BATTLE_URL", "http://localhost:3000")


def check(page):
    width = page.viewport_size["width"]
    page.set_default_timeout(30000)
    expect.set_options(timeout=30000)

    def capture(name):
        page.wait_for_timeout(200)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        if folder := os.getenv("SCREEN_DIR"):
            page.screenshot(path=f"{folder}/{width}-{name}.png", full_page=True)
        print(width, name, flush=True)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def tap(name):
        button(name).tap()

    def saved():
        entries = page.context.storage_state()["origins"][0]["localStorage"]
        return json.loads(next(e["value"] for e in entries if e["name"] == "legendsmith:story:the-pass-at-dusk"))

    def start():
        tap("To formation")
        page.locator("canvas").wait_for()
        tap("Start battle")
        expect(button("Menu")).to_be_visible()

    def lose():
        for _ in range(10):
            end = button("End turn")
            page.locator("button:enabled").filter(has_text="End turn").or_(button("Continue story")).first.wait_for()
            if button("Continue story").is_visible():
                return
            end.tap()
            confirm_end(page)
            page.wait_for_timeout(300)
        raise AssertionError("Waiting should lose this encounter")

    page.goto(BASE + "/story/the-pass-at-dusk")
    tap("Next")
    expect(page.get_by_role("radio").last).to_be_checked()
    capture("start")
    page.get_by_text("Easy", exact=True).tap()
    tap("Begin the story")
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    tap("Begin battle")
    expect(page.get_by_text("Level 5", exact=True)).to_be_visible()
    expect(page.get_by_role("group", name="Level")).to_have_count(0)
    expect(page.locator(".party-row")).to_have_count(4)
    capture("prepare")
    page.locator(".party-row").first.locator("button").first.tap()
    tap("Bow")
    tap("Slot 1: Bandage")
    tap("Empty")
    tap("Slot 2: Healing Draught")
    page.locator(".slot-options button").filter(has_text="Bandage").tap()
    expect(button("Slot 2: Bandage")).to_be_visible()
    capture("sheet")
    tap("Prepare")
    before = saved()
    assert before["setups"] == []
    start()
    capture("first-turn")
    after = saved()
    hero = next(s["setup"] for s in after["setups"] if s["character"] == "char_player")
    assert hero["items"] == [None, "bandage"] and hero["weapon"] == "bow"
    assert after["bag"] == before["bag"]
    page.reload()
    tap("Begin battle")
    page.locator(".party-row").first.locator("button").first.tap()
    expect(button("Bow")).to_have_attribute("aria-pressed", "true")
    expect(button("Slot 2: Bandage")).to_be_visible()
    tap("Prepare")
    capture("reload")
    start()
    lose()
    tap("Try again")
    expect(button("Start battle")).to_be_visible()
    assert saved()["bag"] == before["bag"]
    capture("retry")
    tap("Start battle")
    lose()
    tap("Continue story")
    expect(page.locator("button.dialogue")).to_be_visible()
    assert saved()["bag"] == before["bag"] and len(saved()["battles"]) == 1
    capture("continued")
    previous = saved()
    assert previous["mode"] == "easy" and previous["scene_id"] == "hold_defeat"
    page.get_by_role("link", name="Stories").tap()
    capture("list")
    tap("Start over")
    tap("Start over")
    tap("Next")
    expect(button("Begin the story")).to_be_visible()
    page.get_by_role("link", name="Stories").tap()
    expect(button("Continue")).to_be_visible()
    assert saved() == previous

    for battle in ["bandit-ambush", "protect-the-villager"]:
        page.goto(BASE + "/story/playtest/tools")
        instruction = dict(type="battle", battle=battle, chapter=1, lineup={"max": 3}, victory="done", defeat="done")
        if battle == "protect-the-villager":
            instruction["guests"] = ["villager"]
        story = dict(schema_version="1.7", id="try", title="The road", description="A test", start=battle,
                     characters=[dict(id="lead", name="Lead")],
                     party=[dict(character="lead", protagonist=True, unit="unit_scout", weapon="bow")],
                     scenes=[dict(id=battle, chapter="One", place="Road", lines=[dict(speaker=None, text="Halt.")],
                                  next=instruction), dict(id="done",chapter="One",place="Road",lines=[dict(speaker=None,text="Over.")],next=dict(type="end",ending="Done"))])
        page.locator("#story-paste").fill(json.dumps(story))
        with page.expect_response(re.compile("/api/playtest")) as response:
            tap("Load it")
        assert response.value.ok, response.value.text()
        tap("Play from where I was")
        page.locator("button.dialogue").tap()
        tap("Begin battle")
        expect(button("To formation")).to_be_visible()
        if battle == "bandit-ambush":
            for text in [page.content(), response.value.text()]:
                assert not re.search("bandit_leader|Bandit Leader|Bandit Cutthroat|joins_at|level_offset", text)
            expect(page.get_by_text("You cannot see the enemy.", exact=True)).to_be_visible()
        else:
            expect(page.get_by_text("Joining you: Villager")).to_be_visible()
        capture(battle)
        start()
        capture(battle + "-turn")

    page.goto(BASE + "/battle/hold-the-pass")
    expect(button("Standard")).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("group", name="Party size")).to_be_visible()
    start()
    capture("practice")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844)]:
            phone = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
            try:
                check(phone)
            except Exception:
                print(phone.locator("body").inner_text()[-900:])
                raise
            phone.close()
        browser.close()
