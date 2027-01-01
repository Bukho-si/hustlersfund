import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { BarChart3 } from 'lucide-react';

import { EmergencyType, getEmergencyTypeConfig } from '@/lib/emergencyTypes';

interface EmergencyReportsFilteredProps {
  emergencyType: EmergencyType;
  bare?: boolean;
}

export default function EmergencyReportsFiltered({ emergencyType, bare }: EmergencyReportsFilteredProps) {
  const typeLabel = getEmergencyTypeConfig(emergencyType).label;

  const content = (
    <>
      {!bare && <AdminPageHeader title={`${typeLabel} Reports`} subtitle={`${typeLabel} emergency analytics`} />}
      <Card>
        <CardContent className="p-8 text-center">
          <BarChart3 className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="font-semibold mb-2">{typeLabel} Reports</h3>
          <p className="text-sm text-muted-foreground">
            {typeLabel} fund reports and analytics coming soon.
          </p>
        </CardContent>
      </Card>
    </>
  );

  return bare ? content : <AppLayout requireAdmin>{content}</AppLayout>;
}
