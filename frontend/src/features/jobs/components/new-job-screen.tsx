'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/page-header';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { useCreateJob } from '../queries';
import { JobForm } from './job-form';

/** /company/[companyId]/jobs/new: create a draft, then open it. */
export function NewJobScreen() {
  const { companyId } = useCompany();
  const createJob = useCreateJob(companyId);
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader
        back={{ href: routes.company.jobs(companyId), label: 'Jobs' }}
        eyebrow="New job"
        title="Create a job"
        description="Jobs start as drafts. Publish when you are ready; students see it straight away."
      />
      <JobForm
        submitLabel="Save draft"
        onSubmit={async (values) => {
          const job = await createJob.mutateAsync(values);
          toast('Draft saved. Review it and publish when ready.');
          router.push(routes.company.job(companyId, job.id));
        }}
      />
    </>
  );
}
