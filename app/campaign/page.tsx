import Link from 'next/link'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Product={product_id:string;name:string;package_size:string;approved_unit_price:number;available_quantity:number;launch_enabled:boolean;offer_id?:string}
async function save(form:FormData){
 'use server'
 const {supabase}=await requireSuperAdmin()
 const ids=form.getAll('product_id').map(String)
 if(ids.length>100||ids.some(id=>!uuid.test(id))||new Set(ids).size!==ids.length||form.get('attested')!=='on')redirect('/campaign?result=invalid')
 const r=await supabase.rpc('campaign_set_products',{p_ids:ids})
 revalidatePath('/campaign')
 redirect('/campaign?result='+(r.error?'failed':'saved'))
}
export default async function CampaignPage({searchParams}:{searchParams:Promise<{result?:string}>}){
 const {supabase}=await requireSuperAdmin(),sp=await searchParams
 const [catalog,selection]=await Promise.all([supabase.rpc('get_public_launch_catalog',{p_product_id:null}),supabase.from('campaign_storefront_products').select('product_id,enabled')])
 const error=catalog.error||selection.error
 const products=(Array.isArray(catalog.data)?catalog.data as Product[]:[]).filter(p=>p.launch_enabled&&!p.offer_id&&Number(p.approved_unit_price)>0)
 const selected=new Set((selection.data??[]).filter(p=>p.enabled).map(p=>p.product_id))
 return <AdminShell><div className="grid gap-4"><header className="card"><h1 className="text-3xl font-black">Campaign shop</h1><p className="muted">Choose direct-sale products shown on the dedicated storefront. This does not unpublish products or change Group Deals, Pools or existing orders.</p><Link className="btn-secondary mt-3 inline-block" href="https://2takarbazar.com/shop">Open campaign shop</Link></header>
 {sp.result&&<p role="status" className={sp.result==='saved'?'notice':'error'}>{sp.result==='saved'?'Campaign selection saved.':'Selection not saved. Please review and try again.'}</p>}
 {error?<p className="error">Catalog unavailable. No changes allowed.</p>:<form action={save} className="card grid gap-3"><h2 className="section-title">Published direct-sale products</h2>
 {products.map(p=><label key={p.product_id} className="flex gap-3 items-start border rounded-md p-3"><input type="checkbox" name="product_id" value={p.product_id} defaultChecked={selected.has(p.product_id)}/><span><b>{p.name}</b> · {p.package_size} · ৳{Number(p.approved_unit_price).toLocaleString('en-BD')} · {p.available_quantity} available</span></label>)}
 {!products.length&&<p>No published direct-sale products.</p>}
 <label className="flex gap-2"><input type="checkbox" name="attested" required/>Save this selection. Unchecked products will be hidden only from the campaign shop.</label>
 <button type="submit" className="btn-primary">Save campaign selection</button></form>}
 <div className="card"><h2 className="section-title">Manual COD workflow</h2><p>Customer submits address and products. Review Dhaka zone, negotiate discount, fee and commission, then confirm agreed COD in Website orders.</p><Link href="/website-orders" className="btn-secondary mt-2 inline-block">Website orders</Link></div></div></AdminShell>
}
