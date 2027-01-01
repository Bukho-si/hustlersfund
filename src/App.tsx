import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "next-themes";

// Pages
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Payments from "./pages/Payments";
import PaymentSubmit from "./pages/PaymentSubmit";
import Loans from "./pages/Loans";
import LoanRequest from "./pages/LoanRequest";
import Emergencies from "./pages/Emergencies";
import Profile from "./pages/Profile";
import Install from "./pages/Install";
import ResetPassword from "./pages/ResetPassword";
import MyWallet from "./pages/MyWallet";
import Activity from "./pages/Activity";
import Statement from "./pages/Statement";
import OAuthConsent from "./pages/OAuthConsent";

// Admin Pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import SuperAdminDashboard from "./pages/admin/SuperAdminDashboard";
import AdminToday from "./pages/admin/AdminToday";
import AdminPayments from "./pages/admin/AdminPayments";
import AdminMemberDetail from "./pages/admin/AdminMemberDetail";
import EmergencyAdminDashboard from "./pages/admin/EmergencyAdminDashboard";
import AccidentAdminDashboard from "./pages/admin/AccidentAdminDashboard";
import FuneralAdminDashboard from "./pages/admin/FuneralAdminDashboard";
import PetrolLoanDashboard from "./pages/admin/PetrolLoanDashboard";
import PersonalLoanDashboard from "./pages/admin/PersonalLoanDashboard";
import AdminMembers from "./pages/admin/AdminMembers";
import AdminVerify from "./pages/admin/AdminVerify";
import AdminLoans from "./pages/admin/AdminLoans";
import AdminPetrolLoans from "./pages/admin/AdminPetrolLoans";
import AdminPersonalLoans from "./pages/admin/AdminPersonalLoans";
import AdminEvents from "./pages/admin/AdminEvents";
import AdminAccidentEvents from "./pages/admin/AdminAccidentEvents";
import AdminFuneralEvents from "./pages/admin/AdminFuneralEvents";
import AdminLossOfMemberEvents from "./pages/admin/AdminLossOfMemberEvents";
import AdminLossOfBeneficiaryEvents from "./pages/admin/AdminLossOfBeneficiaryEvents";
import AdminEmergencyPayments from "./pages/admin/AdminEmergencyPayments";
import AdminAccidentPayments from "./pages/admin/AdminAccidentPayments";
import AdminFuneralPayments from "./pages/admin/AdminFuneralPayments";
import AdminLossOfMemberPayments from "./pages/admin/AdminLossOfMemberPayments";
import AdminLossOfBeneficiaryPayments from "./pages/admin/AdminLossOfBeneficiaryPayments";
import AdminEmergencyReports from "./pages/admin/AdminEmergencyReports";
import AdminAccidentReports from "./pages/admin/AdminAccidentReports";
import AdminFuneralReports from "./pages/admin/AdminFuneralReports";
import AdminLossOfMemberReports from "./pages/admin/AdminLossOfMemberReports";
import AdminLossOfBeneficiaryReports from "./pages/admin/AdminLossOfBeneficiaryReports";
import AdminPetrolLoanReports from "./pages/admin/AdminPetrolLoanReports";
import AdminPersonalLoanReports from "./pages/admin/AdminPersonalLoanReports";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminReports from "./pages/admin/AdminReports";
import AdminContributionSettings from "./pages/admin/AdminContributionSettings";
import AdminCycles from "./pages/admin/AdminCycles";
import AdminRoles from "./pages/admin/AdminRoles";
import AdminLedger from "./pages/admin/AdminLedger";
import AdminLoanManagement from "./pages/admin/AdminLoanManagement";
import AdminMigrationValidation from "./pages/admin/AdminMigrationValidation";
import AdminEmergencyEventDetail from "./pages/admin/AdminEmergencyEventDetail";
import AdminBankReconciliation from "./pages/admin/AdminBankReconciliation";
import AdminProfitPreview from "./pages/admin/AdminProfitPreview";
import AdminExitSettlements from "./pages/admin/AdminExitSettlements";
import AdminSeasons from "./pages/admin/AdminSeasons";

import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/payments/submit" element={<PaymentSubmit />} />
            <Route path="/loans" element={<Loans />} />
            <Route path="/loans/request" element={<LoanRequest />} />
            <Route path="/emergencies" element={<Emergencies />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/wallet" element={<MyWallet />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/statement" element={<Statement />} />
            <Route path="/install" element={<Install />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            
            {/* Admin Routes */}
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/dashboard" element={<SuperAdminDashboard />} />
            <Route path="/admin/today" element={<AdminToday />} />
            <Route path="/admin/payments" element={<AdminPayments />} />
            <Route path="/admin/members/:memberId" element={<AdminMemberDetail />} />
            <Route path="/admin/emergency-dashboard" element={<EmergencyAdminDashboard />} />
            <Route path="/admin/accident-dashboard" element={<AccidentAdminDashboard />} />
            <Route path="/admin/funeral-dashboard" element={<FuneralAdminDashboard />} />
            <Route path="/admin/petrol-dashboard" element={<PetrolLoanDashboard />} />
            <Route path="/admin/personal-loan-dashboard" element={<PersonalLoanDashboard />} />
            <Route path="/admin/members" element={<AdminMembers />} />
            <Route path="/admin/verify" element={<AdminVerify />} />
            <Route path="/admin/cycles" element={<AdminCycles />} />
            <Route path="/admin/loans" element={<AdminLoans />} />
            <Route path="/admin/petrol-loans" element={<AdminPetrolLoans />} />
            <Route path="/admin/personal-loans" element={<AdminPersonalLoans />} />
            <Route path="/admin/events" element={<AdminEvents />} />
            <Route path="/admin/accident-events" element={<AdminAccidentEvents />} />
            <Route path="/admin/funeral-events" element={<AdminFuneralEvents />} />
            <Route path="/admin/loss-of-member-events" element={<AdminLossOfMemberEvents />} />
            <Route path="/admin/loss-of-beneficiary-events" element={<AdminLossOfBeneficiaryEvents />} />
            <Route path="/admin/emergency-payments" element={<AdminEmergencyPayments />} />
            <Route path="/admin/accident-payments" element={<AdminAccidentPayments />} />
            <Route path="/admin/funeral-payments" element={<AdminFuneralPayments />} />
            <Route path="/admin/loss-of-member-payments" element={<AdminLossOfMemberPayments />} />
            <Route path="/admin/loss-of-beneficiary-payments" element={<AdminLossOfBeneficiaryPayments />} />
            <Route path="/admin/emergency-reports" element={<AdminEmergencyReports />} />
            <Route path="/admin/accident-reports" element={<AdminAccidentReports />} />
            <Route path="/admin/funeral-reports" element={<AdminFuneralReports />} />
            <Route path="/admin/loss-of-member-reports" element={<AdminLossOfMemberReports />} />
            <Route path="/admin/loss-of-beneficiary-reports" element={<AdminLossOfBeneficiaryReports />} />
            <Route path="/admin/petrol-loan-reports" element={<AdminPetrolLoanReports />} />
            <Route path="/admin/personal-loan-reports" element={<AdminPersonalLoanReports />} />
            <Route path="/admin/settings" element={<AdminSettings />} />
            <Route path="/admin/reports" element={<AdminReports />} />
            <Route path="/admin/contribution-settings" element={<AdminContributionSettings />} />
            <Route path="/admin/roles" element={<AdminRoles />} />
            <Route path="/admin/ledger" element={<AdminLedger />} />
            <Route path="/admin/loan-management" element={<AdminLoanManagement />} />
            <Route path="/admin/migration-validation" element={<AdminMigrationValidation />} />
            <Route path="/admin/bank-reconciliation" element={<AdminBankReconciliation />} />
            <Route path="/admin/profit-preview" element={<AdminProfitPreview />} />
            <Route path="/admin/exit-settlements" element={<AdminExitSettlements />} />
            <Route path="/admin/seasons" element={<AdminSeasons />} />
            <Route path="/admin/emergency-event/:eventId" element={<AdminEmergencyEventDetail />} />
            
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
