import Link from 'next/link'
import {redirect} from 'next/navigation'
import {requireSuperAdmin} from '@/lib/auth'
async function logout(){'use server';const {supabase}=await requireSuperAdmin();await supabase.auth.signOut({scope:'local'});redirect('/login')}
export async function AdminShell({children}:{children:React.ReactNode}){
 await requireSuperAdmin()
 return <div className="workspace"><aside className="sidebar"><div className="identity"><span className="brand-mark">2৳</span><div><strong>2TBR CRM</strong><small>Owner workspace</small></div></div><nav aria-label="CRM navigation">
  <Link href="/dashboard">Overview</Link>
  <Link href="/inbox">Unified inbox</Link>
  <Link href="/leads">Lead pipeline</Link>
  <Link href="/all-orders">All orders</Link>
  <Link href="/website-orders">Website orders</Link>
  <Link href="/campaign">Campaign shop</Link>
  <Link href="/orders">Social orders</Link>
  <Link href="/settlements">Deal &amp; Pool settlement</Link>
  <Link href="/retail-finance">Retail finance</Link>
  <Link href="/website-funnel">Website funnel</Link>
  <Link href="/meta-conversions">Meta conversions</Link>
 </nav><form action={logout}><button className="logout">Sign out</button></form></aside><main className="content"><header className="topbar"><span>Sales & customer intelligence</span><span className="secure">Owner access</span></header>{children}</main></div>
}
