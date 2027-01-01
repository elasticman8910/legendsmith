"""Phone checks against a production server with TEST_TOOLS on."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
out = os.getenv("SCREEN_DIR")


def encounter():
    story = json.loads(Path("tests/fixtures/ridge.json").read_text())
    fight = story["scenes"][0]["next"]
    del fight["talk"]
    fight.update(level=1, lineup={"max": 5})
    battle = fight["encounter"]
    battle.update(guests=[], cast=[battle["cast"][0]], ambush=True)
    story["bag"] = [{"id": "smelling_salts", "count": 5}, {"id": "bandage", "count": 1}]
    story["party"] = []
    for i, (name, job) in enumerate(zip(["You", "Mira", "Tobin", "Nella", "Ser Aldric"],
                                         ["scout", "class_mage", "class_mage", "scout", "fighter"])):
        key = "traveller" if not i else "ally" + str(i)
        if i:
            story["characters"].append({"id": key, "name": name})
        row = {"character": key, "unit": "unit_" + job}
        if not i:
            row["protagonist"] = True
        if job == "scout":
            row["weapon"] = "bow"
        story["party"].append(row)
    story["scenes"][1]["next"] = dict(type="battle", battle="hold-the-pass", lineup=dict(max=3),
                                        chapter=2, victory="end", defeat="end")
    story["scenes"].append(dict(id="end", chapter="One", place="Camp",
                                 lines=[dict(speaker=None, text="Home.")],
                                 next=dict(type="end", ending="Dusk")))
    return story


def run(page, slug):
    width = page.viewport_size["width"]
    reader = base + "/story/" + slug
    key = "legendsmith:story:" + slug
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')
    page.set_default_timeout(9000)

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path=""):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key, state])
        page.goto(reader + path)
        page.reload()

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    def check(name, capture=False):
        page.wait_for_timeout(150)
        print(width, slug, name, flush=True)
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        issues = page.locator("main *").evaluate_all("""els => els.filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,label') && b.height<44) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, issues
        if capture and out and width == 320:
            page.screenshot(path=f"{out}/{name}.png", full_page=True)

    def tile(x, y=9):
        b = page.locator("canvas").bounding_box()
        page.touchscreen.tap(b["x"]+b["width"]*(x+.5)/10, b["y"]+b["height"]*(y+.5)/10)
        page.wait_for_timeout(150)

    def strike(x, target):
        tile(x)
        tap("Attack")
        tile(target)
        tap("Confirm")
        tap("Wait")
        page.wait_for_timeout(150)

    def end_turn():
        tap("End turn")
        page.get_by_role("dialog").get_by_text("End turn", exact=True).tap()
        page.wait_for_timeout(600)

    if slug == "playtest":
        page.goto(reader+"/tools")
        page.locator("#story-paste").fill(json.dumps(encounter()))
        tap("Load it")
        tap("Play from where I was")
        page.locator("button.dialogue").tap()
        page.get_by_text("Begin battle", exact=True).wait_for()
        before = save()
        for mode, revive in [("standard", False), ("standard", True), ("easy", False)]:
            restore({**before, "mode": mode})
            tap("Begin battle")
            tap("To formation")
            tap("Start battle")
            page.locator("strong.ally").wait_for()
            page.wait_for_timeout(300)
            for a, b in [(2, 3), (5, 4), (3, 4), (4, 3)]:
                strike(a, b)
            end_turn()
            page.locator(".turn:has(strong.ally)").filter(has_text="Turn 2").wait_for()
            page.wait_for_timeout(350)
            for a, b in [(2, 3), (5, 4), (4, 3)]:
                strike(a, b)
            if revive:
                tile(6)
                tile(3, 8)
                tap("Items")
                page.get_by_text("Smelling Salts", exact=True).first.tap()
                tile(3)
                tap("Confirm")
            end_turn()
            tap("Continue")
            page.locator(".results").wait_for()
            check(mode + ("-revived" if revive else "-end"))
            if mode == "easy":
                expect(page.locator(".hurt")).to_have_count(0)
                assert save()["resting"] == []
                continue
            expect(page.locator(".hurt .paid")).to_have_count(2)
            if revive:
                expect(page.locator(".hurt .wounded")).to_have_count(2)
                page.locator(".hurt .treat").first.evaluate("b=>{b.click(); b.click()}")
                expect(page.locator(".hurt .treated")).to_have_count(1)
                expect(page.locator(".hurt .treat")).to_have_count(0)
                assert len(save()["resting"]) == 1
                page.reload()
                page.locator("button.dialogue").wait_for()
                assert len(save()["resting"]) == 1
            else:
                expect(page.locator(".hurt .wounded")).to_have_count(1)
                expect(page.locator(".hurt .downed")).to_have_count(1)
                tap("Continue story")
                page.locator("button.dialogue").tap()
                tap("Begin battle")
                expect(page.locator(".party-row").filter(has_text="Resting")).to_have_count(2)
                check("next-prepare")
        return


    page.goto(reader)
    tap("Next")
    expect(page.locator("main")).to_contain_text("A unit that ends a fight badly hurt misses the next one or two.")
    check("start")
    tap("Begin the story")
    page.locator(".camp-link").tap()
    tap("Settings")
    expect(page.locator("main")).to_contain_text("A badly hurt unit must rest.")
    check("settings")
    page.get_by_role("switch").tap()
    tap("Turn on")
    tap("Camp")
    page.locator("header a").tap()
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    page.locator(".send-link").wait_for()
    initial = save()
    tap("Begin battle")
    tap("To formation")
    for again in (True, False):
        tap("Start battle")
        for _ in range(10):
            page.wait_for_function("""() => document.querySelector('.game-over') ||
                [...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='End turn' && !b.disabled)""")
            if page.locator(".game-over").count():
                break
            end_turn()
        if again:
            tap("Try again")
            page.get_by_text("Start battle", exact=True).wait_for()
        else:
            page.get_by_text("Back to before the battle", exact=True).tap()
            page.locator(".send-link").wait_for()
        assert save()["resting"] == [] and save()["battles"] == []
        check("retry" if again else "back")
    for items in [False, True]:
        if not items:
            restore({**initial, "bag": []})
        else:
            restore(initial)
        page.locator(".send-link").tap()
        tap("Send them")
        tap("Change what happened")
        tap("Victory")
        for name, fate in [("You", "Unhurt"), ("Ser Aldric", "Unhurt"), ("Mira", "Wounded"), ("Tobin", "Downed")]:
            page.get_by_role("group", name=name, exact=True).get_by_text(fate, exact=True).tap()
        tap("Confirm")
        expect(page.locator(".hurt .paid")).to_have_count(2)
        expect(page.locator(".results .paid")).to_have_count(6)
        expect(page.locator(".hurt .treat")).to_have_count(2 if items else 0)
        check("before" if items else "no-items", items)
        if not items:
            continue
        page.locator(".treat").filter(has_text="Bandage").evaluate("b=>{b.click(); b.click()}")
        expect(page.locator(".treated")).to_have_text("Treated")
        assert next(s["count"] for s in save()["bag"] if s["id"] == "bandage") == 1
        check("after", True)
        saved = save()
        page.locator(".treat").tap()
        expect(page.locator(".treated")).to_have_count(2)
        expect(page.locator(".hurt p")).to_have_count(0)
        restore(saved, "/camp")
    page.locator(".camp-member").first.wait_for()
    expect(page.locator(".rest-mark")).to_have_count(1)
    check("camp", True)
    tap("Quests")
    page.locator(".quest-board button").first.tap()
    tap("Fight it yourself")
    page.locator(".party-row").first.wait_for()
    expect(page.locator(".party-row").filter(has_text="Resting")).to_have_count(1)
    check("quest-prepare")
    page.goto(reader + "/camp")
    tap("Rest for a day")
    tap("Rest")
    expect(page.locator(".rest-mark")).to_have_count(1)
    assert save()["resting"][0]["left"] == 1
    check("rested")

    # The Guard lends a sword. A free bow belonging to neither must stay in the stash.
    saved["quests"]["board"] = [dict(quest="the-bell-must-ring", size=4, level=6, days=3)]
    saved["gear"] = [dict(piece=k, count=1) for k in ("sword:superior", "sword:fine", "unit_fighter:fine", "bow:fine")]
    saved["setups"] = [dict(character="char_aldric", setup={}, loadouts=[], worn=dict(weapon="sword:superior"))]
    restore(saved, "/camp")
    tap("Optimize party")
    page.locator(".optimize .primary").tap()
    page.locator(".undo-line").wait_for()
    assert page.locator(".undo-line").bounding_box()["width"] == page.locator(".camp > section").first.bounding_box()["width"]
    check("camp-undo")
    tap("Undo")
    restore(saved, "/camp?tab=quests&quest=the-bell-must-ring")
    tap("Fight it yourself")
    rows = page.locator(".party-row")
    rows.nth(1).locator("[role=checkbox]").tap()
    rows.nth(2).locator("[role=checkbox]").tap()
    rows.first.locator("button").first.tap()
    tap("Optimize")
    page.locator(".optimize input").check()
    expect(page.locator(".optimize")).not_to_contain_text("Mira")
    check("single")
    page.locator(".optimize .primary").tap()
    tap("Undo")
    tap("Prepare")
    tap("Optimize party")
    page.locator(".optimize input").check()
    expect(page.locator(".optimize")).to_contain_text("Mira")
    page.locator(".optimize .primary").tap()
    page.locator(".undo-line").wait_for()
    assert page.locator(".undo-line").bounding_box()["width"] == page.locator(".prepare > section").first.bounding_box()["width"]
    check("undo", True)
    tap("Undo")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        for w, h in [(320, 568), (390, 844)]:
            for slug in ("the-pass-at-dusk", "playtest"):
                phone = browser.new_page(viewport=dict(width=w, height=h), is_mobile=True, has_touch=True)
                try:
                    run(phone, slug)
                except Exception:
                    print(phone.locator("body").inner_text()[:1300])
                    raise
                finally:
                    phone.close()
