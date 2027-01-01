"""Story mode on phones. Run against a production build with TEST_TOOLS."""
import json
import os
import re
from pathlib import Path
from shutil import which
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BATTLE_URL", "http://localhost:3000")
folder = os.getenv("SCREEN_DIR")
expect.set_options(timeout=30000)


def run(page, slug, easy):
    reader = base + "/story/" + slug
    key = "legendsmith:story:" + slug
    page.set_default_timeout(40000)
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("legendsmith:motion","off")')
    width = page.viewport_size["width"]
    print(width, slug, easy)

    def save():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))", key)

    def restore(state, path=""):
        page.evaluate("([k,s])=>localStorage.setItem(k,JSON.stringify(s))",[key,state])
        page.goto(reader + path)
        page.reload()

    def tap(label):
        page.get_by_role("button",name=label,exact=True).tap()

    def check(label):
        page.wait_for_timeout(200)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), label
        issues = page.evaluate("""() => [...document.querySelectorAll('main *')].filter(e=>{
          const b=e.getBoundingClientRect()
          return b.width && b.height && ((e.matches('a,button,textarea') && b.height<44) ||
            ([...e.childNodes].some(x=>x.nodeType===3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize)<12))
        }).map(e=>[e.tagName,e.className,e.textContent.slice(0,16),e.getBoundingClientRect().height])""")
        assert not issues, (label, issues)
        print(width,label)
        if folder and width == 320 and slug != "playtest":
            page.screenshot(path=f"{folder}/{label}.png",full_page=label not in ("camp","rest"))

    def check_badges():
        badges = page.locator(".party-pick .mini")
        assert badges.count()
        assert badges.evaluate_all("""badges => badges.every(b => {
          const letter = b.querySelector('b'), style = getComputedStyle(letter)
          const icon = b.getBoundingClientRect(), text = letter.getBoundingClientRect()
          return icon.width === 32 && icon.height === 35 && style.borderWidth === '0px' &&
            style.color === 'rgb(255, 255, 255)' && Math.abs(icon.x+icon.width/2-text.x-text.width/2) < 1
        })""")

    def choose(name, fate):
        page.get_by_role("group", name=name, exact=True).get_by_text(fate, exact=True).tap()

    def settings():
        tap("Settings")
        page.locator(".settings").wait_for()

    def send_story():
        page.locator(".send-link").tap()
        page.locator(".party-pick").wait_for()

    if slug=="playtest":
        page.goto(reader+"/tools")
        page.locator("#story-paste").fill(Path("data/stories/the_pass_at_dusk.json").read_text())
        tap("Load it")
        tap("Play from where I was")
    else:
        page.goto(reader)
        tap("Next")
        if easy:
            page.get_by_text("Easy",exact=True).tap()
        tap("Begin the story")
    page.locator(".camp-link").tap()
    settings()
    page.reload()
    switch = page.get_by_role("switch")
    expect(switch).to_have_attribute("aria-checked","false")
    switch.tap()
    tap("Turn on")
    expect(switch).to_have_count(0)
    check("settings")
    tap("Camp")
    page.locator("header a").tap()
    for _ in range(8):
        page.locator("button.dialogue").tap()
    tap("Hold the pass.")
    for _ in range(6):
        page.locator("button.dialogue").tap()
    page.locator(".send-link").wait_for()
    check("ahead")
    before=save()
    if slug=="playtest" and before["mode"]!=("easy" if easy else "standard"):
        before["mode"]="easy" if easy else "standard"
        restore(before)
    send_story()
    expect(page.get_by_text("Survive until the end of turn 8",exact=True)).to_be_visible()
    check_badges()
    tap("Change")
    check_badges()
    expect(page.locator(".pick-tick")).to_have_count(4)
    check("send")
    page.reload()
    page.locator(".party-pick").wait_for()
    page.go_back()
    send_story()
    tap("Send them")
    tap("Change what happened")
    tap("Defeat")
    choose("You","Unhurt")
    choose("Ser Aldric","Wounded")
    choose("Mira","Downed")
    choose("Tobin","Unhurt")
    page.locator("#words").fill("We left the road at dusk.")
    tap("Confirm")
    expect(page.locator(".results h1")).to_have_text("Defeat")
    expect(page.get_by_text("Fallen",exact=True)).to_have_count(0)
    assert save()["scene_id"]=="hold_defeat"
    assert save()["battles"][-1]["turns"] is None
    tap("Continue story")
    page.locator(".camp-link").tap()
    page.get_by_text("Wounded", exact=True).wait_for()
    check("camp")
    # Include a notice on its last day in the sheet.
    resting = save()
    resting["quests"]["board"][0]["days"]=1
    restore(resting,"/camp")
    sheet = page.get_by_role("dialog",name="Rest for a day?")
    for close in ["Stay up","Escape","Back"]:
        tap("Rest for a day")
        expect(sheet).to_be_visible()
        expect(sheet.get_by_text("Gone by morning:",exact=True)).to_be_visible()
        expect(page.locator(".camp-member").first).to_be_visible()
        assert sheet.evaluate("d=>d.matches(':modal') && d.contains(document.activeElement)")
        for button in ["Rest","Stay up"]:
            assert sheet.get_by_role("button",name=button,exact=True).evaluate("""b=>{
              const r=b.getBoundingClientRect()
              return r.top>=0 && r.bottom<=innerHeight && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            }""")
        if close=="Stay up":
            check("rest")
            tap("Stay up")
        elif close=="Escape":
            for chord in ["Tab"]*4+["Shift+Tab"]*4:
                page.keyboard.press(chord)
                assert sheet.evaluate("d=>d.contains(document.activeElement)")
            page.keyboard.press("Escape")
        else:
            page.go_back()
        expect(sheet).to_have_count(0)
        assert save()==resting
    page.get_by_text("Use Bandage",exact=False).first.tap()
    page.get_by_text("Use Smelling Salts",exact=False).first.tap()
    assert not save()["resting"]
    tap("Rest for a day")
    tap("Rest")
    expect(sheet).to_have_count(0)
    assert save()["rest_days"]==[1]
    after=save()
    after["quests"]["board"]=[dict(quest=k,size=n,days=3,level=5) for k,n in
        [("the-horse-thief",3),("the-tinkers-daughter",4),("a-purse-in-the-mud",3)]]
    board="/camp?tab=quests"
    restore(after,board+"&quest=the-horse-thief")
    page.locator(".party-pick").wait_for()
    check_badges()
    check("quest")
    tap("Change")
    check_badges()
    page.get_by_role("checkbox").first.tap()
    page.get_by_role("checkbox").last.tap()
    tap("Done")
    tap("Send them")
    tap("Change what happened")
    tap("Cancel")
    check("returned")
    tap("Continue")
    page.locator(".results").wait_for()
    assert save()["day"]==3
    tap("Return to Camp")
    restore(after,board+"&quest=the-tinkers-daughter")
    tap("Send them")
    page.get_by_text("They have returned").wait_for()
    page.reload()
    page.locator(".party-pick").wait_for()
    assert save()["day"]==2
    tap("Send them")
    tap("Change what happened")
    page.go_back()
    page.locator(".party-pick").wait_for()
    assert save()["day"]==2
    tap("Send them")
    tap("Change what happened")
    tap("Victory")
    choose("You","Unhurt")
    choose("Ser Aldric","Wounded")
    choose("Mira","Downed")
    choose("Tobin","Killed")
    page.locator("#words").fill("Nella made it home before dark.")
    check("what-happened")
    tap("Confirm")
    page.locator(".results").wait_for()
    assert save()["quest_log"][-1]["dead"]==["char_tobin"]
    tap("Return to Camp")
    tap("Party")
    tap("Rest for a day")
    tap("Rest")
    expect(sheet).to_have_count(0)
    assert save()["resting"]==[dict(character="char_mira",fate="downed",left=1)]
    settings()
    expect(switch).to_have_count(0)
    tap("Camp")
    tap("Quests")
    page.locator(".quest-board button").first.tap()
    expect(page.get_by_text("Send them",exact=True)).to_be_visible()
    assert save()["story_mode"]
    page.goto(reader+"/notes")
    page.get_by_text("In your words",exact=True).wait_for()
    expect(page.get_by_text("Nella made it home before dark.",exact=True)).to_be_visible()
    check("notes")
    if slug!="playtest" and os.getenv("MAIN_SAVE"):
        legacy=json.loads(Path(os.environ["MAIN_SAVE"]).read_text())
        restore(legacy,"/camp")
        settings()
        expect(switch).to_have_attribute("aria-checked","false")
        switch.tap()
        tap("Turn on")
        assert save()["party"]==legacy["party"] and save()["quest_log"]==legacy["quest_log"]
        assert save()["schema_version"]=="1.16"
        print("Migrated 1.10")
    restore(before)
    send_story()
    tap("Send them")
    page.get_by_text("It is over",exact=True).wait_for()
    page.reload()
    page.locator(".send-link").wait_for()
    assert save()==before
    print(width,"unconfirmed story sent then reloaded")
    for label,exit_id in [("You","player"),("Ser Aldric","aldric"),("Mira","mira")]:
        restore(before)
        send_story()
        tap("Send them")
        tap("Change what happened")
        tap("Victory")
        for name in ["You","Ser Aldric","Mira","Tobin"]:
            choose(name,"Downed" if name==label else "Unhurt")
        tap("Confirm")
        page.locator(".results").wait_for()
        assert save()["scene_id"]=="hold_victory_"+exit_id
        print(width,"Downed",label)

    restore(before)
    send_story()
    tap("Send them")
    tap("Change what happened")
    tap("Victory")
    for name in ["You","Ser Aldric","Mira","Tobin"]:
        choose(name,"Killed" if name=="Mira" else "Unhurt")
    tap("Confirm")
    fallen = page.locator(".results section").filter(has_text="Fallen")
    expect(fallen.locator(".paid")).to_have_count(1)
    expect(fallen.locator(".mini b")).to_have_text("SC")
    expect(fallen).to_contain_text("Mira")
    expect(fallen).to_contain_text("Scout · Lv 5")
    check("fallen")

    def fight(excluded):
        tap("Change")
        page.get_by_role("checkbox").nth(excluded).tap()
        tap("Done")
        tap("Fight it yourself")
        expect(page.get_by_role("checkbox").nth(excluded)).to_have_attribute("aria-checked","false")
        tap("To formation")
        page.locator("canvas").wait_for()
        tap("Start battle")
        for _ in range(16):
            page.wait_for_function("""() => document.querySelector('.game-over') || [...document.querySelectorAll("button")].some(b=>
                ['Return to Camp','Continue','Continue story','Try again'].includes(b.textContent.trim()) ||
                b.textContent.trim()==='End turn' && !b.disabled)""")
            if page.get_by_role('button',name=re.compile('^(Return to Camp|Continue|Continue story|Try again)$')).count():
                return
            page.get_by_role("button",name="End turn",exact=True).last.tap()
            confirm=page.get_by_role("dialog").get_by_text("End turn",exact=True)
            if confirm.is_visible():
                confirm.tap()
            page.wait_for_timeout(550)
        raise AssertionError("battle did not finish")

    restore(before)
    send_story()
    fight(3)
    print(width, "Fought story")
    if page.get_by_role("button",name="Continue story",exact=True).count():
        tap("Continue story")
        page.locator(".results").wait_for()
        assert "told" not in save()["battles"][-1]
    else:
        assert not save()["battles"]
    quest="the-butcher-of-low-marsh"
    after["quests"]["board"]=[dict(quest=quest,size=4,level=40,days=4)]
    restore(after,board+"&quest="+quest)
    fight(0)
    tap("Return to Camp")
    page.locator(".results").wait_for()
    assert "told" not in save()["quest_log"][-1]
    assert not errors, errors
    print(width,"Fought quest without hero")




def ambush(page):
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(40000)
    def tap(text):
        page.get_by_role("button",name=text,exact=True).tap()

    def saved():
        return page.evaluate('JSON.parse(localStorage.getItem("legendsmith:story:playtest"))')

    fixture=json.loads(Path("tests/fixtures/ridge.json").read_text())
    fight=fixture["scenes"][0]["next"]
    fight.pop("talk")
    fight["encounter"].update(ambush=True,goal={"type":"defeat_leader"})
    page.goto(base+"/story/playtest/tools")
    page.locator("#story-paste").fill(json.dumps(fixture))
    tap("Load it")
    tap("Play from where I was")
    page.locator(".camp-link").tap()
    tap("Settings")
    page.get_by_role("switch").tap()
    tap("Turn on")
    tap("Camp")
    page.locator("header a").tap()
    page.locator("button.dialogue").tap()
    page.locator(".send-link").tap()
    page.get_by_text("You cannot see the enemy.",exact=True).wait_for()
    assert "Varkas" not in page.locator("body").inner_text()
    tap("Send them")
    tap("Change what happened")
    tap("Victory")
    confirm=page.get_by_role("button",name="Confirm")
    for name,invalid,valid in [("Hesta","Downed","Standing"),("Varkas","Standing","Killed")]:
        group=page.get_by_role("group",name=name,exact=True)
        group.get_by_text(invalid,exact=True).tap()
        expect(confirm).to_be_disabled()
        group.get_by_text(valid,exact=True).tap()
        expect(confirm).to_be_enabled()
    page.go_back()
    page.locator(".send-link").wait_for()
    assert not saved()["battles"]
    page.locator(".send-link").tap()
    tap("Send them")
    tap("Change what happened")
    tap("Defeat")
    for name in ["Varkas","Hesta"]:
        page.get_by_role("group",name=name).get_by_text("Killed",exact=True).tap()
    page.get_by_role("group",name="You").get_by_text("Downed",exact=True).tap()
    tap("Confirm")
    page.locator(".results").wait_for()
    assert set(saved()["battles"][-1]["dead"])=={"guide","watch"}
    expect(page.get_by_text("Fallen",exact=True)).to_have_count(0)
    tap("Continue story")
    page.locator(".camp-link").tap()
    tap("Rest for a day")
    page.get_by_role("dialog").wait_for()
    page.reload()
    tap("Stay up")
    tap("Quests")
    page.locator(".quest-board button").first.tap()
    page.get_by_text("Everyone is resting.",exact=True).wait_for()
    expect(page.get_by_role("button",name="Send them")).to_be_disabled()
    tap("Quests")
    tap("Party")
    tap("Rest for a day")
    page.get_by_role("dialog").wait_for()
    page.go_back()
    expect(page.get_by_role("dialog")).to_have_count(0)
    assert saved()["day"]==1
    tap("Settings")
    page.locator(".settings").wait_for()
    page.go_back()
    page.locator(".camp-link").wait_for()
    assert saved()["story_mode"]
    assert not errors, errors
    print(page.viewport_size["width"],"ambush, role limits, Back and resting party")


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=which("chromium"))
        for width,height in [(320,568),(390,844)]:
            page=browser.new_page(viewport={"width":width,"height":height},has_touch=True,is_mobile=True)
            ambush(page)
            page.close()
            for slug in ["the-pass-at-dusk","playtest"]:
                page=browser.new_page(viewport={"width":width,"height":height},has_touch=True,is_mobile=True)
                try:
                    run(page,slug,(width==320)==(slug=="playtest"))
                except Exception:
                    print(page.url,page.locator("body").inner_text()[:850])
                    raise
                finally:
                    page.close()
