import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminLayout } from './layouts/AdminLayout';

// Pages
const LoginPage = React.lazy(() => import('./pages/LoginPage').then(module => ({default:module.LoginPage})));
const ChangePasswordPage = React.lazy(() => import('./pages/ChangePasswordPage').then(module => ({default:module.ChangePasswordPage})));
const Dashboard = React.lazy(() => import('./pages/Dashboard').then(module => ({default:module.Dashboard})));
const EmergencyContacts = React.lazy(() => import('./pages/EmergencyContacts').then(module => ({default:module.EmergencyContacts})));
const ResourcesCMS = React.lazy(() => import('./pages/ResourcesCMS').then(module => ({default:module.ResourcesCMS})));
const FAQBank = React.lazy(() => import('./pages/FAQBank').then(module => ({default:module.FAQBank})));
const SafetyRules = React.lazy(() => import('./pages/SafetyRules').then(module => ({default:module.SafetyRules})));
const CounselorCases = React.lazy(() => import('./pages/CounselorCases').then(module => ({default:module.CounselorCases})));
const ModerationQueue = React.lazy(() => import('./pages/ModerationQueue').then(module => ({default:module.ModerationQueue})));
const Analytics = React.lazy(() => import('./pages/Analytics').then(module => ({default:module.Analytics})));
const CounselorWorkload = React.lazy(() => import('./pages/CounselorWorkload').then(module => ({default:module.CounselorWorkload})));
const CrisisLog = React.lazy(() => import('./pages/CrisisLog').then(module => ({default:module.CrisisLog})));
const CohortInsights = React.lazy(() => import('./pages/CohortInsights').then(module => ({default:module.CohortInsights})));
const OutreachCampaigns = React.lazy(() => import('./pages/OutreachCampaigns').then(module => ({default:module.OutreachCampaigns})));
const NGOReport = React.lazy(() => import('./pages/NGOReport').then(module => ({default:module.NGOReport})));
const PeopleManagement = React.lazy(() => import('./pages/PeopleManagement').then(module => ({default:module.PeopleManagement})));
const Settings = React.lazy(() => import('./pages/Settings').then(module => ({default:module.Settings})));

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { user, hasAnyRole } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !hasAnyRole(allowedRoles)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

function AppRoutes() {
  const { user, login, logout, isAuthenticated, authError, authLoading, finishPasswordChange } = useAuth();

  if (!isAuthenticated) {
    return <LoginPage onLogin={login} error={authError} loading={authLoading} />;
  }

  if (user?.mustChangePassword) {
    return <ChangePasswordPage onDone={finishPasswordChange} onLogout={logout} />;
  }

  return (
    <Router>
      <Routes>
        <Route
          path="/"
          element={
            <AdminLayout title="Dashboard">
              <Dashboard />
            </AdminLayout>
          }
        />
        <Route
          path="/emergency"
          element={
            <AdminLayout title="Emergency Contacts">
              <EmergencyContacts />
            </AdminLayout>
          }
        />
        <Route
          path="/resources"
          element={
            <ProtectedRoute allowedRoles={['admin', 'content-admin', 'content-manager', 'super-admin']}>
              <AdminLayout title="Resources CMS">
                <ResourcesCMS />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/faq"
          element={
            <ProtectedRoute allowedRoles={['admin', 'content-admin', 'content-manager', 'super-admin']}>
              <AdminLayout title="FAQ Bank">
                <FAQBank />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/safety"
          element={
            <ProtectedRoute allowedRoles={['admin', 'system-admin', 'super-admin', 'safety-reviewer']}>
              <AdminLayout title="Chatbot Safety">
                <SafetyRules />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/cases"
          element={
            <ProtectedRoute allowedRoles={['admin', 'counselor', 'super-admin']}>
              <AdminLayout title="Counselor Cases">
                <CounselorCases />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/moderation"
          element={
            <ProtectedRoute allowedRoles={['admin', 'moderator', 'super-admin']}>
              <AdminLayout title="Content Moderation">
                <ModerationQueue />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <AdminLayout title="Analytics">
              <Analytics />
            </AdminLayout>
          }
        />
        <Route
          path="/workload"
          element={
            <ProtectedRoute allowedRoles={['admin', 'counselor', 'super-admin']}>
              <AdminLayout title="Counselor Workload">
                <CounselorWorkload />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/crisis-log"
          element={
            <ProtectedRoute allowedRoles={['admin', 'counselor', 'super-admin', 'safety-reviewer']}>
              <AdminLayout title="Crisis Response Log">
                <CrisisLog />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/cohort"
          element={
            <AdminLayout title="Cohort Mood Insights">
              <CohortInsights />
            </AdminLayout>
          }
        />
        <Route
          path="/outreach"
          element={
            <ProtectedRoute allowedRoles={['admin', 'content-admin', 'super-admin']}>
              <AdminLayout title="Outreach Campaigns">
                <OutreachCampaigns />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/ngo-report"
          element={
            <AdminLayout title="NGO Partner Report">
              <NGOReport />
            </AdminLayout>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute allowedRoles={['admin', 'system-admin', 'super-admin']}>
              <AdminLayout title="People & Roles">
                <PeopleManagement />
              </AdminLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <AdminLayout title="Settings">
              <Settings />
            </AdminLayout>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <React.Suspense fallback={<div role="status" className="p-8">Loading workspace…</div>}><AppRoutes /></React.Suspense>
    </AuthProvider>
  );
}
