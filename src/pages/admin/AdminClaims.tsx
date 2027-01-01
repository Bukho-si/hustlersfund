import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { EmergencyType, EMERGENCY_TYPES } from '@/lib/emergencyTypes';
import { AdminModule } from '@/lib/roles';
import EmergencyEventsFiltered from '@/components/emergency/EmergencyEventsFiltered';
import EmergencyPaymentsFiltered from '@/components/emergency/EmergencyPaymentsFiltered';
import EmergencyReportsFiltered from '@/components/emergency/EmergencyReportsFiltered';

const MODULE_FOR: Record<EmergencyType, AdminModule> = {
  funeral: 'funeral_events',
  accident: 'accident_events',
  loss_of_member: 'loss_of_member',
  loss_of_beneficiary: 'loss_of_beneficiary',
};

export default function AdminClaims() {
  const { canAccessModule } = useAuth();
  const [type, setType] = useState<EmergencyType>('funeral');
  const [tab, setTab] = useState('events');

  const allowedTypes = (Object.keys(EMERGENCY_TYPES) as EmergencyType[])
    .filter((t) => canAccessModule(MODULE_FOR[t]));

  const selectedType = allowedTypes.includes(type) ? type : allowedTypes[0];

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Claims" subtitle="Emergency events, payments and reports" />

      <div className="flex gap-1.5 mb-3 flex-wrap">
        {allowedTypes.map((t) => (
          <Button
            key={t}
            size="sm"
            variant={selectedType === t ? 'default' : 'outline'}
            onClick={() => setType(t)}
          >
            {EMERGENCY_TYPES[t].label}
          </Button>
        ))}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full mb-4">
          <TabsTrigger value="events" className="flex-1">Events</TabsTrigger>
          <TabsTrigger value="payments" className="flex-1">Payments</TabsTrigger>
          <TabsTrigger value="reports" className="flex-1">Reports</TabsTrigger>
        </TabsList>

        {selectedType && (
          <>
            <TabsContent value="events">
              <EmergencyEventsFiltered emergencyType={selectedType} bare />
            </TabsContent>
            <TabsContent value="payments">
              <EmergencyPaymentsFiltered emergencyType={selectedType} bare />
            </TabsContent>
            <TabsContent value="reports">
              <EmergencyReportsFiltered emergencyType={selectedType} bare />
            </TabsContent>
          </>
        )}
      </Tabs>
    </AppLayout>
  );
}
