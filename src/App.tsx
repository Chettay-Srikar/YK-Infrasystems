import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { NotificationProvider } from './context/NotificationContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AdminLayout } from './components/AdminLayout'
import { WorkerLayout } from './components/WorkerLayout'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/admin/DashboardPage'
import { CustomersPage } from './pages/admin/CustomersPage'
import { CustomerProfilePage } from './pages/admin/CustomerProfilePage'
import { GeneratorsPage } from './pages/admin/GeneratorsPage'
import { ContractsPage } from './pages/admin/ContractsPage'
import { ContractDetailPage } from './pages/admin/ContractDetailPage'
import { VisitsPage } from './pages/admin/VisitsPage'
import { VisitDetailPage } from './pages/admin/VisitDetailPage'
import { ServiceOperationsPage } from './pages/admin/ServiceOperationsPage'
import { QuotationsPage } from './pages/admin/QuotationsPage'
import { QuotationFormPage } from './pages/admin/QuotationFormPage'
import { QuotationDetailPage } from './pages/admin/QuotationDetailPage'
import { QuotationPrintPage } from './pages/admin/QuotationPrintPage'
import { WorkersPage } from './pages/admin/WorkersPage'
import { WorkerDetailPage } from './pages/admin/WorkerDetailPage'
import { RepairInvoicesPage } from './pages/admin/RepairInvoicesPage'
import { RepairInvoiceFormPage } from './pages/admin/RepairInvoiceFormPage'
import { RepairInvoiceDetailPage } from './pages/admin/RepairInvoiceDetailPage'
import { RepairInvoicePrintPage } from './pages/admin/RepairInvoicePrintPage'
import { PaymentsPage } from './pages/admin/PaymentsPage'
import { ReportsPage } from './pages/admin/ReportsPage'
import { SettingsPage } from './pages/admin/SettingsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { WorkerHomePage } from './pages/worker/WorkerHomePage'
import { WorkerVisitsPage } from './pages/worker/WorkerVisitsPage'
import { WorkerVisitDetailPage } from './pages/worker/WorkerVisitDetailPage'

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
      <AuthProvider>
        <NotificationProvider>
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
                <Route path="service-operations" element={<ServiceOperationsPage />} />
                <Route path="quotations" element={<QuotationsPage />} />
                <Route path="quotations/new" element={<QuotationFormPage />} />
                <Route path="quotations/:id" element={<QuotationDetailPage />} />
                <Route path="quotations/:id/edit" element={<QuotationFormPage />} />
                <Route path="quotations/:id/pdf" element={<QuotationPrintPage />} />
                <Route path="workers" element={<WorkersPage />} />
                <Route path="workers/:id" element={<WorkerDetailPage />} />
                <Route path="repair-invoices" element={<RepairInvoicesPage />} />
                <Route path="repair-invoices/new" element={<RepairInvoiceFormPage />} />
                <Route path="repair-invoices/:id" element={<RepairInvoiceDetailPage />} />
                <Route path="repair-invoices/:id/edit" element={<RepairInvoiceFormPage />} />
                <Route path="repair-invoices/:id/pdf" element={<RepairInvoicePrintPage />} />
                <Route path="invoices" element={<Navigate to="/admin/repair-invoices" replace />} />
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
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="*" element={<Navigate to="/worker" replace />} />
              </Route>
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
