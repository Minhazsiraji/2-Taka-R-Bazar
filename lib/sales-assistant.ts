export type CatalogProduct={name:string;package_size:string;approved_unit_price:number;available_quantity:number;launch_enabled:boolean}
export type Draft={intent:string;handover:boolean;reply:string}
const clean=(s:unknown)=>String(s??'').replace(/[\r\n\t]+/g,' ').trim()
export function suggestReply(message:string,catalog:CatalogProduct[]|null):Draft{
 const m=clean(message).toLowerCase()
 const bn=/[\u0980-\u09ff]/u.test(m)
 const result=(intent:string,handover:boolean,en:string,ba:string):Draft=>({intent,handover,reply:bn?ba:en})
 if(!m)return result('unclear',true,'Thank you for contacting 2TBR. How can we help?','2TBR-এ যোগাযোগ করার জন্য ধন্যবাদ। কীভাবে সাহায্য করতে পারি?')
 if(/refund|return|complain|damage|wrong|rotten|cancel|ferot|ভুল|ফেরত|নষ্ট|অভিযোগ|বাতিল/u.test(m))
 return result('after-sales',true,'Sorry for the inconvenience. Please share your order number and a brief description. Our team will review the issue and confirm the next step.','অসুবিধার জন্য দুঃখিত। আপনার অর্ডার নম্বর ও সমস্যার সংক্ষিপ্ত বিবরণ দিন। আমাদের টিম যাচাই করে পরবর্তী পদক্ষেপ জানাবে।')
 if(/payment|bkash|বিকাশ|পেমেন্ট|paid|transaction|টাকা পাঠ|ট্রানজেকশন/u.test(m))
 return result('payment',true,'Please share the order number and transaction reference only, if you have already paid. Our team will verify the actual receipt. Never share your PIN or OTP.','পেমেন্ট করে থাকলে শুধু অর্ডার নম্বর ও ট্রানজেকশন রেফারেন্স দিন। আমাদের টিম টাকা পাওয়া যাচাই করবে। PIN বা OTP কখনো শেয়ার করবেন না।')
 if(/delivery|pickup|shipping|courier|kobe|ডেলিভারি|কবে|পিকআপ|পাঠাবেন/u.test(m))
 return result('delivery',true,'Please tell us your area and preferred pickup or home delivery option. We will confirm availability, delivery fee and timing before you place an order.','আপনার এলাকা ও পছন্দের পিকআপ অথবা হোম ডেলিভারি পদ্ধতি জানাবেন। অর্ডারের আগে প্রাপ্যতা, ডেলিভারি চার্জ ও সময় নিশ্চিত করব।')
 if(/group deal|pool|tier|group buy|গ্রুপ|পুল/u.test(m))
 return result('community purchase',true,'Group Deals and Community Pools depend on your community and the final locked tier. Please share your area; we will check the current offer and final confirmation process.','গ্রুপ ডিল ও কমিউনিটি পুলের মূল্য আপনার এলাকা ও চূড়ান্ত টিয়ারের ওপর নির্ভর করে। এলাকা জানালে বর্তমান অফার ও নিশ্চিতকরণের ধাপ দেখে জানাব।')
 const valid=(catalog??[]).filter(p=>p.launch_enabled&&Number.isFinite(Number(p.approved_unit_price))&&Number(p.approved_unit_price)>0&&Number(p.available_quantity)>0&&clean(p.name)&&clean(p.name).length<=120)
 const matching=valid.filter(p=>m.includes(clean(p.name).toLowerCase())||clean(p.name).toLowerCase().split(/\s+/).some(w=>w.length>=4&&m.includes(w)))
 if(matching.length||/price|stock|available|order|buy|product|dam|koto|pabo|দাম|কত|পাব|কিনতে|অর্ডার|পণ্য/u.test(m)){
  const products=(matching.length?matching:valid).slice(0,4)
  if(!products.length)return result('catalog enquiry',true,'Please share the product and quantity you need. We will check the current catalog and price before confirming.','কোন পণ্য কত পরিমাণে চান জানাবেন। বর্তমান মূল্য ও প্রাপ্যতা দেখে নিশ্চিত করব।')
  const list=products.map(p=>clean(p.name)+' ('+clean(p.package_size).slice(0,60)+') — BDT '+Number(p.approved_unit_price).toFixed(2)).join('\n')
  return result('catalog enquiry',false,'Current listed retail prices:\n'+list+'\nPlease confirm your product, quantity and area. Final availability and delivery fee will be checked before confirmation.','বর্তমান তালিকাভুক্ত খুচরা মূল্য:\n'+list+'\nপণ্য, পরিমাণ ও এলাকা জানান। নিশ্চিতকরণের আগে প্রাপ্যতা ও ডেলিভারি চার্জ যাচাই করা হবে।')
 }
 return result('general / human review',true,'Thank you for your message. Our team will review your enquiry and help you with the next step.','আপনার বার্তার জন্য ধন্যবাদ। আমাদের টিম আপনার প্রশ্ন দেখে পরবর্তী পদক্ষেপ জানাবে।')
}
