'use client';

import { use } from 'react';
import { StaffShell } from '../../../../../components/staff-shell';
import { VisualEditor } from '../../../../../components/visual-editor';

export default function VisualPage({
  params,
}: {
  params: Promise<{ topicId: string; revisionId: string }>;
}) {
  const { topicId, revisionId } = use(params);
  return (
    <StaffShell>
      {(me) => <VisualEditor topicId={topicId} revisionId={revisionId} roles={me.roles} />}
    </StaffShell>
  );
}
