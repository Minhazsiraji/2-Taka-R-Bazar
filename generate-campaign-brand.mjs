import sharp from 'sharp'
import {stat} from 'node:fs/promises'
for(const [source,target,width] of [['public/brand-mark-teal.svg','public/campaign-media/brand-mark-v1.png',144],['public/brand-favicon.svg','public/campaign-media/brand-favicon-v1.png',64]]){
 const buf=await sharp(source,{density:144}).resize(width,width,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).png({compressionLevel:9,palette:true,quality:100}).toBuffer()
 const img=sharp(buf);const meta=await img.metadata();const stats=await img.stats()
 if(meta.width!==width||meta.height!==width||stats.channels.every(x=>x.stdev===0))throw Error('Invalid brand rendering')
 await img.toFile(target)
 console.log(JSON.stringify({source,target,original:(await stat(source)).size,optimized:(await stat(target)).size,width,height:meta.height}))
}
