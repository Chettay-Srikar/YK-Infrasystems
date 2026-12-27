import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { NotificationProvider } from './context/NotificationContext'
import { ToastProvider } from './context/ToastContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AdminLayout } from './components/AdminLayout'
import { WorkerLayout } from './components/WorkerLayout'
import { RouteLoader } from './components/RouteLoader'
import { LoginPage } from './pages/LoginPage'

// Route-based code splitting for major Admin & Worker modules
const DashboardPage = lazy(() =>
  import('./pages/admin/DashboardPage').then((m) => ({ default: m.DashboardPage }))
)
const CustomersPage = lazy(() =>
  import('./pages/admin/CustomersPage').then((m) => ({ default: m.CustomersPage }))
)
const CustomerProfilePage = lazy(() =>
  import('./pages/admin/CustomerProfilePage').then((m) => ({ default: m.CustomerProfilePage }))
)
const GeneratorsPage = lazy(() =>
  import('./pages/admin/GeneratorsPage').then((m) => ({ default: m.GeneratorsPage }))
)
const ContractsPage = lazy(() =>
  import('./pages/admin/ContractsPage').then((m) => ({ default: m.ContractsPage }))
)
const ContractDetailPage = lazy(() =>
  import('./pages/admin/ContractDetailPage').then((m) => ({ default: m.ContractDetailPage }))
)
const VisitsPage = lazy(() =>
  import('./pages/admin/VisitsPage').then((m) => ({ default: m.VisitsPage }))
)
const VisitDetailPage = lazy(() =>
  import('./pages/admin/VisitDetailPage').then((m) => ({ default: m.VisitDetailPage }))
)
const VisitReportPrintPage = lazy(() =>
  import('./pages/admin/VisitReportPrintPage').then((m) => ({ default: m.VisitReportPrintPage }))
)
const NonAmcVisitsPage = lazy(() =>
  import('./pages/admin/NonAmcVisitsPage').then((m) => ({ default: m.NonAmcVisitsPage }))
)
const NonAmcVisitDetailPage = lazy(() =>
  import('./pages/admin/NonAmcVisitDetailPage').then((m) => ({
    default: m.NonAmcVisitDetailPage,
  }))
)
const NonAmcVisitReportPrintPage = lazy(() =>
  import('./pages/admin/NonAmcVisitReportPrintPage').then((m) => ({
    default: m.NonAmcVisitReportPrintPage,
  }))
)
const ServiceOperationsPage = lazy(() =>
  import('./pages/admin/ServiceOperationsPage').then((m) => ({ default: m.ServiceOperationsPage }))
)
const DailyDispatchPrintPage = lazy(() =>
  import('./pages/admin/DailyDispatchPrintPage').then((m) => ({
    default: m.DailyDispatchPrintPage,
  }))
)
const QuotationsPage = lazy(() =>
  import('./pages/admin/QuotationsPage').then((m) => ({ default: m.QuotationsPage }))
)
const QuotationFormPage = lazy(() =>
  import('./pages/admin/QuotationFormPage').then((m) => ({ default: m.QuotationFormPage }))
)
const NormalQuotationFormPage = lazy(() =>
  import('./pages/admin/NormalQuotationFormPage').then((m) => ({
    default: m.NormalQuotationFormPage,
  }))
)
const QuotationEditRouterPage = lazy(() =>
  import('./pages/admin/QuotationEditRouterPage').then((m) => ({
    default: m.QuotationEditRouterPage,
  }))
)
const QuotationDetailPage = lazy(() =>
  import('./pages/admin/QuotationDetailPage').then((m) => ({ default: m.QuotationDetailPage }))
)
const QuotationPrintPage = lazy(() =>
  import('./pages/admin/QuotationPrintPage').then((m) => ({ default: m.QuotationPrintPage }))
)
const DeliveryChallansPage = lazy(() =>
  import('./pages/admin/DeliveryChallansPage').then((m) => ({ default: m.DeliveryChallansPage }))
)
const DeliveryChallanFormPage = lazy(() =>
  import('./pages/admin/DeliveryChallanFormPage').then((m) => ({
    default: m.DeliveryChallanFormPage,
  }))
)
const DeliveryChallanDetailPage = lazy(() =>
  import('./pages/admin/DeliveryChallanDetailPage').then((m) => ({
    default: m.DeliveryChallanDetailPage,
  }))
)
const DeliveryChallanPrintPage = lazy(() =>
  import('./pages/admin/DeliveryChallanPrintPage').then((m) => ({
    default: m.DeliveryChallanPrintPage,
  }))
)
const WorkersPage = lazy(() =>
  import('./pages/admin/WorkersPage').then((m) => ({ default: m.WorkersPage }))
)
const WorkerDetailPage = lazy(() =>
  import('./pages/admin/WorkerDetailPage').then((m) => ({ default: m.WorkerDetailPage }))
)
const RepairInvoicesPage = lazy(() =>
  import('./pages/admin/RepairInvoicesPage').then((m) => ({ default: m.RepairInvoicesPage }))
)
const MaterialsPage = lazy(() =>
  import('./pages/admin/MaterialsPage').then((m) => ({ default: m.MaterialsPage }))
)
const RepairInvoiceFormPage = lazy(() =>
  import('./pages/admin/RepairInvoiceFormPage').then((m) => ({ default: m.RepairInvoiceFormPage }))
)
const RepairInvoiceDetailPage = lazy(() =>
  import('./pages/admin/RepairInvoiceDetailPage').then((m) => ({
    default: m.RepairInvoiceDetailPage,
  }))
)
const RepairInvoicePrintPage = lazy(() =>
  import('./pages/admin/RepairInvoicePrintPage').then((m) => ({
    default: m.RepairInvoicePrintPage,
  }))
)
const PaymentsPage = lazy(() =>
  import('./pages/admin/PaymentsPage').then((m) => ({ default: m.PaymentsPage }))
)
const ReportsPage = lazy(() =>
  import('./pages/admin/ReportsPage').then((m) => ({ default: m.ReportsPage }))
)
const SettingsPage = lazy(() =>
  import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
)
const WorkerHomePage = lazy(() =>
  import('./pages/worker/WorkerHomePage').then((m) => ({ default: m.WorkerHomePage }))
)
const WorkerVisitsPage = lazy(() =>
  import('./pages/worker/WorkerVisitsPage').then((m) => ({ default: m.WorkerVisitsPage }))
)
const WorkerVisitDetailPage = lazy(() =>
  import('./pages/worker/WorkerVisitDetailPage').then((m) => ({ default: m.WorkerVisitDetailPage }))
)
const WorkerNonAmcVisitDetailPage = lazy(() =>
  import('./pages/worker/WorkerNonAmcVisitDetailPage').then((m) => ({
    default: m.WorkerNonAmcVisitDetailPage,
  }))
)

function RootRedirect() {
  const { session, profile, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-600">Loading...</p>
      </div>
    )
  }

  if (!session || !profile) {
    return <Navigate to="/login" replace />
  }

  return <Navigate to={profile.role === 'admin' ? '/admin' : '/worker'} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationProvider>
            <Suspense fallback={<RouteLoader />}>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />

              <Route element={<ProtectedRoute allowedRole="admin" />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="customers" element={<CustomersPage />} />
                  <Route path="customers/:id" element={<CustomerProfilePage />} />
                  <Route path="generators" element={<GeneratorsPage />} />
                  <Route path="contracts" element={<ContractsPage />} />
                  <Route path="contracts/:id" element={<ContractDetailPage />} />
                  <Route path="visits" element={<VisitsPage />} />
                  <Route path="visits/:id" element={<VisitDetailPage />} />
                  <Route path="visits/:id/pdf" element={<VisitReportPrintPage />} />
                  <Route path="non-amc-visits" element={<NonAmcVisitsPage />} />
                  <Route path="non-amc-visits/:id" element={<NonAmcVisitDetailPage />} />
                  <Route path="non-amc-visits/:id/pdf" element={<NonAmcVisitReportPrintPage />} />
                  <Route path="service-operations" element={<ServiceOperationsPage />} />
                  <Route
                    path="service-operations/dispatch-print"
                    element={<DailyDispatchPrintPage />}
                  />
                  <Route path="quotations" element={<QuotationsPage />} />
                  <Route path="quotations/new" element={<QuotationFormPage />} />
                  <Route path="quotations/new/normal" element={<NormalQuotationFormPage />} />
                  <Route path="quotations/:id" element={<QuotationDetailPage />} />
                  <Route path="quotations/:id/edit" element={<QuotationEditRouterPage />} />
                  <Route path="quotations/:id/pdf" element={<QuotationPrintPage />} />
                  <Route path="delivery-challans" element={<DeliveryChallansPage />} />
                  <Route path="delivery-challans/new" element={<DeliveryChallanFormPage />} />
                  <Route path="delivery-challans/:id" element={<DeliveryChallanDetailPage />} />
                  <Route path="delivery-challans/:id/edit" element={<DeliveryChallanFormPage />} />
                  <Route path="delivery-challans/:id/pdf" element={<DeliveryChallanPrintPage />} />
                  <Route path="workers" element={<WorkersPage />} />
                  <Route path="workers/:id" element={<WorkerDetailPage />} />
                  <Route path="repair-invoices" element={<RepairInvoicesPage />} />
                  <Route path="materials" element={<MaterialsPage />} />
                  <Route path="repair-invoices/new" element={<RepairInvoiceFormPage />} />
                  <Route path="repair-invoices/:id" element={<RepairInvoiceDetailPage />} />
                  <Route path="repair-invoices/:id/edit" element={<RepairInvoiceFormPage />} />
                  <Route path="repair-invoices/:id/pdf" element={<RepairInvoicePrintPage />} />
                  <Route
                    path="invoices"
                    element={<Navigate to="/admin/repair-invoices" replace />}
                  />
                  <Route path="payments" element={<PaymentsPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/admin" replace />} />
                </Route>
              </Route>

              <Route element={<ProtectedRoute allowedRole="worker" />}>
                <Route path="/worker" element={<WorkerLayout />}>
                  <Route index element={<WorkerHomePage />} />
                  <Route path="visits" element={<WorkerVisitsPage />} />
                  <Route path="visits/:id" element={<WorkerVisitDetailPage />} />
                  <Route path="visits/:id/pdf" element={<VisitReportPrintPage />} />
                  <Route path="non-amc-visits/:id" element={<WorkerNonAmcVisitDetailPage />} />
                  <Route path="non-amc-visits/:id/pdf" element={<NonAmcVisitReportPrintPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="*" element={<Navigate to="/worker" replace />} />
                </Route>
              </Route>

              <Route path="*" element={<RootRedirect />} />
            </Routes>
            </Suspense>
          </NotificationProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
