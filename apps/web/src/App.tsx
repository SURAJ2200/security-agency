import { ADMIN_NAV_GROUPS, type AdminModule } from "@sentricore/shared";
import { useIsFetching, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { RouteRobotsGuard } from "@/components/seo/SeoHead";
import { PageSkeleton, RouteLoadingIndicator } from "@/components/ui/skeleton";
const AdminLayout = lazy(() => import("@/components/layout/AdminLayout").then(m => ({ default: m.AdminLayout })));
const ClientLayout = lazy(() => import("@/components/layout/ClientLayout").then(m => ({ default: m.ClientLayout })));
const EmployeeLayout = lazy(() => import("@/components/layout/EmployeeLayout").then(m => ({ default: m.EmployeeLayout })));
const SupervisorLayout = lazy(() => import("@/components/layout/SupervisorLayout").then(m => ({ default: m.SupervisorLayout })));
const SimpleEmployeeLayout = lazy(() => import("@/components/layout/SimpleEmployeeLayout").then(m => ({ default: m.SimpleEmployeeLayout })));
import { useAuth } from "@/lib/auth";
const PublicShell = lazy(() => import("@/components/layout/PublicShell").then(m => ({ default: m.PublicShell })));
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { api, getToken } from "@/lib/api";
import { MaintenancePage, type MaintenanceContact, type MaintenanceInfo } from "@/pages/public/MaintenancePage";
const LoginPage = lazy(() => import("@/pages/auth/LoginPage").then(m => ({ default: m.LoginPage })));
const SetupAdminPage = lazy(() => import("@/pages/auth/SetupAdminPage").then(m => ({ default: m.SetupAdminPage })));
const SignupPage = lazy(() => import("@/pages/auth/SignupPage").then(m => ({ default: m.SignupPage })));
const AcceptInvitationPage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.AcceptInvitationPage })));
const VerifyEmailPage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.VerifyEmailPage })));
const AdminNotFoundPage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.AdminNotFoundPage })));
const AdminProfilePage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.AdminProfilePage })));
const AdminUnauthorizedPage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.AdminUnauthorizedPage })));
const ResetPasswordPage = lazy(() => import("@/pages/admin/foundation/AccountPages").then(m => ({ default: m.ResetPasswordPage })));
const AdminUsersPage = lazy(() => import("@/pages/admin/foundation/AdministrationPages").then(m => ({ default: m.AdminUsersPage })));
const EmailManagementPage = lazy(() => import("@/pages/admin/foundation/EmailManagementPage").then(m => ({ default: m.EmailManagementPage })));
const AuditLogsPage = lazy(() => import("@/pages/admin/foundation/AdministrationPages").then(m => ({ default: m.AuditLogsPage })));
const BackupRecoveryPage = lazy(() => import("@/pages/admin/foundation/AdministrationPages").then(m => ({ default: m.BackupRecoveryPage })));
const IntegrationsPage = lazy(() => import("@/pages/admin/foundation/AdministrationPages").then(m => ({ default: m.IntegrationsPage })));
const SecurityPage = lazy(() => import("@/pages/admin/foundation/AdministrationPages").then(m => ({ default: m.SecurityPage })));
const QaTestingLabPage = lazy(() => import("@/pages/admin/foundation/QaTestingLabPage").then(m => ({ default: m.QaTestingLabPage })));
const AccessManagementPage = lazy(() => import("@/pages/admin/foundation/AccessManagementPage").then(m => ({ default: m.AccessManagementPage })));
const BranchDetailPage = lazy(() => import("@/pages/admin/foundation/OrganizationPages").then(m => ({ default: m.BranchDetailPage })));
const BranchesPage = lazy(() => import("@/pages/admin/foundation/OrganizationPages").then(m => ({ default: m.BranchesPage })));
const CompanyProfilePage = lazy(() => import("@/pages/admin/foundation/OrganizationPages").then(m => ({ default: m.CompanyProfilePage })));
const DepartmentsPage = lazy(() => import("@/pages/admin/foundation/OrganizationPages").then(m => ({ default: m.DepartmentsPage })));
const DesignationsPage = lazy(() => import("@/pages/admin/foundation/OrganizationPages").then(m => ({ default: m.DesignationsPage })));
const DeploymentRequestsPage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.DeploymentRequestsPage })));
const FollowUpsPage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.FollowUpsPage })));
const LeadsPage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.LeadsPage })));
const ContactEnquiriesPage = lazy(() => import("@/pages/admin/crm/ContactEnquiriesPage").then(m => ({ default: m.ContactEnquiriesPage })));
const QuotationsPage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.QuotationsPage })));
const SalesPipelinePage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.SalesPipelinePage })));
const SiteSurveysPage = lazy(() => import("@/pages/admin/crm/CrmPages").then(m => ({ default: m.SiteSurveysPage })));
const AllClientsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.AllClientsPage })));
const ClientAccountsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ClientAccountsPage })));
const ClientContactsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ClientContactsPage })));
const ClientDetailPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ClientDetailPage })));
const ClientSitesPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ClientSitesPage })));
const ContractsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ContractsPage })));
const RenewalsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.RenewalsPage })));
const ServiceRequestsPage = lazy(() => import("@/pages/admin/clients/ClientPages").then(m => ({ default: m.ServiceRequestsPage })));
const AddEmployeeWizardPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.AddEmployeeWizardPage })));
const AllEmployeesPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.AllEmployeesPage })));
const DeploymentHistoryPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.DeploymentHistoryPage })));
const DigitalIdCardsPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.DigitalIdCardsPage })));
const EmployeeDetailPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.EmployeeDetailPage })));
const EmployeeDocumentsPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.EmployeeDocumentsPage })));
const EmployeeExitPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.EmployeeExitPage })));
const TrainingPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.TrainingPage })));
const VerificationPage = lazy(() => import("@/pages/admin/employees/EmployeePages").then(m => ({ default: m.VerificationPage })));
const ApplicationsPage = lazy(() => import("@/pages/admin/recruitment/RecruitmentPages").then(m => ({ default: m.ApplicationsPage })));
const CandidatePipelinePage = lazy(() => import("@/pages/admin/recruitment/RecruitmentPages").then(m => ({ default: m.CandidatePipelinePage })));
const InterviewsPage = lazy(() => import("@/pages/admin/recruitment/RecruitmentPages").then(m => ({ default: m.InterviewsPage })));
const JobListingsPage = lazy(() => import("@/pages/admin/recruitment/RecruitmentPages").then(m => ({ default: m.JobListingsPage })));
const OnboardingPage = lazy(() => import("@/pages/admin/recruitment/RecruitmentPages").then(m => ({ default: m.OnboardingPage })));
const AllDeploymentsPage = lazy(() => import("@/pages/admin/deployments/DeploymentPages").then(m => ({ default: m.AllDeploymentsPage })));
const CreateDeploymentPage = lazy(() => import("@/pages/admin/deployments/DeploymentPages").then(m => ({ default: m.CreateDeploymentPage })));
const DeploymentChangesPage = lazy(() => import("@/pages/admin/deployments/DeploymentPages").then(m => ({ default: m.DeploymentChangesPage })));
const SiteAssignmentsPage = lazy(() => import("@/pages/admin/deployments/DeploymentPages").then(m => ({ default: m.SiteAssignmentsPage })));
const WorkforceAvailabilityPage = lazy(() => import("@/pages/admin/deployments/DeploymentPages").then(m => ({ default: m.WorkforceAvailabilityPage })));
const DutyRosterPage = lazy(() => import("@/pages/admin/rosters/RosterPages").then(m => ({ default: m.DutyRosterPage })));
const ShiftRosterPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.ShiftRosterPage })));
const AttendanceMonitorPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.AttendanceMonitorPage })));
const TimesheetsPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.TimesheetsPage })));
const FinalizationPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.FinalizationPage })));
const PayrollManagementPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.PayrollManagementPage })));
const SalaryPaymentsPage = lazy(() => import("@/pages/admin/workforce/DutyPayrollPages").then(m => ({ default: m.SalaryPaymentsPage })));
const ShiftAssignmentsPage = lazy(() => import("@/pages/admin/rosters/RosterPages").then(m => ({ default: m.ShiftAssignmentsPage })));
const ShiftChangesPage = lazy(() => import("@/pages/admin/rosters/RosterPages").then(m => ({ default: m.ShiftChangesPage })));
const ShiftTemplatesPage = lazy(() => import("@/pages/admin/rosters/RosterPages").then(m => ({ default: m.ShiftTemplatesPage })));
const UncoveredShiftsPage = lazy(() => import("@/pages/admin/rosters/RosterPages").then(m => ({ default: m.UncoveredShiftsPage })));
const AttendanceCorrectionsPage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.AttendanceCorrectionsPage })));
const AttendanceFinalizationPage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.AttendanceFinalizationPage })));
const DailyAttendancePage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.DailyAttendancePage })));
const LiveAttendancePage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.LiveAttendancePage })));
const MonthlyAttendancePage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.MonthlyAttendancePage })));
const OvertimePage = lazy(() => import("@/pages/admin/attendance/AttendancePages").then(m => ({ default: m.OvertimePage })));
const AvailableReplacementWorkforcePage = lazy(() => import("@/pages/admin/replacements/ReplacementPages").then(m => ({ default: m.AvailableReplacementWorkforcePage })));
const ReplacementApprovalPage = lazy(() => import("@/pages/admin/replacements/ReplacementPages").then(m => ({ default: m.ReplacementApprovalPage })));
const ReplacementHistoryPage = lazy(() => import("@/pages/admin/replacements/ReplacementPages").then(m => ({ default: m.ReplacementHistoryPage })));
const ReplacementRequestsPage = lazy(() => import("@/pages/admin/replacements/ReplacementPages").then(m => ({ default: m.ReplacementRequestsPage })));
const GrievancesPage = lazy(() => import("@/pages/admin/hr/HrPages").then(m => ({ default: m.GrievancesPage })));
const HolidayCalendarPage = lazy(() => import("@/pages/admin/hr/HrPages").then(m => ({ default: m.HolidayCalendarPage })));
const LeaveBalancesPage = lazy(() => import("@/pages/admin/hr/HrPages").then(m => ({ default: m.LeaveBalancesPage })));
const LeavePoliciesPage = lazy(() => import("@/pages/admin/hr/HrPages").then(m => ({ default: m.LeavePoliciesPage })));
const LeaveRequestsPage = lazy(() => import("@/pages/admin/hr/HrPages").then(m => ({ default: m.LeaveRequestsPage })));
const CorrectiveActionsPage = lazy(() => import("@/pages/admin/operations/FieldOperationsPages").then(m => ({ default: m.CorrectiveActionsPage })));
const PatrolCheckpointsPage = lazy(() => import("@/pages/admin/operations/FieldOperationsPages").then(m => ({ default: m.PatrolCheckpointsPage })));
const PatrolLogsPage = lazy(() => import("@/pages/admin/operations/FieldOperationsPages").then(m => ({ default: m.PatrolLogsPage })));
const SiteInspectionsPage = lazy(() => import("@/pages/admin/operations/FieldOperationsPages").then(m => ({ default: m.SiteInspectionsPage })));
const SupervisorsPage = lazy(() => import("@/pages/admin/operations/FieldOperationsPages").then(m => ({ default: m.SupervisorsPage })));
const AllIncidentsPage = lazy(() => import("@/pages/admin/incidents/IncidentsPages").then(m => ({ default: m.AllIncidentsPage })));
const ClientComplaintsPage = lazy(() => import("@/pages/admin/incidents/IncidentsPages").then(m => ({ default: m.ClientComplaintsPage })));
const EmergencyAlertsPage = lazy(() => import("@/pages/admin/incidents/IncidentsPages").then(m => ({ default: m.EmergencyAlertsPage })));
const EscalationRulesPage = lazy(() => import("@/pages/admin/incidents/IncidentsPages").then(m => ({ default: m.EscalationRulesPage })));
const SupportTicketsPage = lazy(() => import("@/pages/admin/incidents/IncidentsPages").then(m => ({ default: m.SupportTicketsPage })));
const PayrollApprovalPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.PayrollApprovalPage })));
const PayrollRunsPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.PayrollRunsPage })));
const PayslipsPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.PayslipsPage })));
const SalaryAdjustmentsPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.SalaryAdjustmentsPage })));
const SalaryPaymentRecordsPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.SalaryPaymentRecordsPage })));
const SalaryStructuresPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.SalaryStructuresPage })));
const StatutoryComponentsPage = lazy(() => import("@/pages/admin/payroll/PayrollPages").then(m => ({ default: m.StatutoryComponentsPage })));
const CreditNotesPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.CreditNotesPage })));
const FinanceOverviewPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.FinanceOverviewPage })));
const FinancialReportsPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.FinancialReportsPage })));
const InvoicesPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.InvoicesPage })));
const OutstandingBalancesPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.OutstandingBalancesPage })));
const PaymentsPage = lazy(() => import("@/pages/admin/finance/FinancePages").then(m => ({ default: m.PaymentsPage })));
const EquipmentIssuancePage = lazy(() => import("@/pages/admin/inventory/InventoryPages").then(m => ({ default: m.EquipmentIssuancePage })));
const InventoryItemsPage = lazy(() => import("@/pages/admin/inventory/InventoryPages").then(m => ({ default: m.InventoryItemsPage })));
const ReturnsPage = lazy(() => import("@/pages/admin/inventory/InventoryPages").then(m => ({ default: m.ReturnsPage })));
const StockAlertsPage = lazy(() => import("@/pages/admin/inventory/InventoryPages").then(m => ({ default: m.StockAlertsPage })));
const StockMovementsPage = lazy(() => import("@/pages/admin/inventory/InventoryPages").then(m => ({ default: m.StockMovementsPage })));
const AgencyLicensesPage = lazy(() => import("@/pages/admin/compliance/CompliancePages").then(m => ({ default: m.AgencyLicensesPage })));
const EmployeeCompliancePage = lazy(() => import("@/pages/admin/compliance/CompliancePages").then(m => ({ default: m.EmployeeCompliancePage })));
const ExpiringDocumentsPage = lazy(() => import("@/pages/admin/compliance/CompliancePages").then(m => ({ default: m.ExpiringDocumentsPage })));
const InsurancePage = lazy(() => import("@/pages/admin/compliance/CompliancePages").then(m => ({ default: m.InsurancePage })));
const PsaraRecordsPage = lazy(() => import("@/pages/admin/compliance/CompliancePages").then(m => ({ default: m.PsaraRecordsPage })));
const CmsSectionPage = lazy(() => import("@/pages/admin/cms/CmsPages").then(m => ({ default: m.CmsSectionPage })));
const AnnouncementsPage = lazy(() => import("@/pages/admin/communications/CommunicationsPages").then(m => ({ default: m.AnnouncementsPage })));
const SiteUpdatesPage = lazy(() => import("@/pages/admin/communications/SiteUpdatesPage").then(m => ({ default: m.SiteUpdatesPage })));
const DeliveryLogsPage = lazy(() => import("@/pages/admin/communications/CommunicationsPages").then(m => ({ default: m.DeliveryLogsPage })));
const MessageTemplatesPage = lazy(() => import("@/pages/admin/communications/CommunicationsPages").then(m => ({ default: m.MessageTemplatesPage })));
const NotificationsPage = lazy(() => import("@/pages/admin/communications/CommunicationsPages").then(m => ({ default: m.NotificationsPage })));
const ActivityFeedPage = lazy(() => import("@/pages/admin/command/CommandCenterPages").then(m => ({ default: m.ActivityFeedPage })));
const ApprovalCenterPage = lazy(() => import("@/pages/admin/command/CommandCenterPages").then(m => ({ default: m.ApprovalCenterPage })));
const CommandOverviewPage = lazy(() => import("@/pages/admin/command/CommandCenterPages").then(m => ({ default: m.CommandOverviewPage })));
const LiveOperationsPage = lazy(() => import("@/pages/admin/command/CommandCenterPages").then(m => ({ default: m.LiveOperationsPage })));
const MyTasksPage = lazy(() => import("@/pages/admin/command/CommandCenterPages").then(m => ({ default: m.MyTasksPage })));
const ExportHistoryPage = lazy(() => import("@/pages/admin/reports/ReportsPages").then(m => ({ default: m.ExportHistoryPage })));
const ReportViewPage = lazy(() => import("@/pages/admin/reports/ReportsPages").then(m => ({ default: m.ReportViewPage })));
const ClientOrganizationPage = lazy(() => import("@/pages/client/ClientFoundationPages").then(m => ({ default: m.ClientOrganizationPage })));
const ClientSettingsPage = lazy(() => import("@/pages/client/ClientFoundationPages").then(m => ({ default: m.ClientSettingsPage })));
const ClientContractsPage = lazy(() => import("@/pages/client/ClientCommercialPages").then(m => ({ default: m.ClientContractsPage })));
const ClientDeploymentRequestsPage = lazy(() => import("@/pages/client/ClientCommercialPages").then(m => ({ default: m.ClientDeploymentRequestsPage })));
const ClientQuotationsPage = lazy(() => import("@/pages/client/ClientCommercialPages").then(m => ({ default: m.ClientQuotationsPage })));
const ClientSiteDetailPage = lazy(() => import("@/pages/client/ClientCommercialPages").then(m => ({ default: m.ClientSiteDetailPage })));
const ClientPortalSitesPage = lazy(() => import("@/pages/client/ClientCommercialPages").then(m => ({ default: m.ClientSitesPage })));
const ClientDeploymentsPage = lazy(() => import("@/pages/client/ClientWorkforcePages").then(m => ({ default: m.ClientDeploymentsPage })));
const ClientRostersPage = lazy(() => import("@/pages/client/ClientWorkforcePages").then(m => ({ default: m.ClientRostersPage })));
const ClientWorkforcePage = lazy(() => import("@/pages/client/ClientWorkforcePages").then(m => ({ default: m.ClientWorkforcePage })));
const ClientAttendancePage = lazy(() => import("@/pages/client/ClientAttendanceServicesPages").then(m => ({ default: m.ClientAttendancePage })));
const ClientReplacementsPage = lazy(() => import("@/pages/client/ClientAttendanceServicesPages").then(m => ({ default: m.ClientReplacementsPage })));
const ClientServiceRequestsPage = lazy(() => import("@/pages/client/ClientAttendanceServicesPages").then(m => ({ default: m.ClientServiceRequestsPage })));
const ClientEnquiriesPage = lazy(() => import("@/pages/client/ClientEnquiriesPage").then(m => ({ default: m.ClientEnquiriesPage })));
const ClientIncidentsPage = lazy(() => import("@/pages/client/ClientOperationsIncidentsPages").then(m => ({ default: m.ClientIncidentsPage })));
const ClientOperationsPage = lazy(() => import("@/pages/client/ClientOperationsIncidentsPages").then(m => ({ default: m.ClientOperationsPage })));
const ClientBillingPage = lazy(() => import("@/pages/client/ClientBillingDocumentsPages").then(m => ({ default: m.ClientBillingPage })));
const ClientDocumentsPage = lazy(() => import("@/pages/client/ClientBillingDocumentsPages").then(m => ({ default: m.ClientDocumentsPage })));
const ClientNotificationsPage = lazy(() => import("@/pages/client/ClientSupportNotificationsPages").then(m => ({ default: m.ClientNotificationsPage })));
const ClientSupportPage = lazy(() => import("@/pages/client/ClientSupportNotificationsPages").then(m => ({ default: m.ClientSupportPage })));
const ClientDashboardPage = lazy(() => import("@/pages/client/ClientDashboardReportsPages").then(m => ({ default: m.ClientDashboardPage })));
const ClientLiveOperationsPage = lazy(() => import("@/pages/client/ClientDashboardReportsPages").then(m => ({ default: m.ClientLiveOperationsPage })));
const ClientReportsPage = lazy(() => import("@/pages/client/ClientDashboardReportsPages").then(m => ({ default: m.ClientReportsPage })));
const DynamicEmployeeDashboard = lazy(() => import("@/pages/employee/DynamicEmployeePortal").then(m => ({ default: m.DynamicEmployeeDashboard })));
const DynamicEmployeeModulePage = lazy(() => import("@/pages/employee/DynamicEmployeePortal").then(m => ({ default: m.DynamicEmployeeModulePage })));
const EmployeeProfilePage = lazy(() => import("@/pages/employee/DynamicEmployeePortal").then(m => ({ default: m.EmployeeProfilePage })));
const SimpleEmployeeAttendancePage = lazy(() => import("@/pages/employee/SimpleEmployeeCorePages").then(m => ({ default: m.SimpleEmployeeAttendancePage })));
const SimpleEmployeeDutyPage = lazy(() => import("@/pages/employee/SimpleEmployeeCorePages").then(m => ({ default: m.SimpleEmployeeDutyPage })));
const SimpleEmployeeHomePage = lazy(() => import("@/pages/employee/SimpleEmployeeCorePages").then(m => ({ default: m.SimpleEmployeeHomePage })));
const SimpleEmployeeLeavePage = lazy(() => import("@/pages/employee/SimpleEmployeeCorePages").then(m => ({ default: m.SimpleEmployeeLeavePage })));
const SimpleEmployeeSalaryPage = lazy(() => import("@/pages/employee/SimpleEmployeeCorePages").then(m => ({ default: m.SimpleEmployeeSalaryPage })));
const SimpleEmployeeHelpPage = lazy(() => import("@/pages/employee/SimpleEmployeeSupportPages").then(m => ({ default: m.SimpleEmployeeHelpPage })));
const SimpleEmployeeIdCardPage = lazy(() => import("@/pages/employee/SimpleEmployeeSupportPages").then(m => ({ default: m.SimpleEmployeeIdCardPage })));
const SimpleEmployeeMessagesPage = lazy(() => import("@/pages/employee/SimpleEmployeeSupportPages").then(m => ({ default: m.SimpleEmployeeMessagesPage })));
const SimpleEmployeeProfilePage = lazy(() => import("@/pages/employee/SimpleEmployeeSupportPages").then(m => ({ default: m.SimpleEmployeeProfilePage })));
const SimpleEmployeeTasksPage = lazy(() => import("@/pages/employee/SimpleEmployeeSupportPages").then(m => ({ default: m.SimpleEmployeeTasksPage })));
const HomePage = lazy(() => import("@/pages/public/HomePage").then(m => ({ default: m.HomePage })));
const RequestDeploymentPage = lazy(() => import("@/pages/public/RequestDeploymentPage").then(m => ({ default: m.RequestDeploymentPage })));
const AboutPage = lazy(() => import("@/pages/public/AboutPage").then(m => ({ default: m.AboutPage })));
const BlogPage = lazy(() => import("@/pages/public/BlogPages").then(m => ({ default: m.BlogPage })));
const BlogPostPage = lazy(() => import("@/pages/public/BlogPages").then(m => ({ default: m.BlogPostPage })));
const CareersPage = lazy(() => import("@/pages/public/CareersPage").then(m => ({ default: m.CareersPage })));
const ContactPage = lazy(() => import("@/pages/public/ContactPage").then(m => ({ default: m.ContactPage })));
const FaqPage = lazy(() => import("@/pages/public/LegalFaqPages").then(m => ({ default: m.FaqPage })));
const IndustriesPage = lazy(() => import("@/pages/public/IndustriesPage").then(m => ({ default: m.IndustriesPage })));
const LegalPage = lazy(() => import("@/pages/public/LegalFaqPages").then(m => ({ default: m.LegalPage })));
const NotFoundPage = lazy(() => import("@/pages/public/NotFoundPage").then(m => ({ default: m.NotFoundPage })));
const ServiceDetailPage = lazy(() => import("@/pages/public/ServicesPages").then(m => ({ default: m.ServiceDetailPage })));
const ServicesIndexPage = lazy(() => import("@/pages/public/ServicesPages").then(m => ({ default: m.ServicesIndexPage })));
const SimpleContentPage = lazy(() => import("@/pages/public/SimpleContentPage").then(m => ({ default: m.SimpleContentPage })));
const SupervisorDashboardPage = lazy(() => import("@/pages/supervisor/SupervisorFoundationPages").then(m => ({ default: m.SupervisorDashboardPage })));
const SupervisorProfilePage = lazy(() => import("@/pages/supervisor/SupervisorFoundationPages").then(m => ({ default: m.SupervisorProfilePage })));
const SupervisorDutyShiftsPage = lazy(() => import("@/pages/supervisor/SupervisorSitesWorkforceShiftsPages").then(m => ({ default: m.SupervisorDutyShiftsPage })));
const SupervisorSiteDetailPage = lazy(() => import("@/pages/supervisor/SupervisorSitesWorkforceShiftsPages").then(m => ({ default: m.SupervisorSiteDetailPage })));
const SupervisorSitesPage = lazy(() => import("@/pages/supervisor/SupervisorSitesWorkforceShiftsPages").then(m => ({ default: m.SupervisorSitesPage })));
const SupervisorWorkforcePage = lazy(() => import("@/pages/supervisor/SupervisorSitesWorkforceShiftsPages").then(m => ({ default: m.SupervisorWorkforcePage })));
const SupervisorAttendancePage = lazy(() => import("@/pages/supervisor/SupervisorAttendanceLeaveReplacementsPages").then(m => ({ default: m.SupervisorAttendancePage })));
const SupervisorLeavePage = lazy(() => import("@/pages/supervisor/SupervisorAttendanceLeaveReplacementsPages").then(m => ({ default: m.SupervisorLeavePage })));
const SupervisorReplacementsPage = lazy(() => import("@/pages/supervisor/SupervisorAttendanceLeaveReplacementsPages").then(m => ({ default: m.SupervisorReplacementsPage })));
const SupervisorDailyReportsPage = lazy(() => import("@/pages/supervisor/SupervisorOperationsIncidentsReportsPages").then(m => ({ default: m.SupervisorDailyReportsPage })));
const SupervisorIncidentsPage = lazy(() => import("@/pages/supervisor/SupervisorOperationsIncidentsReportsPages").then(m => ({ default: m.SupervisorIncidentsPage })));
const SupervisorOperationsPage = lazy(() => import("@/pages/supervisor/SupervisorOperationsIncidentsReportsPages").then(m => ({ default: m.SupervisorOperationsPage })));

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

function RequireAdminModule({ module }: { module: AdminModule }) {
  const { can } = useAuth();
  return can(module, "view") ? <Outlet /> : <AdminUnauthorizedPage />;
}

function AdminDefaultRedirect() {
  const { can } = useAuth();
  if (can("command_center", "view")) {
    return <Navigate to="/app/admin/dashboard" replace />;
  }
  for (const group of ADMIN_NAV_GROUPS) {
    const firstAllowed = group.pages.find((p) => can(p.module, p.action || "view"));
    if (firstAllowed) {
      return <Navigate to={firstAllowed.to} replace />;
    }
  }
  return <Navigate to="/app/admin/unauthorized" replace />;
}

function GlobalRouteProgress() {
  // Only first-time loads (no cached data yet) drive the top progress bar.
  // Background refetches (e.g. 2s notification polling) have status "success"
  // and must not keep the bar running forever after deployment.
  const fetchingCount = useIsFetching({
    predicate: (query) => query.state.status === "pending",
  });
  return <RouteLoadingIndicator active={fetchingCount > 0} delayMs={180} />;
}

/**
 * Maintenance Mode gate (frontend layer — backend enforces for real).
 * When enabled: Super Admins pass through untouched; everyone else sees the
 * maintenance page. Logged-out visitors may still reach login/setup/reset
 * so a Super Admin whose session expired can sign back in and turn
 * maintenance off (no lockout). If the status request fails, the app
 * falls through normally (production page-html still returns 503).
 */
function MaintenanceGate({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const { data } = useQuery({
    queryKey: ["public-maintenance"],
    queryFn: () =>
      api<{ maintenance: MaintenanceInfo; contact: MaintenanceContact }>("/public/maintenance"),
    staleTime: 300_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const maintenance = data?.maintenance;
  if (!maintenance?.enabled) return <>{children}</>;
  if (user?.role === "super_admin") return <>{children}</>;

  const path = location.pathname;
  const authRecoveryPath =
    !user &&
    (path.startsWith("/login") || path === "/setup-admin" || path === "/reset-password");
  if (authRecoveryPath) return <>{children}</>;

  if (authLoading && getToken()) {
    return <PageSkeleton variant="public" reserveViewport />;
  }

  return <MaintenancePage maintenance={maintenance} contact={data?.contact} />;
}

export default function App() {
  return (
    <>
    <RouteRobotsGuard />
    <GoogleAnalytics />
    <GlobalRouteProgress />
    <MaintenanceGate>
    <Suspense fallback={<PageSkeleton variant="public" reserveViewport />}>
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
              subtitle="Workforce management capabilities powering RajCommando operations."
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
        <Route path="verify-email" element={<VerifyEmailPage />} />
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
          <Route path="enquiries" element={<ClientEnquiriesPage />} />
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
          <Route index element={<AdminDefaultRedirect />} />
          <Route element={<RequireAdminModule module="command_center" />}>
            <Route path="dashboard" element={<CommandOverviewPage />} />
            <Route path="dashboard/live" element={<LiveOperationsPage />} />
            <Route path="dashboard/tasks" element={<MyTasksPage />} />
            <Route path="dashboard/approvals" element={<ApprovalCenterPage />} />
            <Route path="dashboard/activity" element={<ActivityFeedPage />} />
          </Route>
          <Route path="profile" element={<AdminProfilePage />} />
          <Route path="unauthorized" element={<AdminUnauthorizedPage />} />

          {/* Organization (child of Dashboard / Command Center) */}
          <Route element={<RequireAdminModule module="organization" />}>
            <Route path="organization" element={<CompanyProfilePage />} />
            <Route path="organization/branches" element={<BranchesPage />} />
            <Route path="organization/branches/:id" element={<BranchDetailPage />} />
            <Route path="organization/departments" element={<DepartmentsPage />} />
            <Route path="organization/designations" element={<DesignationsPage />} />
          </Route>

          {/* System Administration */}
          <Route element={<RequireAdminModule module="administration" />}>
            {/* <Route path="settings" element={<SystemSettingsPage />} /> */}
            <Route path="settings/users" element={<AdminUsersPage />} />
            <Route path="settings/email" element={<EmailManagementPage />} />
            <Route path="settings/roles" element={<AccessManagementPage />} />
            <Route path="settings/access-control" element={<AccessManagementPage />} />
            <Route path="settings/integrations" element={<IntegrationsPage />} />
            <Route path="settings/audit-logs" element={<AuditLogsPage />} />
            <Route path="settings/security" element={<SecurityPage />} />
            <Route path="settings/backup" element={<BackupRecoveryPage />} />
            <Route path="settings/qa-lab" element={<QaTestingLabPage />} />
          </Route>

          {/* Sales & CRM */}
          <Route element={<RequireAdminModule module="crm" />}>
            <Route path="crm" element={<LeadsPage />} />
            <Route path="crm/enquiries" element={<ContactEnquiriesPage />} />
            <Route path="crm/deployment-requests" element={<DeploymentRequestsPage />} />
            <Route path="crm/surveys" element={<SiteSurveysPage />} />
            <Route path="crm/quotations" element={<QuotationsPage />} />
            <Route path="crm/pipeline" element={<SalesPipelinePage />} />
            <Route path="crm/follow-ups" element={<FollowUpsPage />} />
          </Route>

          {/* Client Management */}
          <Route element={<RequireAdminModule module="clients" />}>
            <Route path="clients" element={<AllClientsPage />} />
            <Route path="clients/:id" element={<ClientDetailPage />} />
            <Route path="clients/contacts" element={<ClientContactsPage />} />
            <Route path="clients/sites" element={<ClientSitesPage />} />
            <Route path="clients/accounts" element={<ClientAccountsPage />} />
            <Route path="clients/service-requests" element={<ServiceRequestsPage />} />
            <Route path="clients/contracts" element={<ContractsPage />} />
            <Route path="clients/renewals" element={<RenewalsPage />} />
          </Route>

          {/* Employee Management */}
          <Route element={<RequireAdminModule module="employees" />}>
            <Route path="employees" element={<AllEmployeesPage />} />
            <Route path="employees/new" element={<AddEmployeeWizardPage />} />
            <Route path="employees/:id" element={<EmployeeDetailPage />} />
            <Route path="employees/documents" element={<EmployeeDocumentsPage />} />
            <Route path="employees/verification" element={<VerificationPage />} />
            <Route path="employees/training" element={<TrainingPage />} />
            <Route path="employees/id-cards" element={<DigitalIdCardsPage />} />
            <Route path="employees/deployments" element={<DeploymentHistoryPage />} />
            <Route path="employees/exit" element={<EmployeeExitPage />} />
          </Route>

          {/* Recruitment */}
          <Route element={<RequireAdminModule module="recruitment" />}>
            <Route path="recruitment" element={<JobListingsPage />} />
            <Route path="recruitment/applications" element={<ApplicationsPage />} />
            <Route path="recruitment/pipeline" element={<CandidatePipelinePage />} />
            <Route path="recruitment/interviews" element={<InterviewsPage />} />
            <Route path="recruitment/onboarding" element={<OnboardingPage />} />
          </Route>

          {/* Deployments & Rosters */}
          <Route element={<RequireAdminModule module="deployments" />}>
            <Route path="deployments" element={<AllDeploymentsPage />} />
            <Route path="deployments/new" element={<CreateDeploymentPage />} />
            <Route path="deployments/assignments" element={<SiteAssignmentsPage />} />
            <Route path="deployments/availability" element={<WorkforceAvailabilityPage />} />
            <Route path="deployments/changes" element={<DeploymentChangesPage />} />
          </Route>

          {/* Duty & Payroll (6 independent pages; legacy routes preserved below) */}
          <Route path="workforce-operations" element={<Navigate to="/app/admin/duty/roster" replace />} />
          <Route element={<RequireAdminModule module="rosters" />}>
            <Route path="duty/roster" element={<DutyRosterPage />} />
            <Route path="duty/roster/hub" element={<ShiftRosterPage />} />
            <Route path="rosters/duty" element={<DutyRosterPage />} />
            <Route path="rosters/templates" element={<ShiftTemplatesPage />} />
            <Route path="rosters" element={<DutyRosterPage />} />
            <Route path="rosters/assignments" element={<ShiftAssignmentsPage />} />
            <Route path="rosters/uncovered" element={<UncoveredShiftsPage />} />
            <Route path="rosters/changes" element={<ShiftChangesPage />} />
          </Route>
          <Route element={<RequireAdminModule module="attendance" />}>
            <Route path="duty/attendance" element={<AttendanceMonitorPage />} />
            <Route path="duty/timesheets" element={<TimesheetsPage />} />
            <Route path="duty/finalization" element={<FinalizationPage />} />
            <Route path="attendance" element={<LiveAttendancePage />} />
            <Route path="attendance/daily" element={<DailyAttendancePage />} />
            <Route path="attendance/monthly" element={<MonthlyAttendancePage />} />
            <Route path="attendance/corrections" element={<AttendanceCorrectionsPage />} />
            <Route path="attendance/overtime" element={<OvertimePage />} />
            <Route path="attendance/finalization" element={<AttendanceFinalizationPage />} />
          </Route>
          <Route element={<RequireAdminModule module="payroll" />}>
            <Route path="duty/payroll" element={<PayrollManagementPage />} />
            <Route path="duty/payments" element={<SalaryPaymentsPage />} />
          </Route>

          <Route element={<RequireAdminModule module="replacements" />}>
            <Route path="replacements" element={<ReplacementRequestsPage />} />
            <Route path="replacements/available" element={<AvailableReplacementWorkforcePage />} />
            <Route path="replacements/approvals" element={<ReplacementApprovalPage />} />
            <Route path="replacements/history" element={<ReplacementHistoryPage />} />
          </Route>

          <Route element={<RequireAdminModule module="hr" />}>
            <Route path="hr" element={<LeaveRequestsPage />} />
            <Route path="hr/balances" element={<LeaveBalancesPage />} />
            <Route path="hr/policies" element={<LeavePoliciesPage />} />
            <Route path="hr/holidays" element={<HolidayCalendarPage />} />
            <Route path="hr/grievances" element={<GrievancesPage />} />
          </Route>

          {/* Field Operations & Incidents */}
          <Route element={<RequireAdminModule module="operations" />}>
            <Route path="operations" element={<SupervisorsPage />} />
            <Route path="operations/checkpoints" element={<PatrolCheckpointsPage />} />
            <Route path="operations/patrols" element={<PatrolLogsPage />} />
            <Route path="operations/inspections" element={<SiteInspectionsPage />} />
            <Route path="operations/corrective-actions" element={<CorrectiveActionsPage />} />
          </Route>

          <Route element={<RequireAdminModule module="incidents" />}>
            <Route path="incidents" element={<AllIncidentsPage />} />
            <Route path="incidents/emergencies" element={<EmergencyAlertsPage />} />
            <Route path="incidents/complaints" element={<ClientComplaintsPage />} />
            <Route path="incidents/tickets" element={<SupportTicketsPage />} />
            <Route path="incidents/escalation-rules" element={<EscalationRulesPage />} />
          </Route>

          {/* Payroll & Finance */}
          <Route element={<RequireAdminModule module="payroll" />}>
            <Route path="payroll" element={<PayrollRunsPage />} />
            <Route path="payroll/structures" element={<SalaryStructuresPage />} />
            <Route path="payroll/adjustments" element={<SalaryAdjustmentsPage />} />
            <Route path="payroll/statutory" element={<StatutoryComponentsPage />} />
            <Route path="payroll/approval" element={<PayrollApprovalPage />} />
            <Route path="payroll/payslips" element={<PayslipsPage />} />
            <Route path="payroll/payments" element={<SalaryPaymentRecordsPage />} />
          </Route>

          <Route element={<RequireAdminModule module="finance" />}>
            <Route path="finance/overview" element={<FinanceOverviewPage />} />
            <Route path="finance" element={<InvoicesPage />} />
            <Route path="finance/payments" element={<PaymentsPage />} />
            <Route path="finance/outstanding" element={<OutstandingBalancesPage />} />
            <Route path="finance/credit-notes" element={<CreditNotesPage />} />
            <Route path="finance/reports" element={<FinancialReportsPage />} />
          </Route>

          {/* Inventory & Compliance */}
          <Route element={<RequireAdminModule module="inventory" />}>
            <Route path="inventory" element={<InventoryItemsPage />} />
            <Route path="inventory/movements" element={<StockMovementsPage />} />
            <Route path="inventory/issuance" element={<EquipmentIssuancePage />} />
            <Route path="inventory/returns" element={<ReturnsPage />} />
            <Route path="inventory/alerts" element={<StockAlertsPage />} />
          </Route>

          <Route element={<RequireAdminModule module="compliance" />}>
            <Route path="compliance" element={<AgencyLicensesPage />} />
            <Route path="compliance/psara" element={<PsaraRecordsPage />} />
            <Route path="compliance/employees" element={<EmployeeCompliancePage />} />
            <Route path="compliance/insurance" element={<InsurancePage />} />
            <Route path="compliance/expiring" element={<ExpiringDocumentsPage />} />
          </Route>

          {/* Website CMS & Communications */}
          <Route element={<RequireAdminModule module="cms" />}>
            <Route path="cms" element={<CmsSectionPage sectionType="homepage" title="Homepage CMS" description="Manage hero headline, CTAs and featured homepage blocks." />} />
            <Route path="cms/pages" element={<CmsSectionPage sectionType="company_page" title="Company Pages" description="Manage About, Why Choose Us, Technology, Privacy and Terms." />} />
            <Route path="cms/leadership" element={<CmsSectionPage sectionType="leadership" title="Leadership & Team" description="Manage approved leadership and team member profiles." />} />
            <Route path="cms/services" element={<CmsSectionPage sectionType="service" title="Services CMS" description="Manage published security service offerings." />} />
            <Route path="cms/industries" element={<CmsSectionPage sectionType="industry" title="Industries CMS" description="Manage industry landing-page content." />} />
            <Route path="cms/statistics" element={<CmsSectionPage sectionType="statistic" title="Statistics CMS" description="Manage verified company statistics (label demo metrics clearly)." />} />
            <Route path="cms/testimonials" element={<CmsSectionPage sectionType="testimonial" title="Testimonials CMS" description="Manage authorized client testimonials." />} />
            <Route path="cms/case-studies" element={<CmsSectionPage sectionType="case_study" title="Case Studies CMS" description="Manage authorized client case studies." />} />
            <Route path="cms/certifications" element={<CmsSectionPage sectionType="certification" title="Certifications CMS" description="Manage agency certifications and supporting references." />} />
            <Route path="cms/blog" element={<CmsSectionPage sectionType="blog" title="Blog CMS" description="Manage blog articles, categories and publish dates." />} />
            <Route path="cms/faqs" element={<CmsSectionPage sectionType="faq" title="FAQs CMS" description="Manage frequently asked questions." />} />
            <Route path="cms/media" element={<CmsSectionPage sectionType="media" title="Media Library" description="Manage public media assets separately from confidential documents." />} />
            <Route path="cms/navigation" element={<CmsSectionPage sectionType="navigation" title="Navigation & Footer" description="Manage header links, footer link groups and CTAs." />} />
            <Route path="cms/settings" element={<CmsSectionPage sectionType="website_setting" title="Website Settings" description="Manage company contact details, logo, address and footer settings." />} />
            <Route path="cms/seo" element={<CmsSectionPage sectionType="seo" title="SEO Settings" description="Manage meta titles, descriptions, canonical URLs and sitemap." />} />
            <Route path="cms/history" element={<CmsSectionPage sectionType="history" title="Content History" description="Audit trail of CMS edits, publications, archives and media uploads." />} />
          </Route>

          <Route element={<RequireAdminModule module="communications" />}>
            <Route path="communications" element={<NotificationsPage />} />
            <Route path="communications/site-updates" element={<SiteUpdatesPage />} />
            <Route path="communications/announcements" element={<AnnouncementsPage />} />
            <Route path="communications/templates" element={<MessageTemplatesPage />} />
            <Route path="communications/delivery-logs" element={<DeliveryLogsPage />} />
          </Route>

          {/* Reports & Analytics */}
          <Route element={<RequireAdminModule module="reports" />}>
            <Route path="reports" element={<ReportViewPage reportType="attendance" title="Attendance Reports" description="Daily, monthly and manual attendance summary." />} />
            <Route path="reports/deployments" element={<ReportViewPage reportType="deployments" title="Deployment Reports" description="Site coverage and staffing utilization." />} />
            <Route path="reports/employees" element={<ReportViewPage reportType="employees" title="Employee Reports" description="Workforce strength, verification and training." />} />
            <Route path="reports/clients" element={<ReportViewPage reportType="clients" title="Client Reports" description="Client growth, sites and contracts." />} />
            <Route path="reports/financial" element={<ReportViewPage reportType="financial" title="Financial Reports" description="Invoiced revenue and payment status." />} />
            <Route path="reports/branches" element={<ReportViewPage reportType="branches" title="Branch Performance" description="Branch-wise active workforce comparison." />} />
            <Route path="reports/exports" element={<ExportHistoryPage />} />
          </Route>

          <Route path="*" element={<AdminNotFoundPage />} />
        </Route>
      </Route>
      <Route element={<PublicShell />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </Suspense>
    </MaintenanceGate>
    </>
  );
}
