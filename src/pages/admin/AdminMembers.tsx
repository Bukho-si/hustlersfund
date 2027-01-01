import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { csvRow } from '@/lib/csv';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { formatDate, formatCurrency } from '@/lib/constants';
import { useContributionSettings, getJoiningFeeTotal, getWeeklySubscription, getPetrolLoanMax, getPersonalLoanMax } from '@/hooks/useContributionSettings';
import { Users, Phone, Car, Search, Shield, ShieldCheck, Eye, Loader2, X, CheckSquare, Download, Trash2, KeyRound, BellRing, MessageSquare, UserPlus, ArrowRightLeft } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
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
import { Input } from '@/components/ui/input';
import { SlotTransferDialog } from '@/components/admin/SlotTransferDialog';
import { SlotTransfersManager } from '@/components/admin/SlotTransfersManager';
import { RelinquishSlotDialog } from '@/components/admin/RelinquishSlotDialog';
import { MemberExitDialog } from '@/components/admin/MemberExitDialog';

interface Member {
  id: string;
  user_id: string;
  full_name: string;
  phone: string | null;
  vehicle_reg: string | null;
  uber_driver_id: string | null;
  status: string;
  joining_fee_paid: boolean;
  joining_fee_paid_total: number;
  membership_slots: number;
  join_date: string;
  isAdmin?: boolean;
  email?: string;
}

interface MemberDetails {
  totalPayments: number;
  pendingPayments: number;
  activeLoans: number;
  outstandingLoanBalance: number;
}

export default function AdminMembers() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { settings } = useContributionSettings();
  const [members, setMembers] = useState<Member[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<Member[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [processingRoleId, setProcessingRoleId] = useState<string | null>(null);
  const [processingSlotsId, setProcessingSlotsId] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [memberDetails, setMemberDetails] = useState<MemberDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  
  // Bulk selection state
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());
  const [bulkSlotsValue, setBulkSlotsValue] = useState<string>('');
  const [bulkStatusValue, setBulkStatusValue] = useState<string>('');
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  // Delete member state
  const [memberToDelete, setMemberToDelete] = useState<Member | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  // Password reset state
  const [resettingPasswordId, setResettingPasswordId] = useState<string | null>(null);
  
  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [isSendingReminders, setIsSendingReminders] = useState(false);
  
  // Custom reminder state
  const [customReminderOpen, setCustomReminderOpen] = useState(false);
  const [slotTransfersOpen, setSlotTransfersOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [customTarget, setCustomTarget] = useState<'selected' | 'all_active'>('all_active');
  const [isSendingCustom, setIsSendingCustom] = useState(false);
  
  // Add member state
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [isCreatingMember, setIsCreatingMember] = useState(false);

  useEffect(() => {
    fetchMembers();
  }, []);

  useEffect(() => {
    filterMembers();
    setCurrentPage(1); // Reset to first page when filters change
  }, [members, searchQuery, statusFilter]);

  // Calculate paginated members
  const totalPages = Math.ceil(filteredMembers.length / itemsPerPage);
  const paginatedMembers = filteredMembers.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const fetchMembers = async () => {
    const { data: profilesData, error: profilesError } = await supabase
      .from('member_profiles')
      .select('*')
      .order('join_date', { ascending: false });

    if (profilesError) {
      console.error('Error fetching members:', profilesError);
      toast({
        title: 'Error loading members',
        description: profilesError.message,
        variant: 'destructive',
      });
      setIsLoading(false);
      return;
    }

    // Fetch admin roles
    const { data: adminRoles } = await supabase
      .from('user_roles')
      .select('user_id')
      .eq('role', 'admin');

    const adminUserIds = new Set(adminRoles?.map(r => r.user_id) || []);
    
    // Fetch user emails from edge function
    let emailMap: Record<string, string> = {};
    try {
      const { data: emailData } = await supabase.functions.invoke('get-member-emails');
      if (emailData?.emails) {
        emailMap = emailData.emails;
      }
    } catch (error) {
      console.error('Error fetching emails:', error);
    }
    
    const membersWithRoles = (profilesData || []).map(member => ({
      ...member,
      isAdmin: adminUserIds.has(member.user_id),
      email: emailMap[member.user_id] || undefined,
    }));

    setMembers(membersWithRoles);
    setIsLoading(false);
  };

  const sendPasswordReset = async (member: Member) => {
    if (!member.email) {
      toast({
        title: 'Email not available',
        description: 'Unable to send password reset. Please check member details.',
        variant: 'destructive',
      });
      return;
    }

    setResettingPasswordId(member.user_id);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      const response = await supabase.functions.invoke('admin-reset-password', {
        body: { 
          email: member.email,
          redirectUrl: `${window.location.origin}/reset-password`
        },
      });

      if (response.error) throw response.error;

      toast({
        title: 'Password reset sent',
        description: `Reset email sent to ${member.email}`,
      });
    } catch (error: any) {
      toast({
        title: 'Failed to send reset',
        description: error.message || 'An error occurred',
        variant: 'destructive',
      });
    } finally {
      setResettingPasswordId(null);
    }
  };

  const fetchMemberDetails = async (member: Member) => {
    setLoadingDetails(true);
    setSelectedMember(member);
    setMemberDetails(null);

    try {
      const [paymentsRes, loansRes] = await Promise.all([
        supabase
          .from('payments')
          .select('status, total_amount')
          .eq('member_user_id', member.user_id),
        supabase
          .from('loans')
          .select('status, outstanding_balance')
          .eq('member_user_id', member.user_id),
      ]);

      const payments = paymentsRes.data || [];
      const loans = loansRes.data || [];

      setMemberDetails({
        totalPayments: payments.filter(p => p.status === 'verified').reduce((sum, p) => sum + Number(p.total_amount), 0),
        pendingPayments: payments.filter(p => ['submitted', 'pending_verification'].includes(p.status)).length,
        activeLoans: loans.filter(l => l.status === 'approved' && Number(l.outstanding_balance) > 0).length,
        outstandingLoanBalance: loans.filter(l => l.status === 'approved').reduce((sum, l) => sum + Number(l.outstanding_balance), 0),
      });
    } catch (error) {
      console.error('Error fetching member details:', error);
    } finally {
      setLoadingDetails(false);
    }
  };

  const toggleAdminRole = async (member: Member) => {
    setProcessingRoleId(member.user_id);

    try {
      if (member.isAdmin) {
        // Remove admin role
        const { error } = await supabase
          .from('user_roles')
          .delete()
          .eq('user_id', member.user_id)
          .eq('role', 'admin');

        if (error) throw error;

        toast({
          title: 'Admin role removed',
          description: `${member.full_name} is no longer an admin`,
        });
      } else {
        // Add admin role
        const { error } = await supabase
          .from('user_roles')
          .insert({ user_id: member.user_id, role: 'admin' });

        if (error) throw error;

        toast({
          title: 'Admin role granted',
          description: `${member.full_name} is now an admin`,
        });
      }

      fetchMembers();
    } catch (error: any) {
      toast({
        title: 'Error updating role',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setProcessingRoleId(null);
    }
  };

  const updateMemberSlots = async (member: Member, newSlots: number) => {
    if (!user) return;
    setProcessingSlotsId(member.id);

    try {
      const oldSlots = member.membership_slots;

      // Update member profile
      const { error } = await supabase
        .from('member_profiles')
        .update({ membership_slots: newSlots })
        .eq('id', member.id);

      if (error) throw error;

      // Log to audit
      await supabase.from('audit_log').insert({
        actor_user_id: user.id,
        action: 'MEMBERSHIP_SLOTS_CHANGED',
        entity_type: 'member_profile',
        entity_id: member.id,
        metadata_json: { old_slots: oldSlots, new_slots: newSlots },
      });

      toast({
        title: 'Slots updated',
        description: `${member.full_name} now has ${newSlots} slot${newSlots > 1 ? 's' : ''}`,
      });

      fetchMembers();
    } catch (error: any) {
      toast({
        title: 'Error updating slots',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setProcessingSlotsId(null);
    }
  };

  const filterMembers = () => {
    let filtered = members;
    
    if (statusFilter !== 'all') {
      filtered = filtered.filter(m => m.status === statusFilter);
    }
    
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(m => 
        m.full_name.toLowerCase().includes(query) ||
        m.phone?.toLowerCase().includes(query) ||
        m.vehicle_reg?.toLowerCase().includes(query)
      );
    }
    
    setFilteredMembers(filtered);
  };

  // Bulk selection handlers
  const toggleMemberSelection = (memberId: string) => {
    setSelectedMemberIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(memberId)) {
        newSet.delete(memberId);
      } else {
        newSet.add(memberId);
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    if (selectedMemberIds.size === filteredMembers.length) {
      setSelectedMemberIds(new Set());
    } else {
      setSelectedMemberIds(new Set(filteredMembers.map(m => m.id)));
    }
  };

  const clearSelection = () => {
    setSelectedMemberIds(new Set());
    setBulkSlotsValue('');
    setBulkStatusValue('');
  };

  const deleteMember = async () => {
    if (!user || !memberToDelete) return;
    
    setIsDeleting(true);
    
    try {
      // Delete member profile (this will cascade to related records if needed)
      const { error: profileError } = await supabase
        .from('member_profiles')
        .delete()
        .eq('id', memberToDelete.id);
      
      if (profileError) throw profileError;
      
      // Delete user role entry
      await supabase
        .from('user_roles')
        .delete()
        .eq('user_id', memberToDelete.user_id);
      
      // Log to audit
      await supabase.from('audit_log').insert({
        actor_user_id: user.id,
        action: 'MEMBER_DELETED',
        entity_type: 'member_profile',
        entity_id: memberToDelete.id,
        metadata_json: { deleted_member_name: memberToDelete.full_name, deleted_user_id: memberToDelete.user_id },
      });
      
      toast({
        title: 'Member deleted',
        description: `${memberToDelete.full_name} has been removed from the system`,
      });
      
      setMemberToDelete(null);
      fetchMembers();
    } catch (error: any) {
      toast({
        title: 'Error deleting member',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleBulkSlotsUpdate = async () => {
    if (!user || !bulkSlotsValue || selectedMemberIds.size === 0) return;
    
    const newSlots = parseInt(bulkSlotsValue);
    if (isNaN(newSlots) || newSlots < 1 || newSlots > 5) return;

    setIsBulkUpdating(true);

    try {
      const selectedMembers = members.filter(m => selectedMemberIds.has(m.id));
      
      // Update each member and log to audit
      for (const member of selectedMembers) {
        if (member.membership_slots === newSlots) continue; // Skip if no change

        const oldSlots = member.membership_slots;

        // Update member profile
        const { error } = await supabase
          .from('member_profiles')
          .update({ membership_slots: newSlots })
          .eq('id', member.id);

        if (error) throw error;

        // Log to audit
        await supabase.from('audit_log').insert({
          actor_user_id: user.id,
          action: 'MEMBERSHIP_SLOTS_CHANGED',
          entity_type: 'member_profile',
          entity_id: member.id,
          metadata_json: { old_slots: oldSlots, new_slots: newSlots, bulk_update: true },
        });
      }

      toast({
        title: 'Bulk update complete',
        description: `Updated ${selectedMembers.length} member(s) to ${newSlots} slot${newSlots > 1 ? 's' : ''}`,
      });

      clearSelection();
      fetchMembers();
    } catch (error: any) {
      toast({
        title: 'Bulk update failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleBulkStatusUpdate = async () => {
    if (!user || !bulkStatusValue || selectedMemberIds.size === 0) return;
    
    const newStatus = bulkStatusValue as 'pending' | 'active' | 'suspended' | 'exited';

    setIsBulkUpdating(true);

    try {
      const selectedMembers = members.filter(m => selectedMemberIds.has(m.id));
      
      for (const member of selectedMembers) {
        if (member.status === newStatus) continue; // Skip if no change

        const oldStatus = member.status;

        // Update member profile
        const { error } = await supabase
          .from('member_profiles')
          .update({ status: newStatus })
          .eq('id', member.id);

        if (error) throw error;

        // Log to audit
        await supabase.from('audit_log').insert({
          actor_user_id: user.id,
          action: 'MEMBER_STATUS_CHANGED',
          entity_type: 'member_profile',
          entity_id: member.id,
          metadata_json: { old_status: oldStatus, new_status: newStatus, bulk_update: true },
        });
      }

      toast({
        title: 'Bulk update complete',
        description: `Updated ${selectedMembers.length} member(s) to ${newStatus}`,
      });

      clearSelection();
      fetchMembers();
    } catch (error: any) {
      toast({
        title: 'Bulk update failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const updateMemberStatus = async (memberId: string, newStatus: 'pending' | 'active' | 'suspended' | 'exited') => {
    const { error } = await supabase
      .from('member_profiles')
      .update({ status: newStatus })
      .eq('id', memberId);

    if (error) {
      toast({
        title: 'Update failed',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Status updated',
        description: `Member status changed to ${newStatus}`,
      });
      fetchMembers();
    }
  };

  const exportMembersToCSV = async () => {
    setIsExporting(true);
    
    try {
      // Fetch total verified payments for each member
      const { data: paymentsData } = await supabase
        .from('payments')
        .select('member_user_id, total_amount, status')
        .eq('status', 'verified');
      
      // Create payments lookup map
      const paymentsMap = new Map<string, number>();
      (paymentsData || []).forEach(p => {
        const current = paymentsMap.get(p.member_user_id) || 0;
        paymentsMap.set(p.member_user_id, current + Number(p.total_amount));
      });

      const headers = [
        'Full Name',
        'Phone',
        'Vehicle Reg',
        'Uber Driver ID',
        'Status',
        'Membership Slots',
        'Joining Fee Paid',
        'Joining Fee Paid Total',
        'Joining Fee Required',
        'Weekly Subscription',
        'Total Payments (Verified)',
        'Petrol Loan Max',
        'Personal Loan Max',
        'Join Date',
        'Is Admin'
      ];

      const rows = members.map(member => [
        member.full_name,
        member.phone || '',
        member.vehicle_reg || '',
        member.uber_driver_id || '',
        member.status,
        member.membership_slots,
        member.joining_fee_paid ? 'Yes' : 'No',
        member.joining_fee_paid_total || 0,
        getJoiningFeeTotal(member.membership_slots, settings),
        getWeeklySubscription(member.membership_slots, settings),
        paymentsMap.get(member.user_id) || 0,
        getPetrolLoanMax(member.membership_slots, settings),
        getPersonalLoanMax(member.membership_slots, settings),
        formatDate(member.join_date),
        member.isAdmin ? 'Yes' : 'No'
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map(row => csvRow(row))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `members-export-${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast({
        title: 'Export complete',
        description: `Exported ${members.length} members to CSV`,
      });
    } catch (error: any) {
      toast({
        title: 'Export failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const sendPaymentReminders = async () => {
    if (!user) return;
    setIsSendingReminders(true);

    try {
      // Get current open cycle
      const { data: cycle } = await supabase
        .from('contribution_cycles')
        .select('id, week_start_date, week_end_date')
        .eq('is_closed', false)
        .order('week_start_date', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!cycle) {
        toast({ title: 'No open cycle', description: 'There is no active contribution cycle.', variant: 'destructive' });
        return;
      }

      // Get active members
      const { data: activeMembers } = await supabase
        .from('member_profiles')
        .select('user_id, full_name')
        .eq('status', 'active');

      if (!activeMembers?.length) {
        toast({ title: 'No active members', variant: 'destructive' });
        return;
      }

      // Get members who have paid this cycle
      const { data: paidPayments } = await supabase
        .from('payments')
        .select('member_user_id')
        .eq('cycle_id', cycle.id);

      // Also check payments submitted during cycle period without cycle_id
      const { data: periodPayments } = await supabase
        .from('payments')
        .select('member_user_id')
        .is('cycle_id', null)
        .gte('submitted_at', cycle.week_start_date);

      const paidUserIds = new Set([
        ...(paidPayments || []).map(p => p.member_user_id),
        ...(periodPayments || []).map(p => p.member_user_id),
      ]);

      const unpaidMembers = activeMembers.filter(m => !paidUserIds.has(m.user_id));

      if (unpaidMembers.length === 0) {
        toast({ title: 'All caught up!', description: 'All active members have submitted payments this week.' });
        return;
      }

      // Insert notifications for unpaid members
      const notifications = unpaidMembers.map(m => ({
        user_id: m.user_id,
        title: '💰 Payment Reminder',
        message: `Hi ${m.full_name.split(' ')[0]}, your weekly contribution for ${cycle.week_start_date} – ${cycle.week_end_date} is still outstanding. Please submit your payment.`,
        type: 'reminder',
      }));

      const { error } = await supabase.from('notifications').insert(notifications);
      if (error) throw error;

      toast({
        title: 'Reminders sent',
        description: `Notified ${unpaidMembers.length} unpaid member(s)`,
      });
    } catch (error: any) {
      toast({ title: 'Failed to send reminders', description: error.message, variant: 'destructive' });
    } finally {
      setIsSendingReminders(false);
    }
  };

  const sendCustomReminder = async () => {
    if (!user || !customTitle.trim() || !customMessage.trim()) return;
    setIsSendingCustom(true);

    try {
      let targetUserIds: string[] = [];

      if (customTarget === 'selected' && selectedMemberIds.size > 0) {
        targetUserIds = members
          .filter(m => selectedMemberIds.has(m.id))
          .map(m => m.user_id);
      } else {
        // All active members
        const { data: activeMembers } = await supabase
          .from('member_profiles')
          .select('user_id')
          .eq('status', 'active');
        targetUserIds = (activeMembers || []).map(m => m.user_id);
      }

      if (targetUserIds.length === 0) {
        toast({ title: 'No recipients', description: 'No members match the selected target.', variant: 'destructive' });
        return;
      }

      const notifications = targetUserIds.map(uid => ({
        user_id: uid,
        title: customTitle.trim(),
        message: customMessage.trim(),
        type: 'custom',
      }));

      const { error } = await supabase.from('notifications').insert(notifications);
      if (error) throw error;

      toast({
        title: 'Custom reminder sent',
        description: `Notified ${targetUserIds.length} member(s)`,
      });

      setCustomReminderOpen(false);
      setCustomTitle('');
      setCustomMessage('');
    } catch (error: any) {
      toast({ title: 'Failed to send', description: error.message, variant: 'destructive' });
    } finally {
      setIsSendingCustom(false);
    }
  };

  const createMember = async () => {
    if (!newMemberName.trim() || !newMemberEmail.trim() || !newMemberPassword.trim()) {
      toast({ title: 'Missing fields', description: 'Name, email, and password are required.', variant: 'destructive' });
      return;
    }
    if (newMemberPassword.length < 6) {
      toast({ title: 'Weak password', description: 'Password must be at least 6 characters.', variant: 'destructive' });
      return;
    }

    setIsCreatingMember(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-member', {
        body: {
          email: newMemberEmail.trim(),
          password: newMemberPassword,
          full_name: newMemberName.trim(),
          phone: newMemberPhone.trim() || null,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({ title: 'Member created', description: `${newMemberName.trim()} has been added successfully.` });
      setAddMemberOpen(false);
      setNewMemberName('');
      setNewMemberEmail('');
      setNewMemberPassword('');
      setNewMemberPhone('');
      fetchMembers();
    } catch (error: any) {
      toast({ title: 'Failed to create member', description: error.message, variant: 'destructive' });
    } finally {
      setIsCreatingMember(false);
    }
  };

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Members" subtitle="Manage stokvel members" showBack action={
        <Button size="sm" onClick={() => setAddMemberOpen(true)} className="gap-1">
          <UserPlus className="h-4 w-4" />
          Add Member
        </Button>
      } />

      {/* Bulk Selection Toolbar */}
      {selectedMemberIds.size > 0 && (
        <Card className="mb-4 border-accent bg-accent/5">
          <CardContent className="p-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-accent" />
                <span className="text-sm font-medium">{selectedMemberIds.size} selected</span>
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={clearSelection}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Select value={bulkSlotsValue} onValueChange={setBulkSlotsValue}>
                  <SelectTrigger className="h-8 w-[100px] text-xs">
                    <SelectValue placeholder="Set slots" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 slot</SelectItem>
                    <SelectItem value="2">2 slots</SelectItem>
                    <SelectItem value="3">3 slots</SelectItem>
                    <SelectItem value="4">4 slots</SelectItem>
                    <SelectItem value="5">5 slots</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  className="h-8 text-xs"
                  onClick={handleBulkSlotsUpdate}
                  disabled={!bulkSlotsValue || isBulkUpdating}
                >
                  {isBulkUpdating && bulkSlotsValue ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <Users className="h-3 w-3 mr-1" />
                  )}
                  Update Slots
                </Button>
                
                <div className="w-px h-6 bg-border mx-1" />
                
                <Select value={bulkStatusValue} onValueChange={setBulkStatusValue}>
                  <SelectTrigger className="h-8 w-[110px] text-xs">
                    <SelectValue placeholder="Set status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                    <SelectItem value="exited">Exited</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  className="h-8 text-xs"
                  onClick={handleBulkStatusUpdate}
                  disabled={!bulkStatusValue || isBulkUpdating}
                >
                  {isBulkUpdating && bulkStatusValue ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <Users className="h-3 w-3 mr-1" />
                  )}
                  Update Status
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search and Filter */}
      <Card className="mb-4">
        <CardContent className="p-3 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, phone, or vehicle..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[130px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Members</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="exited">Exited</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={toggleSelectAll}
            >
              {selectedMemberIds.size === filteredMembers.length && filteredMembers.length > 0
                ? 'Deselect All'
                : 'Select All'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={exportMembersToCSV}
              disabled={members.length === 0 || isExporting}
            >
              {isExporting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Download className="h-3 w-3 mr-1" />}
              {isExporting ? 'Exporting...' : 'Export'}
            </Button>
            <div className="w-px h-5 bg-border" />
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={sendPaymentReminders}
              disabled={isSendingReminders}
            >
              {isSendingReminders ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <BellRing className="h-3 w-3 mr-1" />}
              {isSendingReminders ? 'Sending...' : 'Remind Unpaid'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setCustomReminderOpen(true)}
            >
              <MessageSquare className="h-3 w-3 mr-1" />
              Custom Message
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setSlotTransfersOpen(true)}
            >
              <ArrowRightLeft className="h-3 w-3 mr-1" />
              Slot Transfers
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Custom Reminder Dialog */}
      <Dialog open={customReminderOpen} onOpenChange={(open) => {
        setCustomReminderOpen(open);
        if (!open) { setCustomTitle(''); setCustomMessage(''); }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-accent" />
              Send Custom Message
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Button
                variant={customTarget === 'all_active' ? 'default' : 'outline'}
                size="sm"
                className="flex-1 h-9 text-xs"
                onClick={() => setCustomTarget('all_active')}
              >
                All Active Members
              </Button>
              <Button
                variant={customTarget === 'selected' ? 'default' : 'outline'}
                size="sm"
                className="flex-1 h-9 text-xs"
                onClick={() => setCustomTarget('selected')}
                disabled={selectedMemberIds.size === 0}
              >
                Selected ({selectedMemberIds.size})
              </Button>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Title</label>
              <Input
                placeholder="e.g. 📢 Important Notice"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Message</label>
              <Textarea
                placeholder="Type your message here..."
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                rows={4}
                maxLength={500}
              />
              <p className="text-xs text-muted-foreground text-right">{customMessage.length}/500</p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <DialogClose asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </DialogClose>
            <Button
              size="sm"
              onClick={sendCustomReminder}
              disabled={!customTitle.trim() || !customMessage.trim() || isSendingCustom}
            >
              {isSendingCustom ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <MessageSquare className="h-3 w-3 mr-1" />}
              {isSendingCustom ? 'Sending...' : 'Send Message'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Slot Transfers Manager */}
      <Dialog open={slotTransfersOpen} onOpenChange={setSlotTransfersOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-accent" />
              Slot Transfers
            </DialogTitle>
          </DialogHeader>
          <SlotTransfersManager />
        </DialogContent>
      </Dialog>

      {/* Members List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardContent className="p-4">
                  <div className="h-24 bg-muted rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : filteredMembers.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="font-semibold mb-2">No members found</h3>
              <p className="text-sm text-muted-foreground">
                {searchQuery || statusFilter !== 'all' 
                  ? 'Try adjusting your filters'
                  : 'No members have registered yet'}
              </p>
            </CardContent>
          </Card>
        ) : (
          paginatedMembers.map((member, index) => (
            <Card 
              key={member.id}
              className={`animate-fade-in transition-colors ${selectedMemberIds.has(member.id) ? 'ring-2 ring-accent bg-accent/5' : ''}`}
              style={{ animationDelay: `${index * 0.03}s` }}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <Checkbox
                      checked={selectedMemberIds.has(member.id)}
                      onCheckedChange={() => toggleMemberSelection(member.id)}
                      className="mt-1"
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link to={`/admin/members/${member.user_id}`} className="font-semibold hover:underline">{member.full_name}</Link>
                        {member.isAdmin && (
                          <Badge variant="secondary" className="text-xs bg-accent/20 text-accent border-0">
                            <ShieldCheck className="h-3 w-3 mr-1" />
                            Admin
                          </Badge>
                        )}
                        {member.membership_slots > 1 && (
                          <Badge variant="outline" className="text-xs">
                            <Users className="h-3 w-3 mr-1" />
                            {member.membership_slots} slots
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Joined {formatDate(member.join_date)}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={member.status} variant="member" />
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm mb-3">
                  {member.phone && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Phone className="h-3 w-3" />
                      <span>{member.phone}</span>
                    </div>
                  )}
                  {member.vehicle_reg && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Car className="h-3 w-3" />
                      <span>{member.vehicle_reg}</span>
                    </div>
                  )}
                </div>

                {/* Joining Fee Progress */}
                <div className="mb-3">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted-foreground">Joining Fee</span>
                    <span className="font-medium">
                      {formatCurrency(member.joining_fee_paid_total || 0)} / {formatCurrency(getJoiningFeeTotal(member.membership_slots, settings))}
                    </span>
                  </div>
                  <Progress 
                    value={((member.joining_fee_paid_total || 0) / getJoiningFeeTotal(member.membership_slots, settings)) * 100} 
                    className="h-1.5" 
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Select 
                    value={member.status} 
                    onValueChange={(v: 'pending' | 'active' | 'suspended' | 'exited') => updateMemberStatus(member.id, v)}
                  >
                    <SelectTrigger className="h-8 text-xs w-[110px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                      <SelectItem value="exited">Exited</SelectItem>
                    </SelectContent>
                  </Select>

                  {/* Membership Slots Selector */}
                  <div className="flex items-center gap-1 bg-muted/50 rounded-md px-2 py-0.5">
                    <Users className="h-3 w-3 text-muted-foreground" />
                    <Select 
                      value={String(member.membership_slots)} 
                      onValueChange={(v) => updateMemberSlots(member, parseInt(v))}
                      disabled={processingSlotsId === member.id}
                    >
                      <SelectTrigger className="h-7 text-xs w-[80px] border-0 bg-transparent focus:ring-0 px-1">
                        {processingSlotsId === member.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <SelectValue />
                        )}
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 slot</SelectItem>
                        <SelectItem value="2">2 slots</SelectItem>
                        <SelectItem value="3">3 slots</SelectItem>
                        <SelectItem value="4">4 slots</SelectItem>
                        <SelectItem value="5">5 slots</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <SlotTransferDialog fromMember={member} onSuccess={fetchMembers} />
                  <RelinquishSlotDialog member={member} onSuccess={fetchMembers} />
                  <MemberExitDialog member={member} />

                  <Button
                    variant="outline"
                    size="sm"
                    className={`h-8 text-xs ${member.isAdmin ? 'border-accent/50 text-accent' : ''}`}
                    onClick={() => toggleAdminRole(member)}
                    disabled={processingRoleId === member.user_id}
                  >
                    {processingRoleId === member.user_id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : member.isAdmin ? (
                      <>
                        <ShieldCheck className="h-3 w-3 mr-1" />
                        Remove Admin
                      </>
                    ) : (
                      <>
                        <Shield className="h-3 w-3 mr-1" />
                        Make Admin
                      </>
                    )}
                  </Button>

                  <Dialog>
                    <DialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => fetchMemberDetails(member)}
                      >
                        <Eye className="h-3 w-3 mr-1" />
                        View
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[90vh] overflow-y-auto">
                      <DialogHeader>
                        <DialogTitle>{selectedMember?.full_name}</DialogTitle>
                      </DialogHeader>
                      {loadingDetails ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : memberDetails && selectedMember?.user_id === member.user_id ? (
                        <div className="space-y-4 pt-4">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="p-3 rounded-lg bg-muted">
                              <p className="text-xs text-muted-foreground">Total Verified Payments</p>
                              <p className="text-lg font-semibold">{formatCurrency(memberDetails.totalPayments)}</p>
                            </div>
                            <div className="p-3 rounded-lg bg-muted">
                              <p className="text-xs text-muted-foreground">Pending Payments</p>
                              <p className="text-lg font-semibold">{memberDetails.pendingPayments}</p>
                            </div>
                            <div className="p-3 rounded-lg bg-muted">
                              <p className="text-xs text-muted-foreground">Active Loans</p>
                              <p className="text-lg font-semibold">{memberDetails.activeLoans}</p>
                            </div>
                            <div className="p-3 rounded-lg bg-muted">
                              <p className="text-xs text-muted-foreground">Outstanding Balance</p>
                              <p className="text-lg font-semibold text-accent">{formatCurrency(memberDetails.outstandingLoanBalance)}</p>
                            </div>
                          </div>

                          {/* Slot-based limits preview */}
                          <div className="p-3 rounded-lg bg-accent/10 border border-accent/20">
                            <p className="text-sm font-medium mb-2 flex items-center gap-1">
                              <Users className="h-4 w-4" />
                              Slot-Based Limits ({member.membership_slots} slots)
                            </p>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <span className="text-muted-foreground">Weekly due:</span>
                                <span className="ml-1 font-medium">{formatCurrency(getWeeklySubscription(member.membership_slots, settings))}</span>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Joining fee:</span>
                                <span className="ml-1 font-medium">{formatCurrency(getJoiningFeeTotal(member.membership_slots, settings))}</span>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Petrol max:</span>
                                <span className="ml-1 font-medium">{formatCurrency(getPetrolLoanMax(member.membership_slots, settings))}</span>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Personal max:</span>
                                <span className="ml-1 font-medium">{formatCurrency(getPersonalLoanMax(member.membership_slots, settings))}</span>
                              </div>
                            </div>
                          </div>
                          
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between py-2 border-b">
                              <span className="text-muted-foreground">Phone</span>
                              <span>{member.phone || 'Not set'}</span>
                            </div>
                            <div className="flex justify-between py-2 border-b">
                              <span className="text-muted-foreground">Vehicle Reg</span>
                              <span>{member.vehicle_reg || 'Not set'}</span>
                            </div>
                            <div className="flex justify-between py-2 border-b">
                              <span className="text-muted-foreground">Uber Driver ID</span>
                              <span>{member.uber_driver_id || 'Not set'}</span>
                            </div>
                            <div className="flex justify-between py-2 border-b">
                              <span className="text-muted-foreground">Membership Slots</span>
                              <span>{member.membership_slots}</span>
                            </div>
                            <div className="flex justify-between py-2 border-b">
                              <span className="text-muted-foreground">Joining Fee Paid</span>
                              <span>
                                {formatCurrency(member.joining_fee_paid_total || 0)} / {formatCurrency(getJoiningFeeTotal(member.membership_slots, settings))}
                              </span>
                            </div>
                            <div className="flex justify-between py-2">
                              <span className="text-muted-foreground">Status</span>
                              <StatusBadge status={member.status} variant="member" />
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </DialogContent>
                  </Dialog>
                  
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => sendPasswordReset(member)}
                    disabled={resettingPasswordId === member.user_id || !member.email}
                    title={member.email ? `Send reset to ${member.email}` : 'Email not available'}
                  >
                    {resettingPasswordId === member.user_id ? (
                      <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    ) : (
                      <KeyRound className="h-3 w-3 mr-1" />
                    )}
                    Reset Password
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => setMemberToDelete(member)}
                  >
                    <Trash2 className="h-3 w-3 mr-1" />
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
          >
            Previous
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
              <Button
                key={page}
                variant={currentPage === page ? 'default' : 'outline'}
                size="sm"
                className="w-8 h-8 p-0"
                onClick={() => setCurrentPage(page)}
              >
                {page}
              </Button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
          >
            Next
          </Button>
        </div>
      )}

      <p className="text-xs text-center text-muted-foreground mt-4">
        Showing {paginatedMembers.length} of {filteredMembers.length} members
        {filteredMembers.length !== members.length && ` (${members.length} total)`}
      </p>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!memberToDelete} onOpenChange={(open) => !open && setMemberToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Member</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{memberToDelete?.full_name}</strong>? 
              This action cannot be undone and will remove their profile and role from the system.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={deleteMember}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Member'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Member Dialog */}
      <Dialog open={addMemberOpen} onOpenChange={(open) => {
        setAddMemberOpen(open);
        if (!open) { setNewMemberName(''); setNewMemberEmail(''); setNewMemberPassword(''); setNewMemberPhone(''); }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-accent" />
              Add New Member
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="new-member-name">Full Name *</Label>
              <Input id="new-member-name" placeholder="e.g. John Doe" value={newMemberName} onChange={(e) => setNewMemberName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-member-email">Email *</Label>
              <Input id="new-member-email" type="email" placeholder="e.g. john@example.com" value={newMemberEmail} onChange={(e) => setNewMemberEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-member-password">Password *</Label>
              <PasswordInput id="new-member-password" placeholder="Min 6 characters" value={newMemberPassword} onChange={(e) => setNewMemberPassword(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-member-phone">Phone (optional)</Label>
              <Input id="new-member-phone" placeholder="e.g. 0812345678" value={newMemberPhone} onChange={(e) => setNewMemberPhone(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </DialogClose>
            <Button size="sm" onClick={createMember} disabled={isCreatingMember || !newMemberName.trim() || !newMemberEmail.trim() || !newMemberPassword.trim()}>
              {isCreatingMember ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <UserPlus className="h-4 w-4 mr-1" />}
              {isCreatingMember ? 'Creating...' : 'Create Member'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
