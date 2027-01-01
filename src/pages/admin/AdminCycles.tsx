 import { useState } from 'react';
 import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
 import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
 import { Button } from '@/components/ui/button';
 import { Badge } from '@/components/ui/badge';
 import { 
   useContributionCycles, 
   useCreateCycle, 
   useUpdateCycle,
   useDeleteCycle,
   type ContributionCycle,
   type CycleFormData 
 } from '@/hooks/useContributionCycles';
 import { CycleFormDialog } from '@/components/cycles/CycleFormDialog';
 import { format } from 'date-fns';
 import { Plus, Calendar, Clock, CheckCircle, XCircle, Edit2, MoreVertical, Trash2, Power, ClipboardList, Lock, LockOpen } from 'lucide-react';
 import { Skeleton } from '@/components/ui/skeleton';
 import { useToast } from '@/hooks/use-toast';
 import { useQueryClient } from '@tanstack/react-query';
 import { supabase } from '@/integrations/supabase/client';
 import { yearEndRpc } from '@/lib/yearEndRpc';
 import { useContributionSettings } from '@/hooks/useContributionSettings';
 import { ContributionRegister } from '@/components/admin/ContributionRegister';
 import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
 import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
 } from '@/components/ui/dropdown-menu';
 import {
   AlertDialog,
   AlertDialogAction,
   AlertDialogCancel,
   AlertDialogContent,
   AlertDialogDescription,
   AlertDialogFooter,
   AlertDialogHeader,
   AlertDialogTitle,
 } from '@/components/ui/alert-dialog';
 
 export default function AdminCycles() {
   const { toast } = useToast();
   const queryClient = useQueryClient();
   const { settings } = useContributionSettings();
   const { data: cycles, isLoading } = useContributionCycles();
   const createCycle = useCreateCycle();
   const updateCycle = useUpdateCycle();
   const deleteCycle = useDeleteCycle();
   
   const [dialogOpen, setDialogOpen] = useState(false);
   const [editingCycle, setEditingCycle] = useState<ContributionCycle | null>(null);
   const [deleteConfirmCycle, setDeleteConfirmCycle] = useState<ContributionCycle | null>(null);
   const [endTermOpen, setEndTermOpen] = useState(false);
   const [ending, setEnding] = useState(false);
   const [registerOpen, setRegisterOpen] = useState(false);
   const [togglingFreeze, setTogglingFreeze] = useState(false);
 
   const handleCreate = (data: CycleFormData) => {
     createCycle.mutate(data, {
       onSuccess: () => setDialogOpen(false),
     });
   };
 
   const handleUpdate = (data: CycleFormData) => {
     if (!editingCycle) return;
     updateCycle.mutate(
       { id: editingCycle.id, updates: data },
       { onSuccess: () => setEditingCycle(null) }
     );
   };
 
   const handleSetStatus = (cycle: ContributionCycle, isClosed: boolean) => {
     updateCycle.mutate({
       id: cycle.id,
       updates: { is_closed: isClosed },
     });
   };
 
   const handleDelete = () => {
     if (!deleteConfirmCycle) return;
     deleteCycle.mutate(deleteConfirmCycle.id, {
       onSuccess: () => setDeleteConfirmCycle(null),
     });
   };

   const handleEndTerm = async () => {
     setEnding(true);
     try {
       const { data, error } = await yearEndRpc('end_contribution_term', {});
       if (error) throw error;
       const result = data as { cycles_closed?: number; arrears_notified?: number } | null;
       toast({
         title: 'Term ended',
         description: `${result?.cycles_closed ?? 0} cycle(s) closed, ${result?.arrears_notified ?? 0} member(s) notified to catch up.`,
       });
       setEndTermOpen(false);
       queryClient.invalidateQueries({ queryKey: ['contribution-cycles'] });
     } catch (err: any) {
       toast({ title: 'Failed to end term', description: err.message, variant: 'destructive' });
     } finally {
       setEnding(false);
     }
   };

   const toggleFreeze = async () => {
     setTogglingFreeze(true);
     try {
       const { error } = await yearEndRpc('set_catch_up_freeze', { _frozen: !settings.catch_up_freeze });
       if (error) throw error;
       toast({ title: settings.catch_up_freeze ? 'Contributions unfrozen' : 'Contributions frozen' });
       queryClient.invalidateQueries({ queryKey: ['contribution-settings'] });
     } catch (err: any) {
       toast({ title: 'Failed to toggle freeze', description: err.message, variant: 'destructive' });
     } finally {
       setTogglingFreeze(false);
     }
   };
 
   const openEditDialog = (cycle: ContributionCycle) => {
     setEditingCycle(cycle);
   };
 
   return (
     <AppLayout requireAdmin>
        <AdminPageHeader
          title="Contribution Cycles"
          subtitle="Manage weekly payment cycles"
            actions={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setRegisterOpen(true)}>
                <ClipboardList className="h-4 w-4 mr-1" />
                Register
              </Button>
              <Button size="sm" variant="outline" onClick={toggleFreeze} disabled={togglingFreeze}>
                {settings.catch_up_freeze ? <LockOpen className="h-4 w-4 mr-1" /> : <Lock className="h-4 w-4 mr-1" />}
                {settings.catch_up_freeze ? 'Unfreeze' : 'Freeze'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEndTermOpen(true)}>
                <Power className="h-4 w-4 mr-1" />
                End Term
             </Button>
             <Button size="sm" onClick={() => setDialogOpen(true)}>
               <Plus className="h-4 w-4 mr-1" />
               New Cycle
             </Button>
           </div>
         }
       />
 
       {isLoading ? (
         <div className="space-y-3">
           {[1, 2, 3].map((i) => (
             <Card key={i}>
               <CardContent className="p-4">
                 <Skeleton className="h-20 w-full" />
               </CardContent>
             </Card>
           ))}
         </div>
       ) : cycles?.length === 0 ? (
         <Card>
           <CardContent className="p-8 text-center">
             <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
             <h3 className="font-medium mb-1">No Cycles Yet</h3>
             <p className="text-sm text-muted-foreground mb-4">
               Create your first contribution cycle to start accepting payments.
             </p>
             <Button onClick={() => setDialogOpen(true)}>
               <Plus className="h-4 w-4 mr-1" />
               Create First Cycle
             </Button>
           </CardContent>
         </Card>
       ) : (
         <div className="space-y-3">
           {cycles?.map((cycle) => (
             <Card 
               key={cycle.id} 
               className={cycle.is_closed ? 'opacity-60' : ''}
             >
               <CardHeader className="pb-2">
                 <div className="flex items-center justify-between">
                   <CardTitle className="text-base flex items-center gap-2">
                     <Calendar className="h-4 w-4 text-primary" />
                     Week of {format(new Date(cycle.week_start_date), 'MMM d, yyyy')}
                   </CardTitle>
                   <div className="flex items-center gap-2">
                     <Badge variant={cycle.is_closed ? 'secondary' : 'default'}>
                       {cycle.is_closed ? 'Closed' : 'Active'}
                     </Badge>
                     <DropdownMenu>
                       <DropdownMenuTrigger asChild>
                         <Button variant="ghost" size="icon" className="h-8 w-8">
                           <MoreVertical className="h-4 w-4" />
                         </Button>
                       </DropdownMenuTrigger>
                       <DropdownMenuContent align="end" className="bg-popover z-50">
                         <DropdownMenuItem onClick={() => openEditDialog(cycle)}>
                           <Edit2 className="h-4 w-4 mr-2" />
                           Edit Cycle
                         </DropdownMenuItem>
                         <DropdownMenuSeparator />
                         <DropdownMenuItem 
                           onClick={() => handleSetStatus(cycle, false)}
                           disabled={!cycle.is_closed}
                         >
                           <CheckCircle className="h-4 w-4 mr-2 text-success" />
                           Set Active
                         </DropdownMenuItem>
                         <DropdownMenuItem 
                           onClick={() => handleSetStatus(cycle, true)}
                           disabled={cycle.is_closed}
                         >
                           <XCircle className="h-4 w-4 mr-2 text-warning" />
                           Set Closed
                         </DropdownMenuItem>
                         <DropdownMenuSeparator />
                         <DropdownMenuItem 
                           onClick={() => setDeleteConfirmCycle(cycle)}
                           className="text-destructive focus:text-destructive"
                         >
                           <Trash2 className="h-4 w-4 mr-2" />
                           Delete
                         </DropdownMenuItem>
                       </DropdownMenuContent>
                     </DropdownMenu>
                   </div>
                 </div>
               </CardHeader>
               <CardContent className="pt-0">
                 <div className="grid grid-cols-2 gap-3">
                   <div className="bg-muted/50 rounded-lg p-3">
                     <p className="text-xs text-muted-foreground mb-1">Period</p>
                     <p className="text-sm font-medium">
                       {format(new Date(cycle.week_start_date), 'MMM d')} – {format(new Date(cycle.week_end_date), 'MMM d')}
                     </p>
                   </div>
                   <div className="bg-warning/10 rounded-lg p-3">
                     <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                       <Clock className="h-3 w-3" />
                       Deadline
                     </p>
                     <p className="text-sm font-medium">
                       {format(new Date(cycle.deadline), 'EEE, MMM d HH:mm')}
                     </p>
                   </div>
                 </div>
               </CardContent>
             </Card>
           ))}
         </div>
       )}
 
       {/* Create Dialog */}
       <CycleFormDialog
         open={dialogOpen}
         onOpenChange={setDialogOpen}
         onSubmit={handleCreate}
         isLoading={createCycle.isPending}
       />
 
       {/* Edit Dialog */}
       <CycleFormDialog
         open={!!editingCycle}
         onOpenChange={(open) => !open && setEditingCycle(null)}
         onSubmit={handleUpdate}
         isLoading={updateCycle.isPending}
         defaultValues={editingCycle ? {
           week_start_date: editingCycle.week_start_date,
           week_end_date: editingCycle.week_end_date,
           deadline: editingCycle.deadline,
           closes_on: editingCycle.closes_on,
         } : undefined}
         isEditing
       />
 
       {/* Delete Confirmation */}
       <AlertDialog open={!!deleteConfirmCycle} onOpenChange={(open) => !open && setDeleteConfirmCycle(null)}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>Delete Contribution Cycle?</AlertDialogTitle>
             <AlertDialogDescription>
               This will permanently delete the cycle for{' '}
               <strong>
                 {deleteConfirmCycle && format(new Date(deleteConfirmCycle.week_start_date), 'MMM d, yyyy')}
               </strong>. 
               This action cannot be undone. Payments linked to this cycle may be affected.
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogCancel>Cancel</AlertDialogCancel>
             <AlertDialogAction 
               onClick={handleDelete}
               className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
             >
               {deleteCycle.isPending ? 'Deleting...' : 'Delete'}
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

       {/* End Term Confirmation */}
       <AlertDialog open={endTermOpen} onOpenChange={setEndTermOpen}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>End the contribution term?</AlertDialogTitle>
             <AlertDialogDescription>
               This will close all open cycles (stopping new weekly contributions) and
               notify members who have an outstanding subscription shortfall to catch up.
               This action cannot be undone.
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogCancel disabled={ending}>Cancel</AlertDialogCancel>
             <AlertDialogAction onClick={handleEndTerm} disabled={ending}>
               {ending ? 'Ending…' : 'End Term'}
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

       {/* Register */}
       <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
         <DialogContent className="sm:max-w-4xl">
           <DialogHeader>
             <DialogTitle className="flex items-center gap-2">
               <ClipboardList className="h-5 w-5 text-accent" />
               Member Register & Arrears
             </DialogTitle>
           </DialogHeader>
           <ContributionRegister />
         </DialogContent>
       </Dialog>
     </AppLayout>
   );
 }
