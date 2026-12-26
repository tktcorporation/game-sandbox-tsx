from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright
out=Path(sys.argv[1]).resolve()
temp=out / 'screens'
temp.mkdir(exist_ok=True)
docs=Path(__file__).resolve().parents[1]
reader=out/'Astra63_Extraction_FPS.html'
names=['01-visuals-map.md','02-concept-systems.md','Astra63_Extraction_FPS.md','REFERENCES.md']
md=[(out/name).read_text() for name in names]
for n in (names[0],names[1],names[3]): assert (out/n).read_bytes()==(docs/n).read_bytes()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'))
 ctx=browser.new_context(permissions=['clipboard-read','clipboard-write'])
 page=ctx.new_page()
 def serve(r):
  if r.request.url=='https://reader.test/':r.fulfill(path=reader,content_type='text/html; charset=utf-8')
  else: r.abort()
 page.route('**/*',serve)
 errors=[]
 page.on('pageerror',lambda msg:errors.append(str(msg)))
 page.goto('https://reader.test/')
 page.set_default_timeout(9000)
 for w,h in ((1366,860),(390,844),(320,710),(844,390),(768,1024),(1920,1080)):
  page.set_viewport_size(dict(width=w,height=h))
  for i in range(4):
   page.locator('[data-ch]').nth(i).click()
   page.evaluate("document.getElementById('scene').decode()")
   assert page.evaluate('document.documentElement.scrollWidth')<=w, (w,h,i)
   assert page.evaluate('full()')==md[i]
   assert page.locator('nav a').count()==[8,8,18,5][i], (i, page.locator('nav a').count())
   assert page.evaluate("Array.from(document.querySelectorAll('nav a')).every(a=>document.getElementById(a.hash.slice(1)))")
   assert page.locator('button[aria-pressed=true]').count()==1
   assert page.evaluate('get("scene").naturalWidth')==960
   if w in (1366,390,320) and i in (0,3):
    page.evaluate('scrollTo(0,0)')
    page.screenshot(path=str(temp/f'reader-{w}-{i}.png'))
  print('OK',w,h,'x4')
 page.set_viewport_size(dict(width=1366,height=820))
 for i in (0,1,2,3):
  page.locator('[data-ch]').nth(i).click()
  page.locator('#copy').click()
  page.wait_for_function('get("status").textContent.includes("コピーしました")')
  assert page.evaluate('navigator.clipboard.readText()')==md[i]
  with page.expect_download() as d:
   page.locator('#save').click()
  assert d.value.suggested_filename==names[i]
  assert d.value.path().read_text()==md[i]
  print('Chrome clipboard, downloaded markdown exact match',names[i],len(md[i]))
  page.locator('nav a').last.click()
  assert page.evaluate('Math.abs(document.querySelector(location.hash).getBoundingClientRect().top)<window.innerHeight')
  page.evaluate('scrollTo(0,0)')
 assert page.locator('#trace').is_visible()
 page.locator('summary').click()
 condition='魚市場の夜明け。\nテスト <img>　&'
 page.locator('#memo').fill(condition)
 page.locator('#again').click()
 page.wait_for_function('get("status").textContent.includes("コピーしました")')
 expect='【今回の条件】\n'+condition+'\n\n'+md[3]
 assert page.evaluate('navigator.clipboard.readText()')==expect
 assert page.locator('img').count()==1
 page.evaluate('Object.defineProperty(navigator,"clipboard",{value:null,configurable:true})')
 page.locator('#copy').click()
 assert page.locator('#manual').is_visible()
 assert page.locator('#manual').input_value()==expect
 assert page.evaluate('get("manual").selectionEnd')==len(expect)
 assert not errors,errors
 print('prepending custom instructions and fallback passed')
 browser.close()
