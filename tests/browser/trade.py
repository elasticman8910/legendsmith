"""Run against the production build with BATTLE_URL and optional SCREEN_DIR."""
from copy import deepcopy
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright, expect

reader = os.getenv("BATTLE_URL", "http://localhost:3000") + "/story/the-pass-at-dusk"
out = os.getenv("SCREEN_DIR")
key = "legendsmith:story:the-pass-at-dusk"


def run(page, width):
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')
    page.goto(reader)

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))", [key,state])
        page.goto(reader + path)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def tap(label):
        button(label).tap()

    def double(b):
        expect(b).to_be_enabled()
        r = b.bounding_box()
        for _ in range(2):
            page.touchscreen.tap(r["x"] + r["width"]*.5, r["y"] + r["height"]*.5)
        page.wait_for_timeout(430)

    def rapid(label, taps):
        r = button(label).bounding_box()
        for _ in range(taps):
            page.touchscreen.tap(r["x"] + r["width"]/2, r["y"] + r["height"]/2)
            page.wait_for_timeout(50)

    def screen(name):
        page.wait_for_timeout(500)
        print(width, name, flush=True)
        if out and width == 320:
            page.screenshot(path=f"{out}/{name}.png")
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        issues = page.locator("main *").evaluate_all("""els => els.filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,label') && (b.height<44 || b.width<44)) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, issues


    restore(json.loads(Path("tests/fixtures/camp-5411b90.json").read_text()), "/camp?tab=trade")
    page.get_by_text("No market yet").wait_for()
    screen("closed")
    tap("Map")
    page.locator(".map-pin").filter(has_text="The Garrison Gate").tap()
    tap("Travel there")
    tap("Travel")
    tap("Go on")
    market = page.locator(".site-row").filter(has_text="Market")
    market.wait_for()
    screen("gate")
    market.tap()
    rows = page.locator(".merchandise")
    rows.first.wait_for()
    state = save()
    assert state["gold"] == 225
    screen("buy")
    assert rows.last.bounding_box()["y"] + rows.last.bounding_box()["height"] <= page.locator("nav").bounding_box()["y"]
    for name in ["Weapons","Armor","Accessories"]:
        tap(name)
        page.get_by_text("Opens soon.").wait_for()
    tap("Items")
    sheet = page.get_by_role("dialog")
    double(rows.first)
    expect(page.locator("output")).to_have_text("1")
    double(button("Plus"))
    expect(page.locator("output")).to_have_text("3")
    tap("Minus")
    expect(page.locator("output")).to_have_text("2")
    screen("sheet")
    tap("Minus")
    page.wait_for_timeout(400)
    tap("Plus")
    double(sheet.get_by_role("button",name="Buy",exact=True))
    page.get_by_text("Bought 2 Bandages.").wait_for()
    assert save()["gold"] == 145
    page.reload()
    rows.first.tap()
    sheet.wait_for()
    page.go_back()
    expect(sheet).to_have_count(0)
    assert save()["gold"] == 145
    page.wait_for_timeout(510)
    rows.first.tap()
    sheet.wait_for()
    page.keyboard.press("Escape")
    expect(sheet).to_have_count(0)
    page.wait_for_timeout(420)
    rows.last.tap()
    sheet.get_by_role("button",name="Buy",exact=True).tap()
    expect(sheet).to_have_count(0)
    page.wait_for_timeout(420)
    rows.first.tap()
    expect(sheet.get_by_role("button",name="Buy",exact=True)).to_be_disabled()
    page.get_by_text("Not enough gold.").wait_for()
    tap("Close")
    page.wait_for_timeout(510)
    tap("Stash")
    expect(page.locator(".purse .coin")).to_have_text("25")
    screen("stash")
    tap("Trade")
    # A large stack leaves some free even after the party takes its shares.
    rich=deepcopy(state)
    rich["bag"][0]["count"]=16
    restore(rich,"/camp?tab=trade")
    tap("Sell")
    page.get_by_text("Only what nobody carries. Shops pay half.").wait_for()
    screen("sell")
    rows.first.tap()
    sheet.wait_for()
    page.reload()
    sheet.wait_for()
    page.go_back()
    expect(sheet).to_have_count(0)
    assert save()["gold"]==225
    double(rows.first)
    double(sheet.get_by_role("button",name="Sell",exact=True))
    page.get_by_text("Sold 1 Bandage for 20.").wait_for()
    page.reload()
    rows.first.wait_for()
    assert save()["gold"]==245 and save()["bag"][0]["count"]==15

    purse = page.locator(".purse .coin")
    for gold, text in [(999, "999"), (1000, "1,000"), (9999999, "9,999,999")]:
        restore(dict(state, gold=gold, bag=[]), "/camp?tab=trade")
        expect(purse).to_have_text(text)
        expect(purse).to_have_attribute("aria-label", text + " gold")

    # Empty stack and a full purse give a limit of 99.
    double(rows.first)
    quantity = sheet.locator("output")
    expect(quantity).to_have_text("1")
    rapid("Plus", 10)
    expect(quantity).to_have_text("11")
    expect(sheet).to_contain_text("You have 9,999,999 gold. 9,999,559 is left after this.")
    rapid("Minus", 10)
    expect(quantity).to_have_text("1")
    expect(button("Minus")).to_be_disabled()
    double(button("Close"))
    expect(sheet).to_have_count(0)
    expect(button("Buy")).to_have_attribute("aria-pressed", "true")
    assert save()["gold"] == 9999999

    carried = [dict(id="bandage", count=7), dict(id="healing_draught", count=1)]
    salts = dict(id="smelling_salts", count=1)
    sell = "/camp?tab=trade&sell"
    restore(dict(state, gold=1240, bag=[*carried, salts], setups=[]), sell)
    expect(purse).to_have_text("1,240")
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text("Smelling Salts")
    expect(rows).to_contain_text("1 free")
    note = page.get_by_text("carried by your party")
    plural = "8 more are carried by your party. Take one off a member to sell it."
    expect(note).to_have_text(plural)
    screen("sell-carried")
    restore(dict(state, bag=carried, setups=[]), sell)
    expect(note).to_have_text(plural)
    expect(rows).to_have_count(0)
    expect(page.get_by_text("Nothing to sell.")).to_have_count(0)
    restore(dict(state, bag=[salts], setups=[]), sell)
    expect(note).to_have_text("1 more is carried by your party. Take it off a member to sell it.")
    restore(dict(state, bag=[], setups=[]), sell)
    expect(page.get_by_text("Nothing to sell.")).to_be_visible()
    expect(note).to_have_count(0)

    # Saved empty slots keep the whole stack free. Check the cap and the grouped sale receipt.
    empty = dict(character=state["party"][0]["character"], setup=dict(items=[None, None]), loadouts=[])
    restore(dict(state, gold=1240, bag=[dict(salts, count=17)], setups=[empty]), sell)
    expect(rows).to_contain_text("17 free")
    expect(note).to_have_count(0)
    double(rows.first)
    rapid("Plus", 16)
    expect(quantity).to_have_text("17")
    expect(button("Plus")).to_be_disabled()
    expect(sheet.locator(".coin")).to_have_text("1,020")
    expect(sheet).to_contain_text("You have 1,240 gold. You will have 2,260 after this.")
    double(sheet.get_by_role("button", name="Sell", exact=True))
    expect(page.get_by_role("status")).to_have_text("Sold 17 Smelling Salts for 1,020.")
    assert save()["gold"] == 2260 and not save()["bag"]

    quest="until-the-mill-stops-burning"
    state["quests"]["board"]=[dict(quest=quest,size=3,level=6,days=6,at=state["place"])]
    state["quests"].pop("pinned",None)
    restore(dict(state,story_mode=True),"/camp?tab=quests&quest="+quest)
    tap("Send them")
    tap("Change what happened")
    tap("Victory")
    tap("Confirm")
    page.locator(".results").wait_for()
    page.get_by_text("Gold +72").wait_for()
    screen("sent")
    assert save()["gold"]==297

    def start():
        tap("To formation")
        button("Start battle").wait_for()
        page.locator(".formation canvas").wait_for()
        page.wait_for_timeout(350)
        page.evaluate("""()=>{ const original=crypto.getRandomValues.bind(crypto); crypto.getRandomValues=a=>{
          if(!(a instanceof Uint32Array && a.length===1))return original(a);
          delete crypto.getRandomValues;
          return a.fill(1);
        }}""")
        tap("Start battle")
        page.locator(".formation").wait_for(state="hidden")

    def end_turn():
        button("End turn").first.tap()
        confirm = page.get_by_role("dialog").get_by_text("End turn",exact=True)
        if confirm.is_visible():
            confirm.tap()
        page.wait_for_timeout(400)


    for win in (True,False):
        played=deepcopy(state)
        for m in played["progress"]:
            m.update(level=40 if win else 1,xp=0)
        if not win:
            played["quests"]["board"][0]["level"]=40
        restore(played,"/quest?id="+quest)
        page.locator(".prepare").wait_for()
        if not win:
            # Leave one guard against the raiders. With no hero the loss stands.
            for i in (0, 2, 3):
                checkbox = page.get_by_role("checkbox").nth(i)
                if checkbox.is_checked():
                    checkbox.tap()
        start()
        for _ in range(10):
            page.wait_for_function("""() => [...document.querySelectorAll("button")].some(b=>
              ['Return to Camp','Continue'].includes(b.textContent.trim()) || b.textContent.trim()==='End turn' && !b.disabled)""")
            if button("Continue").is_visible() or button("Return to Camp").is_visible():
                break
            end_turn()
        tap("Continue" if win else "Return to Camp")
        page.locator(".results").wait_for()
        page.get_by_text("Gold +72" if win else "Gold −37").wait_for()
        screen("results" if win else "loss")
        assert save()["gold"] == (297 if win else 188)
        page.reload()
        page.locator(".camp").wait_for()
        assert save()["gold"] == (297 if win else 188)
    assert not errors, errors

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
    for w,h in [(320,568),(390,844)]:
        page = browser.new_page(viewport=dict(width=w,height=h),has_touch=True)
        try:
            run(page,w)
        except Exception:
            print(page.url, page.locator("body").inner_text()[:900])
            page.screenshot(path="/tmp/error.png")
            raise
        page.close()
    browser.close()
