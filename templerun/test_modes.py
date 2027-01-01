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
    treasure.locator("span").first.click()
    expect(continue_run).to_be_visible()
    page.wait_for_timeout(400)
    assert page.evaluate("testState.distance") == stop_distance
    continue_run.click()
    page.wait_for_function("testState.distance > 6")

    load_game()
    select_mode(page, "off")
    page.add_init_script("""
        document.addEventListener('DOMContentLoaded', () => {
            const treasure = document.querySelector('#treasure');
            window.treasureShown = !treasure.hidden;
            new MutationObserver(() => {
                window.treasureShown ||= !treasure.hidden;
            }).observe(treasure, { attributes: true, attributeFilter: ['hidden'] });
        });
    """)
    load_game()
    page.locator("#settingsButton").click()
    expect(page.locator("#learningMode")).to_have_value("off")
    page.locator("#settingsBackButton").click()
    page.locator("#playButton").click()
    page.wait_for_function("testState.distance >= 24")
    assert not page.evaluate("window.treasureShown")
    expect(treasure).to_be_hidden()

    load_game()
    select_mode(page, "run")
    page.locator("#playButton").click()
    expect(treasure).to_be_visible()
    page.wait_for_function("testState.distance > 6")
    expect(treasure).to_be_visible()
    browser.close()
