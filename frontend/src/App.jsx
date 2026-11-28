import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { ProtectedRoute, AdminRoute } from './components/ProtectedRoute.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import MyDayPage from './pages/MyDayPage.jsx';
import CallsPage from './pages/CallsPage.jsx';
import AccountsPage from './pages/AccountsPage.jsx';
import AccountDetailPage from './pages/AccountDetailPage.jsx';
import PipelinePage from './pages/PipelinePage.jsx';
import RenewalsPage from './pages/RenewalsPage.jsx';
import OemsPage from './pages/OemsPage.jsx';
import ImportPage from './pages/ImportPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import TeamActivityPage from './pages/TeamActivityPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="my-day" element={<MyDayPage />} />
        {/* Prospects / Leads / Customers are the same page with a different stage */}
        <Route path="prospects" element={<AccountsPage key="prospect" stage="prospect" />} />
        <Route path="leads" element={<AccountsPage key="lead" stage="lead" />} />
        <Route path="customers" element={<AccountsPage key="customer" stage="customer" />} />
        <Route path="accounts/:id" element={<AccountDetailPage />} />
        <Route path="pipeline" element={<PipelinePage />} />
        <Route path="calls" element={<CallsPage />} />
        <Route path="renewals" element={<RenewalsPage />} />
        <Route path="oems" element={<OemsPage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="users" element={<AdminRoute><UsersPage /></AdminRoute>} />
        <Route path="team-activity" element={<AdminRoute><TeamActivityPage /></AdminRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
