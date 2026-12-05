import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import ProtectedRoute from './auth/ProtectedRoute.jsx';
import { homeForRole } from './auth/routes.js';
import AppLayout from './components/AppLayout.jsx';
import ActivityPage from './pages/ActivityPage.jsx';
import AdminDashboardPage from './pages/AdminDashboardPage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import CourierDashboardPage from './pages/CourierDashboardPage.jsx';
import CustomerPage from './pages/CustomerPage.jsx';
import PartnerServicesPage from './pages/PartnerServicesPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

function RoleHome() {
  const { user } = useAuth();
  return <Navigate to={homeForRole(user.role)} replace />;
}

function UnknownRoute() {
  const { user, loading } = useAuth();
  if (loading) return <div className="app-loading">Memeriksa sesi CampusGo…</div>;
  return <Navigate to={user ? homeForRole(user.role) : '/login'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<RoleHome />} />
              <Route path="/dashboard" element={<RoleHome />} />
              <Route element={<ProtectedRoute roles={['customer']} />}>
                <Route path="/customer/order" element={<CustomerPage />} />
                <Route path="/customer/profile" element={<ProfilePage />} />
                <Route path="/customer/activity" element={<ActivityPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['courier']} />}>
                <Route path="/courier/dashboard" element={<CourierDashboardPage />} />
                <Route path="/partner/profile" element={<ProfilePage />} />
                <Route path="/partner/activity" element={<ActivityPage />} />
                <Route path="/partner/services" element={<PartnerServicesPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['admin']} />}>
                <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              </Route>
              <Route path="*" element={<RoleHome />} />
            </Route>
          </Route>
          <Route path="*" element={<UnknownRoute />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
