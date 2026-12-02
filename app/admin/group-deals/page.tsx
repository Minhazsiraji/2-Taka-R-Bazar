import { AdminShell } from '@/components/admin-shell'
import { SubmitButton } from '@/components/submit-button'
import { Flash } from '@/components/flash'
import { requireAdmin } from '@/lib/auth'
import { linkSupplierAccount, linkSupplierProduct, updateCommunityGeo } from '@/app/actions/group-deal-admin'
import Link from 'next/link'

export const dynamic='force-dynamic'

export default async function GroupDealAdminPage({searchParams}:{searchParams:Promise<{error?:string;notice?:string}>}){
  const {supabase}=await requireAdmin()
  const sp=await searchParams
  const [{data:products},{data:communities},{data:suppliers},{data:profiles}]=await Promise.all([
    supabase.from('products').select('id,name,brand,package_size,sku').eq('active',true).order('name'),
    supabase.from('communities').select('*').order('sort_order'),
    supabase.from('suppliers').select('id,business_name,reliability_status').eq('active',true).order('business_name'),
    supabase.from('profiles').select('id,full_name,phone').order('created_at',{ascending:false}).limit(300),
  ])

  return <AdminShell><div className="grid gap-5">
    <section><div className="card-title">Business configuration</div><h1 className="text-2xl font-black sm:text-3xl">Supplier links &amp; community location</h1><p className="muted mt-1">Maintain supplier assignments and location settings. All new Direct, Group Deal and Community Pool offers are published from the same approved form.</p><Link className="btn-primary mt-3" href="/admin/offers">Products &amp; Offers →</Link></section>
    <Flash {...sp}/>

    <section className="card p-4 sm:p-5">
      <div className="card-title">Sharp location gate</div><h2 className="mt-1 text-xl font-black">Community GPS matching</h2><p className="muted mt-1 text-sm">Use a verified community center/radius now; polygon zones can be loaded directly into the database later for building/block-level boundaries.</p>
      <div className="mt-4 grid gap-3">{communities?.map((c:any)=><form action={updateCommunityGeo} className="grid gap-2 rounded-xl border border-slate-200 p-3 md:grid-cols-[1fr_140px_140px_130px_auto]" key={c.id}>
        <input type="hidden" name="community_id" value={c.id}/><div><b>{c.name}</b><p className="muted text-xs">{c.location_matching_enabled?'Matching active':'Matching off'}</p></div>
        <input className="input" name="center_latitude" type="number" step="0.0000001" defaultValue={c.center_latitude??''} placeholder="Latitude"/>
        <input className="input" name="center_longitude" type="number" step="0.0000001" defaultValue={c.center_longitude??''} placeholder="Longitude"/>
        <input className="input" name="match_radius_m" type="number" min="100" max="10000" defaultValue={c.match_radius_m??1500}/>
        <div className="flex items-center gap-2"><label className="flex items-center gap-1 text-sm"><input type="checkbox" name="location_matching_enabled" defaultChecked={c.location_matching_enabled}/>Active</label><SubmitButton>Save</SubmitButton></div>
      </form>)}</div>
    </section>

    <section className="grid gap-4 xl:grid-cols-2">
      <form action={linkSupplierProduct} className="card grid gap-3 p-4"><div><div className="card-title">Supplier catalog</div><h2 className="text-xl font-black">Link supplier → product</h2></div><select className="input" name="supplier_id" required><option value="">Supplier</option>{suppliers?.map((s:any)=><option key={s.id} value={s.id}>{s.business_name}</option>)}</select><select className="input" name="product_id" required><option value="">Product</option>{products?.map((p:any)=><option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}</select><select className="input" name="relationship_type" defaultValue="supplier"><option value="manufacturer">Manufacturer</option><option value="distributor">Distributor</option><option value="supplier">Supplier</option><option value="vendor">Vendor</option></select><input className="input" name="supplier_sku" placeholder="Supplier SKU (optional)"/><SubmitButton>Link product</SubmitButton></form>

      <form action={linkSupplierAccount} className="card grid gap-3 p-4"><div><div className="card-title">Supplier login</div><h2 className="text-xl font-black">Link signed-in account → supplier</h2></div><select className="input" name="supplier_id" required><option value="">Supplier</option>{suppliers?.map((s:any)=><option key={s.id} value={s.id}>{s.business_name}</option>)}</select><select className="input" name="user_id" required><option value="">Customer/account</option>{profiles?.map((p:any)=><option key={p.id} value={p.id}>{p.full_name||'Unnamed'} · {p.phone||p.id}</option>)}</select><select className="input" name="role" defaultValue="analyst"><option value="owner">Owner</option><option value="manager">Manager</option><option value="analyst">Analyst</option></select><SubmitButton>Grant supplier access</SubmitButton></form>
    </section>


  </div></AdminShell>
}
