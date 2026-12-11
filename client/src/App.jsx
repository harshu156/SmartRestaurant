import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import OwnerLayout from './layouts/OwnerLayout.jsx';
import HomePage from './pages/customer/HomePage.jsx';
import CustomerOrderPage from './pages/customer/CustomerOrderPage.jsx';
import SetupWizardPage from './pages/owner/SetupWizardPage.jsx';
import StaffLoginPage from './pages/owner/StaffLoginPage.jsx';
import KitchenDisplayPage from './pages/kitchen/KitchenDisplayPage.jsx';
import WaiterDashboardPage from './pages/waiter/WaiterDashboardPage.jsx';
import OwnerDashboardPage from './pages/owner/OwnerDashboardPage.jsx';
import OwnerOrdersPage from './pages/owner/OwnerOrdersPage.jsx';
import OwnerMenuPage from './pages/owner/OwnerMenuPage.jsx';
import OwnerTablesPage from './pages/owner/OwnerTablesPage.jsx';
import OwnerInventoryPage from './pages/owner/OwnerInventoryPage.jsx';
import OwnerPaymentsPage from './pages/owner/OwnerPaymentsPage.jsx';
import OwnerReportsPage from './pages/owner/OwnerReportsPage.jsx';
import OwnerStaffPage from './pages/owner/OwnerStaffPage.jsx';
import OwnerSettingsPage from './pages/owner/OwnerSettingsPage.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/order" element={<CustomerOrderPage />} />
        <Route path="/setup" element={<SetupWizardPage />} />
        <Route path="/staff/login" element={<StaffLoginPage />} />

        <Route
          path="/kitchen"
          element={
            <ProtectedRoute permissions={['kitchen:view', 'orders:read']}>
              <KitchenDisplayPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/waiter"
          element={
            <ProtectedRoute permissions={['waiter:view', 'orders:read']}>
              <WaiterDashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/owner"
          element={
            <ProtectedRoute permissions={['dashboard:view', 'orders:read', 'settings:manage']}>
              <OwnerLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<OwnerDashboardPage />} />
          <Route path="orders" element={<OwnerOrdersPage />} />
          <Route path="menu" element={<OwnerMenuPage />} />
          <Route path="tables" element={<OwnerTablesPage />} />
          <Route path="inventory" element={<OwnerInventoryPage />} />
          <Route path="payments" element={<OwnerPaymentsPage />} />
          <Route path="reports" element={<OwnerReportsPage />} />
          <Route path="staff" element={<OwnerStaffPage />} />
          <Route path="settings" element={<OwnerSettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
