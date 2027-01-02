"""Run with python test_actions.py <game URL>."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(has_touch=True, viewport={'width':720,'height':480})
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.roars = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
            if(this.buffer.duration>1) {
                const data=this.buffer.getChannelData(0);
                if(!data.some(x=>Math.abs(x)>.1)) throw Error('silent roar');
                roars.push(this.buffer.duration);
            }
            return start.apply(this,args);
        };
    """)
    page.goto(sys.argv[1])
    page.wait_for_selector('#playButton')
    page.evaluate("""async()=>{
        window.s=(await import('./js/config.js')).state;
        window.track=await import('./js/track.js');
        window.player=(await import('./js/character.js')).getPlayerRoot();
    }""")
    page.click('#playButton')
    assert page.evaluate('roars.length===0')
    for key in ['Space','tap','ArrowUp']:
        if key=='tap':
            page.touchscreen.tap(350,350)
        else:
            page.keyboard.press(key)
        page.wait_for_function('s.isJumping && s.playerVelocityY<1')
        assert page.evaluate('player.rotation.x>2') == (key!='ArrowUp')
        page.wait_for_function('!s.isJumping && player.rotation.x===0')
    page.evaluate('s.gameTime=6; s.chaserDistance=4')
    page.wait_for_function('roars.length===2')
    page.evaluate('s.gameTime=12; s.chaserDistance=3.6')
    page.wait_for_function('s.gameTime>12.2')
    assert page.evaluate('roars.length===2')
    page.evaluate('s.soundEnabled=false; s.chaserDistance=6')
    page.wait_for_function('s.gameTime>12.4')
    page.evaluate('s.chaserDistance=3.7; s.gameTime=13')
    page.wait_for_function('s.gameTime>13.2')
    assert page.evaluate('roars.length===2')
    page.evaluate("""()=>{
        s.gamePhase='paused';
        const seen = new Set();
        for(let i=0;i<80 && seen.size<2;i++) {
            track.resetTrack();
            const ledge=s.trackPieces[5], side=ledge.ledge;
            if(!side) throw Error('missing ledge');
            seen.add(side);
            s.trackPieces.slice(0,5).forEach(p=>p.done=true);
            s.shieldActive=false;
            s.boostActive=false;
            s.distance=132.1;
            s.playerX=side;
            if(track.updateTrack(.016)) throw Error('valid lane failed');
            s.playerX=-side;
            if(track.updateTrack(.016)?.type!=='ledge') throw Error('missing fall');
            s.playerX=0;
            s.shieldActive=true;
            if(track.updateTrack(.016)?.type!=='ledge'||s.playerX!==side) throw Error('shield');
            s.distance=140.1;
            if(track.updateTrack(.016)||!ledge.done) throw Error('exit');
        }
        if(seen.size!==2) throw Error('missing side');
    }""")
    assert not errors,errors
    browser.close()
    print('Flip, jump, roar, mute, both ledge directions and shield passed')
