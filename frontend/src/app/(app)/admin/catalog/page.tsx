import type { Metadata } from 'next';
import { CatalogScreen } from '@/features/admin/components/catalog-screen';

export const metadata: Metadata = { title: 'Programs and skills' };

export default function Page() {
  return <CatalogScreen />;
}
