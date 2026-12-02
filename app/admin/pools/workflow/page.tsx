import {redirect} from 'next/navigation'
import {requireAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
// Superseded by the approved single product/offer workflow.
export default async function Page(){
 await requireAdmin()
 redirect('/admin/offers')
}
