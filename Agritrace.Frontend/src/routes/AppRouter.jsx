import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AdminLayout from '../layouts/AdminLayout'
import AuthLayout from '../layouts/AuthLayout'
import PublicLayout from '../layouts/PublicLayout'
import ProtectedRoute from './ProtectedRoute'

const LoginPage = lazy(() => import('../features/auth/LoginPage'))
const OrganizationsPage = lazy(() => import('../features/organizations/OrganizationsPage'))
const UsersPage = lazy(() => import('../features/users/UsersPage'))
const ProductsPage = lazy(() => import('../features/products/ProductsPage'))
const BatchesPage = lazy(() => import('../features/batches/BatchesPage'))
const BatchDetailPage = lazy(() => import('../features/batches/BatchDetailPage'))
const SeasonsPage = lazy(() => import('../features/seasons/SeasonsPage'))
const SeasonDetailPage = lazy(() => import('../features/seasons/SeasonDetailPage'))
const InspectionsPage = lazy(() => import('../features/inspections/InspectionsPage'))
const PublicTracePage = lazy(() => import('../features/publicTrace/PublicTracePage'))
const LineagePage = lazy(() => import('../features/publicTrace/LineagePage'))
const ScanPage = lazy(() => import('../features/publicTrace/ScanPage'))
const HomePage = lazy(() => import('../features/publicTrace/HomePage'))
const RecallsPage = lazy(() => import('../features/recalls/RecallsPage'))
const NotificationsPage = lazy(() => import('../features/notifications/NotificationsPage'))
const DashboardPage = lazy(() => import('../features/analytics/DashboardPage'))
const TracebackPage = lazy(() => import('../features/analytics/TracebackPage'))
const ProfilePage = lazy(() => import('../features/auth/ProfilePage'))

const PageFallback = <div className="p-6 text-center text-gray-500">Đang tải...</div>

export default function AppRouter() {
  return (
    <Suspense fallback={PageFallback}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route element={<AdminLayout />}>
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/batches" element={<BatchesPage />} />
            <Route path="/batches/:batchId" element={<BatchDetailPage />} />
            <Route path="/batches/:batchId/lineage" element={<LineagePage />} />
            <Route path="/seasons" element={<SeasonsPage />} />
            <Route path="/seasons/:seasonId" element={<SeasonDetailPage />} />
            <Route element={<ProtectedRoute permission="organizations.manage" />}>
              <Route path="/organizations" element={<OrganizationsPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="inspections.read" />}>
              <Route path="/inspections" element={<InspectionsPage />} />
            </Route>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route element={<ProtectedRoute permission="analytics.traceback" />}>
              <Route path="/analytics/traceback/:batchId?" element={<TracebackPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="recalls.manage" />}>
              <Route path="/recalls" element={<RecallsPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="users.manage" />}>
              <Route path="/users" element={<UsersPage />} />
            </Route>
          </Route>
        </Route>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>
        <Route path="/" element={<HomePage />} />
        <Route element={<PublicLayout />}>
          <Route path="/trace/:batchId" element={<PublicTracePage />} />
          <Route path="/trace/:batchId/lineage" element={<LineagePage />} />
          <Route path="/scan" element={<ScanPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
