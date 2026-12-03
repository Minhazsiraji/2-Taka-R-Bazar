export type OrderAmount={id:string;subtotal:number|string;delivery_fee:number|string|null;total_amount:number|string}
export function reconcilePaidOrders(rows:OrderAmount[]){
 let goods=0,delivery=0,total=0
 const ids=new Set<string>()
 for(const r of rows){
  if(!r.id||ids.has(r.id))throw Error('Duplicate order')
  ids.add(r.id)
  const values=[r.subtotal,r.delivery_fee,r.total_amount]
  if(values.some(x=>x===null||x===''||!Number.isFinite(Number(x))||Number(x)<0))throw Error('Invalid amount')
  const [s,d,t]=values.map(x=>Math.round(Number(x)*100))
  if(s+d!==t)throw Error('Order total mismatch')
  goods+=s;delivery+=d;total+=t
  if(!Number.isSafeInteger(total))throw Error('Amount exceeds supported precision')
 }
 return {count:ids.size,goods:goods/100,delivery:delivery/100,total:total/100}
}
