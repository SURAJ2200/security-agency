import { Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { ClientLayout } from "@/components/layout/ClientLayout";
import { EmployeeLayout } from "@/components/layout/EmployeeLayout";
import { SupervisorLayout } from "@/components/layout/SupervisorLayout";
import { SimpleEmployeeLayout } from "@/components/layout/SimpleEmployeeLayout";
import { useAuth } from "@/lib/auth";
import { PublicShell } from "@/components/layout/PublicShell";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { LoginPage } from "@/pages/auth/LoginPage";
import { SetupAdminPage } from "@/pages/auth/SetupAdminPage";
import { SignupPage } from "@/pages/auth/SignupPage";
import {
  AcceptInvitationPage,
  AdminNotFoundPage,
  AdminProfilePage,
  AdminUnauthorizedPage,
  ResetPasswordPage,
} from "@/pages/admin/foundation/AccountPages";
import {
  AdminUsersPage,
  AuditLogsPage,
  BackupRecoveryPage,
  IntegrationsPage,
  SecurityPage,
  SystemSettingsPage,
} from "@/pages/admin/foundation/AdministrationPages";
import { AccessManagementPage } from "@/pages/admin/foundation/AccessManagementPage";
import {
  BranchDetailPage,
  BranchesPage,
  CompanyProfilePage,
  DepartmentsPage,
  DesignationsPage,
} from "@/pages/admin/foundation/OrganizationPages";
import {
  DeploymentRequestsPage,
  FollowUpsPage,
  LeadsPage,
  QuotationsPage,
  SalesPipelinePage,
  SiteSurveysPage,
} from "@/pages/admin/crm/CrmPages";
import {
  AllClientsPage,
  ClientAccountsPage,
  ClientContactsPage,
  ClientDetailPage,
  ClientSitesPage,
  ContractsPage,
  RenewalsPage,
  ServiceRequestsPage,
} from "@/pages/admin/clients/ClientPages";
import {
  AddEmployeeWizardPage,
  AllEmployeesPage,
  DeploymentHistoryPage,
  DigitalIdCardsPage,
  EmployeeDetailPage,
  EmployeeDocumentsPage,
  EmployeeExitPage,
  TrainingPage,
  VerificationPage,
} from "@/pages/admin/employees/EmployeePages";
import {
  ApplicationsPage,
  CandidatePipelinePage,
  InterviewsPage,
  JobListingsPage,
  OnboardingPage,
} from "@/pages/admin/recruitment/RecruitmentPages";
import {
  AllDeploymentsPage,
  CreateDeploymentPage,
  DeploymentChangesPage,
  SiteAssignmentsPage,
  WorkforceAvailabilityPage,
} from "@/pages/admin/deployments/DeploymentPages";
import {
  DutyRosterPage,
  ShiftAssignmentsPage,
  ShiftChangesPage,
  ShiftTemplatesPage,
  UncoveredShiftsPage,
} from "@/pages/admin/rosters/RosterPages";
import {
  AttendanceCorrectionsPage,
  AttendanceFinalizationPage,
  DailyAttendancePage,
  LiveAttendancePage,
  MonthlyAttendancePage,
  OvertimePage,
} from "@/pages/admin/attendance/AttendancePages";
import {
  AvailableReplacementWorkforcePage,
  ReplacementApprovalPage,
  ReplacementHistoryPage,
  ReplacementRequestsPage,
} from "@/pages/admin/replacements/ReplacementPages";
import {
  GrievancesPage,
  HolidayCalendarPage,
  LeaveBalancesPage,
  LeavePoliciesPage,
  LeaveRequestsPage,
} from "@/pages/admin/hr/HrPages";
import {
  CorrectiveActionsPage,
  PatrolCheckpointsPage,
  PatrolLogsPage,
  SiteInspectionsPage,
  SupervisorsPage,
} from "@/pages/admin/operations/FieldOperationsPages";
import {
  AllIncidentsPage,
  ClientComplaintsPage,
  EmergencyAlertsPage,
  EscalationRulesPage,
  SupportTicketsPage,
} from "@/pages/admin/incidents/IncidentsPages";
import {
  PayrollApprovalPage,
  PayrollRunsPage,
  PayslipsPage,
  SalaryAdjustmentsPage,
  SalaryPaymentRecordsPage,
  SalaryStructuresPage,
  StatutoryComponentsPage,
} from "@/pages/admin/payroll/PayrollPages";
import {
  CreditNotesPage,
  FinanceOverviewPage,
  FinancialReportsPage,
  InvoicesPage,
  OutstandingBalancesPage,
  PaymentsPage,
} from "@/pages/admin/finance/FinancePages";
import {
  EquipmentIssuancePage,
  InventoryItemsPage,
  ReturnsPage,
  StockAlertsPage,
  StockMovementsPage,
} from "@/pages/admin/inventory/InventoryPages";
import {
  AgencyLicensesPage,
  EmployeeCompliancePage,
  ExpiringDocumentsPage,
  InsurancePage,
  PsaraRecordsPage,
} from "@/pages/admin/compliance/CompliancePages";
import { CmsSectionPage } from "@/pages/admin/cms/CmsPages";
import {
  AnnouncementsPage,
  DeliveryLogsPage,
  MessageTemplatesPage,
  NotificationsPage,
} from "@/pages/admin/communications/CommunicationsPages";
import {
  ActivityFeedPage,
  ApprovalCenterPage,
  CommandOverviewPage,
  LiveOperationsPage,
  MyTasksPage,
} from "@/pages/admin/command/CommandCenterPages";
import {
  ExportHistoryPage,
  ReportViewPage,
} from "@/pages/admin/reports/ReportsPages";
import {
  ClientOrganizationPage,
  ClientSettingsPage,
} from "@/pages/client/ClientFoundationPages";
import {
  ClientContractsPage,
  ClientDeploymentRequestsPage,
  ClientQuotationsPage,
  ClientSiteDetailPage,
  ClientSitesPage as ClientPortalSitesPage,
} from "@/pages/client/ClientCommercialPages";
import {
  ClientDeploymentsPage,
  ClientRostersPage,
  ClientWorkforcePage,
} from "@/pages/client/ClientWorkforcePages";
import {
  ClientAttendancePage,
  ClientReplacementsPage,
  ClientServiceRequestsPage,
} from "@/pages/client/ClientAttendanceServicesPages";
import {
  ClientIncidentsPage,
  ClientOperationsPage,
} from "@/pages/client/ClientOperationsIncidentsPages";
import {
  ClientBillingPage,
  ClientDocumentsPage,
} from "@/pages/client/ClientBillingDocumentsPages";
import {
  ClientNotificationsPage,
  ClientSupportPage,
} from "@/pages/client/ClientSupportNotificationsPages";
import {
  ClientDashboardPage,
  ClientLiveOperationsPage,
  ClientReportsPage,
} from "@/pages/client/ClientDashboardReportsPages";
import {
  DynamicEmployeeDashboard,
  DynamicEmployeeModulePage,
  EmployeeProfilePage,
} from "@/pages/employee/DynamicEmployeePortal";
import {
  SimpleEmployeeAttendancePage,
  SimpleEmployeeDutyPage,
  SimpleEmployeeHomePage,
  SimpleEmployeeLeavePage,
  SimpleEmployeeSalaryPage,
} from "@/pages/employee/SimpleEmployeeCorePages";
import {
  SimpleEmployeeHelpPage,
  SimpleEmployeeIdCardPage,
  SimpleEmployeeMessagesPage,
  SimpleEmployeeProfilePage,
  SimpleEmployeeTasksPage,
} from "@/pages/employee/SimpleEmployeeSupportPages";
import { HomePage } from "@/pages/public/HomePage";
import { RequestDeploymentPage } from "@/pages/public/RequestDeploymentPage";
import {
  AboutPage,
  BlogPage,
  BlogPostPage,
  CareersPage,
  ContactPage,
  FaqPage,
  IndustriesPage,
  LegalPage,
  ServiceDetailPage,
  ServicesIndexPage,
  SimpleContentPage,
} from "@/pages/public/StaticPages";
import {
  SupervisorDashboardPage,
  SupervisorProfilePage,
} from "@/pages/supervisor/SupervisorFoundationPages";
import {
  SupervisorDutyShiftsPage,
  SupervisorSiteDetailPage,
  SupervisorSitesPage,
  SupervisorWorkforcePage,
} from "@/pages/supervisor/SupervisorSitesWorkforceShiftsPages";
import {
  SupervisorAttendancePage,
  SupervisorLeavePage,
  SupervisorReplacementsPage,
} from "@/pages/supervisor/SupervisorAttendanceLeaveReplacementsPages";
import {
  SupervisorDailyReportsPage,
  SupervisorIncidentsPage,
  SupervisorOperationsPage,
} from "@/pages/supervisor/SupervisorOperationsIncidentsReportsPages";

function isSimpleGuardRole(role?: string) {
  return role === "security_guard" || role === "workforce_employee";
}

function EmployeePortalShell() {
  const { user } = useAuth();
  return isSimpleGuardRole(user?.role) ? <SimpleEmployeeLayout /> : <EmployeeLayout />;
}

function EmployeeIndexRouter() {
  const { user } = useAuth();
  return isSimpleGuardRole(user?.role) ? <SimpleEmployeeHomePage /> : <DynamicEmployeeDashboard />;
}

function EmployeeProfileRouter() {
  const { user } = useAuth();
  return isSimpleGuardRole(user?.role) ? <SimpleEmployeeProfilePage /> : <EmployeeProfilePage />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicShell />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="services" element={<ServicesIndexPage />} />
        <Route path="services/:slug" element={<ServiceDetailPage />} />
        <Route path="industries" element={<IndustriesPage />} />
        <Route path="industries/:slug" element={<IndustriesPage />} />
        <Route
          path="why-choose-us"
          element={
            <SimpleContentPage
              title="Why Choose Us"
              subtitle="Operational transparency, trained workforce workflows and client visibility."
              points={[
                "Role-based portals for clients, supervisors and administrators",
                "Attendance integrity with geofence and QR verification",
                "Incident escalation with honest delivery status messaging",
                "CMS-managed public content and marketing claims",
              ]}
            />
          }
        />
        <Route
          path="technology"
          element={
            <SimpleContentPage
              title="Our Technology"
              subtitle="Workforce management SaaS capabilities powering SentriCore operations."
              points={[
                "Secure authentication and RBAC",
                "Real-time notifications and audit logs",
                "Mobile-first employee attendance with offline queue",
                "Analytics dashboards driven by live database records",
              ]}
            />
          }
        />
        <Route
          path="training-recruitment"
          element={
            <SimpleContentPage
              title="Training and Recruitment"
              subtitle="From application to deployment readiness."
              points={[
                "Job listings and applications",
                "Verification and document tracking",
                "Role-based training records",
                "Onboarding into active deployments",
              ]}
            />
          }
        />
        <Route
          path="compliance"
          element={
            <SimpleContentPage
              title="Compliance and Certifications"
              subtitle="Track licensing and document expiry. Software does not automatically guarantee compliance."
              points={[
                "State-specific compliance record configuration",
                "Document expiry tracking",
                "Employee verification status visibility for authorized roles",
              ]}
            />
          }
        />
        <Route path="careers" element={<CareersPage />} />
        <Route path="blog" element={<BlogPage />} />
        <Route path="blog/:slug" element={<BlogPostPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="privacy" element={<LegalPage kind="privacy" />} />
        <Route path="terms" element={<LegalPage kind="terms" />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="setup-admin" element={<SetupAdminPage />} />
        <Route path="login/client" element={<LoginPage />} />
        <Route path="login/employee" element={<LoginPage />} />
        <Route path="login/supervisor" element={<LoginPage />} />
        <Route path="login/admin" element={<LoginPage />} />
        <Route path="accept-invitation" element={<AcceptInvitationPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Deployment requests require login */}
      <Route element={<ProtectedRoute />}>
        <Route element={<PublicShell />}>
          <Route path="request-deployment" element={<RequestDeploymentPage />} />
        </Route>
      </Route>

      <Route
        element={
          <ProtectedRoute
            roles={[
              "client_org_admin",
              "client_site_manager",
              "super_admin",
              "operations_manager",
              "sales_manager",
            ]}
          />
        }
      >
        <Route path="/app/client" element={<ClientLayout />}>
          <Route index element={<ClientDashboardPage />} />
          <Route path="dashboard" element={<ClientDashboardPage />} />
          <Route path="dashboard/live" element={<ClientLiveOperationsPage />} />
          <Route path="reports" element={<ClientReportsPage />} />
          <Route path="organization" element={<ClientOrganizationPage />} />
          <Route path="settings" element={<ClientSettingsPage />} />
          <Route path="sites" element={<ClientPortalSitesPage />} />
          <Route path="sites/:siteId" element={<ClientSiteDetailPage />} />
          <Route path="deployment-requests" element={<ClientDeploymentRequestsPage />} />
          <Route path="quotations" element={<ClientQuotationsPage />} />
          <Route path="contracts" element={<ClientContractsPage />} />
          <Route path="workforce" element={<ClientWorkforcePage />} />
          <Route path="attendance" element={<ClientAttendancePage />} />
          <Route path="service-requests" element={<ClientServiceRequestsPage />} />
          <Route path="replacements" element={<ClientReplacementsPage />} />
          <Route path="deployments" element={<ClientDeploymentsPage />} />
          <Route path="rosters" element={<ClientRostersPage />} />
          <Route path="operations" element={<ClientOperationsPage />} />
          <Route path="incidents" element={<ClientIncidentsPage />} />
          <Route path="billing" element={<ClientBillingPage />} />
          <Route path="documents" element={<ClientDocumentsPage />} />
          <Route path="support" element={<ClientSupportPage />} />
          <Route path="tickets" element={<ClientSupportPage />} />
          <Route path="notifications" element={<ClientNotificationsPage />} />
        </Route>
      </Route>
      <Route
        element={
          <ProtectedRoute
            allowPortal="employee"
            roles={["security_guard", "workforce_employee"]}
          />
        }
      >
        <Route path="/app/employee" element={<EmployeePortalShell />}>
          <Route index element={<EmployeeIndexRouter />} />
          <Route path="dashboard" element={<EmployeeIndexRouter />} />
          <Route path="leave" element={<SimpleEmployeeLeavePage />} />
          <Route path="duty" element={<SimpleEmployeeDutyPage />} />
          <Route path="attendance" element={<SimpleEmployeeAttendancePage />} />
          <Route path="incidents" element={<SimpleEmployeeHelpPage />} />
          <Route path="help" element={<SimpleEmployeeHelpPage />} />
          <Route path="salary" element={<SimpleEmployeeSalaryPage />} />
          <Route path="payslips" element={<SimpleEmployeeSalaryPage />} />
          <Route path="payslips-id" element={<SimpleEmployeeSalaryPage />} />
          <Route path="id-card" element={<SimpleEmployeeIdCardPage />} />
          <Route path="tasks" element={<SimpleEmployeeTasksPage />} />
          <Route path="messages" element={<SimpleEmployeeMessagesPage />} />
          <Route path="profile" element={<EmployeeProfileRouter />} />
          <Route path="m/:moduleKey" element={<DynamicEmployeeModulePage />} />
        </Route>
      </Route>

      <Route
        element={
          <ProtectedRoute
            allowPortal="supervisor"
            roles={["field_supervisor", "operations_manager", "branch_admin", "super_admin"]}
          />
        }
      >
        <Route path="/app/supervisor" element={<SupervisorLayout />}>
          <Route index element={<Navigate to="/app/supervisor/dashboard" replace />} />
          <Route path="dashboard" element={<SupervisorDashboardPage />} />
          <Route path="sites" element={<SupervisorSitesPage />} />
          <Route path="sites/:siteId" element={<SupervisorSiteDetailPage />} />
          <Route path="workforce" element={<SupervisorWorkforcePage />} />
          <Route path="duty-shifts" element={<SupervisorDutyShiftsPage />} />
          <Route path="attendance" element={<SupervisorAttendancePage />} />
          <Route path="leave" element={<SupervisorLeavePage />} />
          <Route path="replacements" element={<SupervisorReplacementsPage />} />
          <Route path="operations" element={<SupervisorOperationsPage />} />
          <Route path="incidents" element={<SupervisorIncidentsPage />} />
          <Route path="reports" element={<SupervisorDailyReportsPage />} />
          <Route path="profile" element={<SupervisorProfilePage />} />
          <Route path="*" element={<Navigate to="/app/supervisor/dashboard" replace />} />
        </Route>
      </Route>

      <Route
        element={
          <ProtectedRoute
            roles={[
              "super_admin",
              "branch_admin",
              "operations_manager",
              "hr_manager",
              "finance_manager",
              "sales_manager",
            ]}
          />
        }
      >
        <Route path="/app/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/app/admin/dashboard" replace />} />
          <Route path="dashboard" element={<CommandOverviewPage />} />
          <Route path="dashboard/live" element={<LiveOperationsPage />} />
          <Route path="dashboard/tasks" element={<MyTasksPage />} />
          <Route path="dashboard/approvals" element={<ApprovalCenterPage />} />
          <Route path="dashboard/activity" element={<ActivityFeedPage />} />
          <Route path="profile" element={<AdminProfilePage />} />
          <Route path="unauthorized" element={<AdminUnauthorizedPage />} />

          {/* Organization */}
          <Route path="organization" element={<CompanyProfilePage />} />
          <Route path="organization/branches" element={<BranchesPage />} />
          <Route path="organization/branches/:id" element={<BranchDetailPage />} />
          <Route path="organization/departments" element={<DepartmentsPage />} />
          <Route path="organization/designations" element={<DesignationsPage />} />

          {/* System Administration */}
          <Route path="settings" element={<SystemSettingsPage />} />
          <Route path="settings/users" element={<AdminUsersPage />} />
          <Route path="settings/roles" element={<AccessManagementPage />} />
          <Route path="settings/access-control" element={<AccessManagementPage />} />
          <Route path="settings/integrations" element={<IntegrationsPage />} />
          <Route path="settings/audit-logs" element={<AuditLogsPage />} />
          <Route path="settings/security" element={<SecurityPage />} />
          <Route path="settings/backup" element={<BackupRecoveryPage />} />

          {/* Sales & CRM */}
          <Route path="crm" element={<LeadsPage />} />
          <Route path="crm/deployment-requests" element={<DeploymentRequestsPage />} />
          <Route path="crm/surveys" element={<SiteSurveysPage />} />
          <Route path="crm/quotations" element={<QuotationsPage />} />
          <Route path="crm/pipeline" element={<SalesPipelinePage />} />
          <Route path="crm/follow-ups" element={<FollowUpsPage />} />

          {/* Client Management */}
          <Route path="clients" element={<AllClientsPage />} />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="clients/contacts" element={<ClientContactsPage />} />
          <Route path="clients/sites" element={<ClientSitesPage />} />
          <Route path="clients/accounts" element={<ClientAccountsPage />} />
          <Route path="clients/service-requests" element={<ServiceRequestsPage />} />
          <Route path="clients/contracts" element={<ContractsPage />} />
          <Route path="clients/renewals" element={<RenewalsPage />} />

          {/* Employee Management */}
          <Route path="employees" element={<AllEmployeesPage />} />
          <Route path="employees/new" element={<AddEmployeeWizardPage />} />
          <Route path="employees/:id" element={<EmployeeDetailPage />} />
          <Route path="employees/documents" element={<EmployeeDocumentsPage />} />
          <Route path="employees/verification" element={<VerificationPage />} />
          <Route path="employees/training" element={<TrainingPage />} />
          <Route path="employees/id-cards" element={<DigitalIdCardsPage />} />
          <Route path="employees/deployments" element={<DeploymentHistoryPage />} />
          <Route path="employees/exit" element={<EmployeeExitPage />} />

          {/* Recruitment */}
          <Route path="recruitment" element={<JobListingsPage />} />
          <Route path="recruitment/applications" element={<ApplicationsPage />} />
          <Route path="recruitment/pipeline" element={<CandidatePipelinePage />} />
          <Route path="recruitment/interviews" element={<InterviewsPage />} />
          <Route path="recruitment/onboarding" element={<OnboardingPage />} />

          {/* Deployments & Rosters */}
          <Route path="deployments" element={<AllDeploymentsPage />} />
          <Route path="deployments/new" element={<CreateDeploymentPage />} />
          <Route path="deployments/assignments" element={<SiteAssignmentsPage />} />
          <Route path="deployments/availability" element={<WorkforceAvailabilityPage />} />
          <Route path="deployments/changes" element={<DeploymentChangesPage />} />

          <Route path="rosters/templates" element={<ShiftTemplatesPage />} />
          <Route path="rosters" element={<DutyRosterPage />} />
          <Route path="rosters/assignments" element={<ShiftAssignmentsPage />} />
          <Route path="rosters/uncovered" element={<UncoveredShiftsPage />} />
          <Route path="rosters/changes" element={<ShiftChangesPage />} />

          {/* Attendance, Replacements & HR */}
          <Route path="attendance" element={<LiveAttendancePage />} />
          <Route path="attendance/daily" element={<DailyAttendancePage />} />
          <Route path="attendance/monthly" element={<MonthlyAttendancePage />} />
          <Route path="attendance/corrections" element={<AttendanceCorrectionsPage />} />
          <Route path="attendance/overtime" element={<OvertimePage />} />
          <Route path="attendance/finalization" element={<AttendanceFinalizationPage />} />

          <Route path="replacements" element={<ReplacementRequestsPage />} />
          <Route path="replacements/available" element={<AvailableReplacementWorkforcePage />} />
          <Route path="replacements/approvals" element={<ReplacementApprovalPage />} />
          <Route path="replacements/history" element={<ReplacementHistoryPage />} />

          <Route path="hr" element={<LeaveRequestsPage />} />
          <Route path="hr/balances" element={<LeaveBalancesPage />} />
          <Route path="hr/policies" element={<LeavePoliciesPage />} />
          <Route path="hr/holidays" element={<HolidayCalendarPage />} />
          <Route path="hr/grievances" element={<GrievancesPage />} />

          {/* Field Operations & Incidents */}
          <Route path="operations" element={<SupervisorsPage />} />
          <Route path="operations/checkpoints" element={<PatrolCheckpointsPage />} />
          <Route path="operations/patrols" element={<PatrolLogsPage />} />
          <Route path="operations/inspections" element={<SiteInspectionsPage />} />
          <Route path="operations/corrective-actions" element={<CorrectiveActionsPage />} />

          <Route path="incidents" element={<AllIncidentsPage />} />
          <Route path="incidents/emergencies" element={<EmergencyAlertsPage />} />
          <Route path="incidents/complaints" element={<ClientComplaintsPage />} />
          <Route path="incidents/tickets" element={<SupportTicketsPage />} />
          <Route path="incidents/escalation-rules" element={<EscalationRulesPage />} />

          {/* Payroll & Finance */}
          <Route path="payroll" element={<PayrollRunsPage />} />
          <Route path="payroll/structures" element={<SalaryStructuresPage />} />
          <Route path="payroll/adjustments" element={<SalaryAdjustmentsPage />} />
          <Route path="payroll/statutory" element={<StatutoryComponentsPage />} />
          <Route path="payroll/approval" element={<PayrollApprovalPage />} />
          <Route path="payroll/payslips" element={<PayslipsPage />} />
          <Route path="payroll/payments" element={<SalaryPaymentRecordsPage />} />

          <Route path="finance/overview" element={<FinanceOverviewPage />} />
          <Route path="finance" element={<InvoicesPage />} />
          <Route path="finance/payments" element={<PaymentsPage />} />
          <Route path="finance/outstanding" element={<OutstandingBalancesPage />} />
          <Route path="finance/credit-notes" element={<CreditNotesPage />} />
          <Route path="finance/reports" element={<FinancialReportsPage />} />

          {/* Inventory & Compliance */}
          <Route path="inventory" element={<InventoryItemsPage />} />
          <Route path="inventory/movements" element={<StockMovementsPage />} />
          <Route path="inventory/issuance" element={<EquipmentIssuancePage />} />
          <Route path="inventory/returns" element={<ReturnsPage />} />
          <Route path="inventory/alerts" element={<StockAlertsPage />} />

          <Route path="compliance" element={<AgencyLicensesPage />} />
          <Route path="compliance/psara" element={<PsaraRecordsPage />} />
          <Route path="compliance/employees" element={<EmployeeCompliancePage />} />
          <Route path="compliance/insurance" element={<InsurancePage />} />
          <Route path="compliance/expiring" element={<ExpiringDocumentsPage />} />

          {/* Website CMS & Communications */}
          <Route path="cms" element={<CmsSectionPage sectionType="homepage" title="Homepage CMS" description="Manage hero headline, CTAs and featured homepage blocks." />} />
          <Route path="cms/pages" element={<CmsSectionPage sectionType="company_page" title="Company Pages" description="Manage About, Why Choose Us, Technology, Privacy and Terms." />} />
          <Route path="cms/services" element={<CmsSectionPage sectionType="service" title="Services CMS" description="Manage published security service offerings." />} />
          <Route path="cms/industries" element={<CmsSectionPage sectionType="industry" title="Industries CMS" description="Manage industry landing-page content." />} />
          <Route path="cms/statistics" element={<CmsSectionPage sectionType="statistic" title="Statistics CMS" description="Manage verified company statistics (label demo metrics clearly)." />} />
          <Route path="cms/testimonials" element={<CmsSectionPage sectionType="testimonial" title="Testimonials CMS" description="Manage authorized client testimonials." />} />
          <Route path="cms/case-studies" element={<CmsSectionPage sectionType="case_study" title="Case Studies CMS" description="Manage authorized client case studies." />} />
          <Route path="cms/certifications" element={<CmsSectionPage sectionType="certification" title="Certifications CMS" description="Manage agency certifications and supporting references." />} />
          <Route path="cms/blog" element={<CmsSectionPage sectionType="blog" title="Blog CMS" description="Manage blog articles, categories and publish dates." />} />
          <Route path="cms/faqs" element={<CmsSectionPage sectionType="faq" title="FAQs CMS" description="Manage frequently asked questions." />} />
          <Route path="cms/media" element={<CmsSectionPage sectionType="media" title="Media Library" description="Manage public media assets separately from confidential documents." />} />
          <Route path="cms/seo" element={<CmsSectionPage sectionType="seo" title="SEO Settings" description="Manage meta titles, descriptions, canonical URLs and sitemap." />} />

          <Route path="communications" element={<NotificationsPage />} />
          <Route path="communications/announcements" element={<AnnouncementsPage />} />
          <Route path="communications/templates" element={<MessageTemplatesPage />} />
          <Route path="communications/delivery-logs" element={<DeliveryLogsPage />} />

          {/* Reports & Analytics */}
          <Route path="reports" element={<ReportViewPage reportType="attendance" title="Attendance Reports" description="Daily, monthly and manual attendance summary." />} />
          <Route path="reports/deployments" element={<ReportViewPage reportType="deployments" title="Deployment Reports" description="Site coverage and staffing utilization." />} />
          <Route path="reports/employees" element={<ReportViewPage reportType="employees" title="Employee Reports" description="Workforce strength, verification and training." />} />
          <Route path="reports/clients" element={<ReportViewPage reportType="clients" title="Client Reports" description="Client growth, sites and contracts." />} />
          <Route path="reports/financial" element={<ReportViewPage reportType="financial" title="Financial Reports" description="Invoiced revenue and payment status." />} />
          <Route path="reports/branches" element={<ReportViewPage reportType="branches" title="Branch Performance" description="Branch-wise active workforce comparison." />} />
          <Route path="reports/exports" element={<ExportHistoryPage />} />

          <Route path="*" element={<AdminNotFoundPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
