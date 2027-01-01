import React from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { LeadsTable } from '../components/leads/LeadsTable';

const LeadsPage: React.FC = () => {
  return (
    <DashboardLayout>
      <LeadsTable />
    </DashboardLayout>
  );
};

export default LeadsPage;
