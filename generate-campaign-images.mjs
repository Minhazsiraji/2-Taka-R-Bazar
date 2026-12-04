import sharp from 'sharp'
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const html=execFileSync('curl.exe',['-fsS','--max-time','25','https://2takarbazar.com/shop'],{encoding:'utf8',maxBuffer:2e6})
const urls=[...html.matchAll(/<article[^>]*>.*?<img[^>]+src="([^"]+)"/gs)].map(m=>m[1])
if(urls.length!==10||new Set(urls).size!==10)throw Error('Expected ten product images')
await mkdir('public/campaign-media',{recursive:true})
let original=0,small=0,large=0;const variants={}
for(const url of urls){
 if(!/^https:\/\/sukabonfjcnaavjgjyuy\.supabase\.co\/storage\/v1\/object\/public\/product-images\/[a-z0-9/-]+\.webp$/.test(url))throw Error('Invalid source image')
 const bytes=execFileSync('curl.exe',['-fsS','--max-time','25',url],{maxBuffer:6e6})
 const info=await sharp(bytes).metadata();if(!info.width||!info.height||info.width*info.height>25e6)throw Error('Invalid image')
 const key=createHash('sha256').update(url).update(bytes).digest('hex').slice(0,24)
 for(const width of [320,640]){
 const out=await sharp(bytes).resize(width,width,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp({quality:width===320?80:83,effort:4}).toBuffer()
 await writeFile('public/campaign-media/'+key+'-'+width+'.webp',out)
 if(width===320)small+=out.length;else large+=out.length
 }
 original+=bytes.length;variants[url]=key
}
await writeFile('lib/campaign-image-variants.json',JSON.stringify(variants,null,2)+'\n')
console.log(JSON.stringify({images:urls.length,originalBytes:original,mobile320Bytes:small,large640Bytes:large}))
