import { requirePermission } from '@/lib/require-permission'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePermission('customers.view')
  return <>{children}</>
}
