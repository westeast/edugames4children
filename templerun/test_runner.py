# Run with python test_runner.py http://localhost:8271/templerun/
from playwright.sync_api import sync_playwright
import sys

with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(has_touch=True,user_agent='Android Mobile',viewport={'width':800,'height':550})
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('requestfailed',lambda r:print(r.url,r.failure))
 p.goto(sys.argv[1],timeout=120000)
 p.click('#libraryButton',timeout=60000)
 p.fill('#templeLibrary input','mao')
 assert 'māo' in p.locator('#templeLibrary ul').inner_text()
 p.click('#templeLibrary button[data-category=en]')
 p.fill('#templeLibrary input','apple')
 assert '苹果' in p.locator('#templeLibrary ul').inner_text()
 p.click('#templeLibrary [data-close]')
 p.click('#playButton',timeout=60000)
 p.evaluate("""async()=>{window.s=(await import('./js/config.js')).state}""")
 p.keyboard.press('ArrowRight')
 p.wait_for_function('s.playerX>.5')
 p.keyboard.press('ArrowLeft')
 p.click('#pauseButton')
 p.click('#resumeButton')
 treasure=p.locator('#treasure')
 treasure.wait_for(state='visible')
 assert '选汉字' in treasure.locator('strong').inner_text()
 assert treasure.locator('small').count()==0
 choices=treasure.locator('span').all_text_contents()
 assert len(choices)==3 and len({choice.strip() for choice in choices if choice.strip()})==3
 p.wait_for_function("s.gamePhase==='learning' || document.querySelector('#treasure .winner')")
 if p.evaluate("s.gamePhase==='learning'"):
  treasure.locator('span').filter(has_text='马').click()
  p.locator('#continueRun').click()
 assert 18 <= p.evaluate('s.distance') < 23.5
 assert p.locator('#treasureResult').text_content().strip()

 p.wait_for_function('s.distance >= 28')
 assert p.evaluate("""()=>{
   const piece=s.trackPieces.find(piece=>piece._pieceZ<=28 && 28<piece._pieceZ+piece._pieceLength)
   return piece.getChildMeshes().some(mesh=>mesh.name==='slate' &&
     Math.abs(mesh.position.z-(28.5-piece._pieceZ))<mesh.scaling.z/2 &&
     mesh.material.diffuseTexture.isReady())
 }""")

 p.evaluate("""()=>{
 // Force the first reward to be a shield; let it absorb the missed gap.
 const reward=s.activePowerups[0]
 reward._type='shield'
 reward._lane=0
 let acted=new Set()
 function pilot(){
   const a=s.trackPieces.find(x=>x.kind&&!x.done)
   if(a && a.index<4 && !acted.has(a.index) && a._pieceZ+12-s.distance<2){
     const key='Arrow'+({left:'Left',right:'Right',jump:'Up',gap:'Up',slide:'Down'})[a.kind]
     window.dispatchEvent(new KeyboardEvent('keydown',{key,code:key}))
     window.dispatchEvent(new KeyboardEvent('keyup',{key,code:key}))
     acted.add(a.index)
   }
   if(s.distance<130)requestAnimationFrame(pilot)
 }
 pilot()
 }""")
 p.wait_for_selector('#playAgainButton',timeout=65000)
 print(p.evaluate('[s.distance,s.coins,s.gamePhase]'))
 assert p.evaluate('s.coins>0 && !s.shieldActive')
 assert 132 <= p.evaluate('s.distance') < 134
 p.click('#playAgainButton')
 p.set_viewport_size({'width':390,'height':780})
 treasure.wait_for(state='visible')
 assert treasure.locator('small').count()==0
 p.wait_for_timeout(1000)
 assert p.evaluate("s.distance < 20 && s.gamePhase==='playing'")
 assert not errors, errors
 c=p.context.new_cdp_session(p)
 for event,x in [('touchStart',110),('touchMove',220),('touchEnd',None)]:
  c.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=[] if not x else [dict(x=x,y=540)]))
 p.wait_for_function('s.targetLane===1',timeout=2500)
 assert not errors, errors
 print('Restart and mobile swipe OK')
 b.close()
