"""Exercise the three ending sequences and the all-mode pickup in Chromium."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':720,'height':460})
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.samples = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
            samples.push(this.buffer.duration);
            return start.apply(this,args);
        };
    """)
    page.goto(sys.argv[1])
    page.wait_for_selector('#playButton')
    page.evaluate("""async()=>{
        window.s=(await import('./js/config.js')).state;
        window.runner=(await import('./js/character.js')).getPlayerRoot();
    }""")
    page.click('#playButton')
    for index in [1,4,5]:
        page.evaluate("""index=>{
            samples.length=0;
            s.trackPieces.slice(0,index).forEach(p=>p.done=true);
            s.distance=index*24+11.8;
            s.chaserDistance=5;
        }""",index)
        phase = 'caught' if index==1 else 'falling'
        page.wait_for_function('s.gamePhase==="'+phase+'"')
        assert not page.evaluate('s.isDead')
        page.evaluate("document.querySelector('#playAgainButton').click()")
        assert page.evaluate("s.gamePhase")==phase
        if phase=='falling':
            page.wait_for_function('s.isDead')
            assert page.evaluate("s.gamePhase==='falling' && runner.position.y<=-11")
        else:
            page.wait_for_function('!runner.isEnabled()')
        assert not page.locator('#playAgainButton').is_visible()
        page.wait_for_selector('#playAgainButton')
        sounds = page.evaluate('samples')
        if index==1:
            assert len([n for n in sounds if .35<n<.6])>=5, sounds
        elif index==4:
            assert any(n>2.4 for n in sounds), sounds
        else:
            assert any(1.5<n<1.8 for n in sounds), sounds
        page.click('#playAgainButton')
        assert page.evaluate("!s.isDead && runner.isEnabled() && s.gamePhase==='playing'")
        print(index, phase, sounds)
    assert page.locator('#powerChoice').count()==0
    assert page.evaluate("s.activePowerups.every(p=>p._type!=='all')")
    page.evaluate('s.chargeCoins=29')
    page.wait_for_function('s.fullTimer>0')
    assert page.evaluate('s.shieldActive && s.magnetActive && s.strongBoost && s.fullTimer>9')
    assert page.locator('#hudPowerups span').count()==1
    page.evaluate('s.distance=35.95')
    page.wait_for_function('!s.shieldActive')
    assert page.evaluate("s.gamePhase==='playing' && s.fullTimer>0 && s.magnetActive && s.strongBoost")
    page.evaluate('''async()=>{
        const powers=await import('./js/powerups.js');
        powers.updatePowerups(10);
        if(s.fullTimer || s.magnetActive || s.boostActive) throw Error('mode did not expire');
        const item=s.activePowerups[0];
        if(item._type!=='super') throw Error('missing blue lightning');
        s.trackPieces.filter(p=>p._pieceZ<item._trackDist-5).forEach(p=>p.done=true);
        s.targetLane=s.playerX=item._lane;
        s.distance=item._trackDist-.6;
    }''')
    page.wait_for_function('s.strongBoost && s.boostTimer>9')
    assert not errors, errors
    browser.close()
    print('All endings, audio, restart and strong boost passed')
