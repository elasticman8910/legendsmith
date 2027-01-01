"""Camp and quest Prepare in two phone sizes. Run on a production build with test tools."""
import json
import os
from pathlib import Path
from shutil import which

from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
expect.set_options(timeout=30000)


def run(page, slug):
    reader = base + "/story/" + slug
    key = "legendsmith:story:" + slug
    width = page.viewport_size["width"]
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:view","top"); localStorage.setItem("legendsmith:motion","off")')
    page.set_default_timeout(30000)

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def camp():
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key, state])
        page.goto(reader + "/camp")
        page.locator(".camp-member").first.wait_for()

    def check(name):
        page.wait_for_timeout(200)
        assert not errors, errors
        print(width, slug, name, flush=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        issues = page.locator("main *").evaluate_all("""els => els.filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,label') && b.height<44) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, issues
        if width == 320 and (folder := os.getenv("SCREEN_DIR")) and (slug == "playtest") == (name == "borrow"):
            page.screenshot(path=f"{folder}/{name}.png", full_page=name in ("unit", "prepare", "borrow"))

    if slug == "playtest":
        page.goto(reader + "/tools")
        story = json.loads(Path("data/stories/the_pass_at_dusk.json").read_text())
        next(s for s in story["scenes"] if s["id"] == "hold")["next"]["required"] = ["char_mira"]
        page.locator("#story-paste").fill(json.dumps(story))
        tap("Load it")
        tap("Play from where I was")
    else:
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
    state = save()
    state["schema_version"] = "1.13"
    hero, guard, mira, mage = [m["character"] for m in state["party"]]
    if slug == "playtest":
        state["battles"][0]["lineup"] = [hero, mira, mage]
    state["quests"]["board"] = [dict(quest="the-bell-must-ring", size=4, level=6, days=3, piece="bow:fine")]
    state["gear"] = [dict(piece=k, count=1) for k in (
        "sword:fine", "sword:superior", "unit_guard:fine", "unit_guard:superior",
        "front:power:fine", "front:guard:fine", "front:vigor:fine", "bow:superior")]
    state["setups"] = [
        dict(character=guard, setup={}, loadouts=[], worn=dict(weapon="sword:superior", armor="unit_guard:fine",
             accessories=["front:vigor:fine", None])),
        dict(character=hero, setup={}, loadouts=[], worn=dict(accessories=["front:power:fine", None]))]
    camp()
    card = page.locator(".upgrade button")
    members = page.locator(".camp-member")
    panel = page.locator("dialog")
    check("party")
    members.filter(has_text="Ser Aldric").tap()
    tap("Lock armor")
    tap("Unlock armor")
    tap("Lock armor")
    locks = page.locator(".slot-lock svg").evaluate_all("els=>els.map(e=>getComputedStyle(e).color)")
    assert locks[0] == locks[2] == locks[3] != locks[1]
    assert save()["schema_version"] == "1.17"
    tap("Loadouts")
    page.go_back()
    expect(panel).to_have_count(0)
    tap("Loadouts")
    page.reload()
    expect(panel).to_have_count(0)

    def loadout():
        tap("Loadouts")
        page.locator(".vacant button").first.tap()
        page.get_by_label("Loadout name").fill("Holding the line")
        tap("Save")
        tap("Close")
        expect(page.locator(".equipment h2")).to_contain_text("Holding the line")
        if "/camp" in page.url:
            check("unit")
        page.locator(".slot-line .piece-row").nth(2).tap()
        panel.locator(".piece-row").filter(has_text="Nothing").tap()

    loadout()
    tap("Camp")
    members.filter(has_text="You").tap()
    page.locator(".slot-line .piece-row").last.tap()
    panel.locator(".piece-row").filter(has_text="vigor charm").tap()
    tap("Camp")
    members.filter(has_text="Ser Aldric").tap()
    tap("Loadouts")
    page.locator(".place-action").first.tap()
    expect(panel).to_contain_text("You are wearing it.")
    check("loadouts")
    tap("Fill the rest")
    expect(panel).not_to_contain_text("still needs filling")
    tap("Close")
    # Put on can upgrade locked armor. Choose the old grade again to preview the lock.
    page.locator(".slot-line .piece-row").nth(1).tap()
    panel.locator(".piece-row").filter(has_text="Fine Guard").tap()
    tap("Optimize")
    expect(page.locator(".optimize")).to_contain_text("You locked it.")
    page.locator(".optimize").wait_for()
    page.keyboard.press("Escape")
    tap("Camp")
    members.filter(has_text="You").tap()
    tap("Optimize")
    page.locator(".optimize").wait_for()
    if slug == "playtest":
        page.locator(".optimize input").check()
    page.locator(".optimize .primary").tap()
    tap("Undo")
    tap("Camp")
    prior = save()["setups"]
    card.tap()
    page.locator(".optimize").wait_for()
    page.reload()
    page.locator(".optimize").wait_for()
    page.go_back()
    card.tap()
    page.locator(".optimize").wait_for()
    check("optimize")
    if slug == "playtest":
        page.locator(".optimize input").check()
        check("borrow")
    page.locator(".optimize .primary").evaluate("e=>{e.click(); e.click()}")
    page.get_by_text("Undo", exact=True).wait_for()
    check("accepted")
    tap("Undo")
    assert save()["setups"] == prior
    card.tap()
    page.locator(".optimize .primary").tap()
    page.get_by_text("Undo", exact=True).wait_for()
    members.first.tap()
    tap("Lock weapon")
    tap("Camp")
    expect(page.locator(".undo-line")).to_have_count(0)
    camp()
    tap("Quests")
    page.locator(".quest-board button").filter(has_text="The Bell Must Ring").tap()
    page.get_by_role("link", name="Choose party").tap()
    rows = page.locator(".party-row")
    rows.first.wait_for()
    check("prepare")
    before = save()
    rows.nth(1).locator("[role=checkbox]").tap()
    rows.nth(1).locator("button").first.tap()
    expect(page.get_by_role("button", name="Loadouts")).to_be_disabled()
    tap("Prepare")
    rows.first.locator("button").first.tap()
    tap("Lock armor")
    tap("Unlock armor")
    loadout()
    tap("Prepare")
    rows.nth(1).locator("button").first.tap()
    page.locator(".slot-line .piece-row").last.tap()
    panel.locator(".piece-row").filter(has_text="power ring").tap()
    tap("Prepare")
    rows.first.locator("button").first.tap()
    tap("Loadouts")
    page.locator(".place-action").first.tap()
    tap("Fill the rest")
    tap("Close")
    tap("Optimize")
    page.locator(".optimize input").check()
    page.locator(".optimize .primary").tap()
    tap("Undo")
    tap("Prepare")
    card.tap()
    page.locator(".optimize").wait_for()
    page.go_back()
    card.tap()
    page.locator(".optimize input").check()
    page.locator(".optimize .primary").tap()
    tap("Undo")
    card.tap()
    page.locator(".optimize").wait_for()
    page.reload()
    page.locator(".optimize").wait_for()
    tap("Cancel")
    assert before == save()
    rows.nth(1).locator("[role=checkbox]").tap()
    card.tap()
    page.locator(".optimize input").check()
    page.locator(".optimize .primary").tap()
    assert before == save()
    tap("To formation")
    tap("Start battle")
    page.locator(".battle:not(.formation)").wait_for()
    assert next(s for s in save()["setups"] if s["character"] == hero)["worn"]["weapon"] == "sword:superior"
    page.locator("strong.ally").wait_for()
    page.wait_for_timeout(450)
    box = page.locator("canvas").bounding_box()
    page.touchscreen.tap(box["x"] + .35 * box["width"], box["y"] + .95 * box["height"])
    expect(page.locator("main")).to_contain_text("Superior sword")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for slug in ("the-pass-at-dusk", "playtest"):
                page = browser.new_page(viewport=dict(width=w, height=h), is_mobile=True, has_touch=True)
                try:
                    run(page, slug)
                except Exception:
                    print(page.locator("body").inner_text()[:1000])
                    raise
                finally:
                    page.close()
