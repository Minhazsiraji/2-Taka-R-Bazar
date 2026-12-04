import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const read=p=>readFileSync(p,'utf8')
test('campaign product pages and catalog are crawlable and use canonical URLs',()=>{
 assert.match(read('app/shop/page.tsx'),/canonical:shopUrl/)
 assert.match(read('app/shop/item/[id]/page.tsx'),/canonical:url/)
 assert.match(read('app/shop/item/[id]/page.tsx'),/if\(!p\)notFound\(\)/)
 assert.match(read('app/sitemap.ts'),/campaign.map\(p=>/)
 assert.match(read('lib/campaign-seo.ts'),/priceCurrency:'BDT'/)
 assert.match(read('lib/campaign-seo.ts'),/replace\(\/<\/g,/)
 assert.doesNotMatch(read('lib/campaign-seo.ts'),/aggregateRating|reviewCount|vendor_unit_cost/)
})
test('all generated responsive images exist and source map has only public product URLs',()=>{
 const m=JSON.parse(read('lib/campaign-image-variants.json'))
 assert.equal(Object.keys(m).length,10)
 for(const [url,key] of Object.entries(m)){
  assert.match(url,/^https:\/\/sukabonfjcnaavjgjyuy\.supabase\.co\/storage\/v1\/object\/public\/product-images\//)
  assert.match(key,/^[a-f0-9]{24}$/)
  for(const w of [320,640])assert.ok(statSync('public/campaign-media/'+key+'-'+w+'.webp').size>100)
 }
 assert.match(read('components/campaign-shop.tsx'),/loading=\{index<2\?"eager":"lazy"\}/)
})
test('service worker ignores API, documents, customer and cross-origin requests',()=>{
 const handlers={}
 const origin='https://2takarbazar.com'
 const caches={open:async()=>({match:async()=>undefined,put:async()=>{}})}
 runInNewContext(read('public/sw.js'),{self:{location:{origin},addEventListener:(name,f)=>handlers[name]=f},URL,caches,fetch:async()=>({ok:true,type:'basic',headers:{get:()=> 'private, no-store'}})})
 for(const [url,dest,method] of [[origin+'/api/notifications/status','','GET'],[origin+'/launch-orders/abc','','GET'],[origin+'/shop','document','GET'],['https://external.example/image','image','GET'],[origin+'/_next/static/example.js','script','POST']]){
  let called=false
  handlers.fetch({request:{url,destination:dest,method},respondWith:()=>{called=true}})
  assert.equal(called,false,url)
 }
 let p
 handlers.fetch({request:{url:origin+'/_next/static/example.js',destination:'script',method:'GET'},respondWith:v=>p=v})
 assert.ok(p)
 return p
})
test('Meta product detail path supported by matching browser and server allowlists',()=>{
 for(const p of ['components/meta-tracking.tsx','app/api/meta/events/route.ts'])assert.ok(read(p).includes('shop\\/item'))
 assert.match(read('components/meta-tracking.tsx'),/!consent\(\)\|\|!safeLocation\(\)/)
})
