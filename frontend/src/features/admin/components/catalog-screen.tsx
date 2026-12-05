'use client';

import { PageHeader } from '@/components/layout/page-header';
import { ProgramList } from './program-list';
import { SkillList } from './skill-list';

/** /admin/catalog: programs and skills. */
export function CatalogScreen() {
  return (
    <>
      <PageHeader eyebrow="Catalog" title="Programs & skills" description="Programs group learners for drives and eligibility. Skills are the shared list students and recruiters pick from." />
      <div className="grid gap-6 xl:grid-cols-2">
        <ProgramList />
        <SkillList />
      </div>
    </>
  );
}
