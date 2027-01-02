"""Run with python test_modes.py http://localhost:8271/templerun/."""

import sys

from playwright.sync_api import expect, sync_playwright


def select_mode(page, mode):
    page.locator("#settingsButton").click()
    page.locator("#learningMode").select_option(mode)
    page.locator("#settingsBackButton").click()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    url = sys.argv[1]
    treasure = page.locator("#treasure")
    continue_run = page.locator("#continueRun")

    def load_game():
        page.goto(url)
        page.evaluate("async () => { window.testState = (await import('./js/config.js')).state; }")

    load_game()
    select_mode(page, "pause")
    page.reload()
    page.evaluate("async () => { window.testState = (await import('./js/config.js')).state; }")
    page.locator("#settingsButton").click()
    expect(page.locator("#learningMode")).to_have_value("pause")
    page.locator("#settingsBackButton").click()
    page.locator("#playButton").click()
    expect(treasure).to_be_visible()
    stop_distance = page.evaluate("testState.distance")
    assert 3 <= stop_distance < 3.5, stop_distance
    page.wait_for_timeout(400)
    assert page.evaluate("testState.distance") == stop_distance
    choices = treasure.locator('span')
    original = choices.all_text_contents()
    wrong = next(i for i,text in enumerate(original) if text!='马')
    for _ in range(2):
        page.keyboard.press(str(wrong+1))
        page.keyboard.press('Escape')
        continue_run.evaluate('(button)=>button.click()')
        expect(continue_run).to_be_hidden()
        expect(treasure.locator('.winner')).to_have_count(0)
        expect(treasure.locator('.incorrect')).to_have_count(1)
        assert original == choices.all_text_contents()
        assert page.evaluate("testState.distance") == stop_distance
        assert page.evaluate("localStorage.getItem('runnerProgress:han')") is None
    choices.nth(original.index('马')).click()
    expect(continue_run).to_be_visible()
    assert page.evaluate("localStorage.getItem('runnerProgress:han')") == '1'
    continue_run.click()
    page.wait_for_function("testState.distance > 6")

    # A legacy opt-out and a boost must not bypass a math question.
    page.evaluate("localStorage.setItem('runnerLearningMode','off')")
    load_game()
    expect(page.locator('#learningMode')).to_have_value('run')
    page.locator('#playButton').click()
    page.evaluate('testState.boostActive=true; testState.boostTimer=20')
    page.wait_for_function("testState.gamePhase==='learning'")
    expect(continue_run).to_be_hidden()
    a, op, b, *_ = treasure.locator('strong').inner_text().split()
    result = int(a)+int(b) if op=='+' else int(a)-int(b)
    values = choices.all_text_contents()
    choices.nth((values.index(str(result))+1)%3).click()
    expect(continue_run).to_be_hidden()
    choices.nth(values.index(str(result))).click()
    continue_run.click()
    page.wait_for_function("testState.distance > 24")

    # Move to the wrong lane on purpose, then retry the same English word.
    load_game()
    page.locator('#playButton').click()
    expect(treasure).to_be_visible()
    original = choices.all_text_contents()
    answer = page.evaluate("async()=>{const q=(await import('./js/challenges.js')).challenge('en',0);return q.choices[q.answer][0]}")
    page.keyboard.press('ArrowRight' if original[0]==answer else 'ArrowLeft')
    page.wait_for_function("testState.gamePhase==='learning'")
    expect(treasure.locator('.incorrect')).to_have_count(1)
    assert original == choices.all_text_contents()
    expect(continue_run).to_be_hidden()
    page.keyboard.press(str(original.index(answer)+1))
    continue_run.click()
    page.wait_for_function("testState.distance > 24")
    print('Retry, Escape, boost, legacy preferences and wrong-lane checks passed')
    browser.close()
