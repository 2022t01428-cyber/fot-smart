import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AdminGuard } from './components/AdminGuard.tsx';
import { AuthProvider } from './lib/authContext.tsx';
import { CartProvider } from './lib/cartStore.ts';
import { ThemeProvider } from './lib/theme.tsx';

// Student & Public Pages
import LandingPage from './pages/student/LandingPage.tsx';
import LoginPage from './pages/student/LoginPage.tsx';
import OnboardingPage from './pages/student/OnboardingPage.tsx';
import PendingPage from './pages/student/PendingPage.tsx';
import StudentHomePage from './pages/student/StudentHomePage.tsx';
import MenuPage from './pages/student/MenuPage.tsx';
import FoodDetailPage from './pages/student/FoodDetailPage.tsx';
import CartPage from './pages/student/CartPage.tsx';
import CheckoutPage from './pages/student/CheckoutPage.tsx';
import OrdersPage from './pages/student/OrdersPage.tsx';
import OrderDetailPage from './pages/student/OrderDetailPage.tsx';
import NotificationsPage from './pages/student/NotificationsPage.tsx';
import ProfilePage from './pages/student/ProfilePage.tsx';
import MyReviewsPage from './pages/student/MyReviewsPage.tsx';

// Public Queue Display
import QueueDisplayPage from './pages/display/QueueDisplayPage.tsx';

// Staff & Admin Pages
import AdminLoginPage from './pages/admin/AdminLoginPage.tsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.tsx';
import CounterModePage from './pages/admin/CounterModePage.tsx';
import KitchenBoardPage from './pages/admin/KitchenBoardPage.tsx';
import AdminOrdersPage from './pages/admin/AdminOrdersPage.tsx';
import AdminMenuPage from './pages/admin/AdminMenuPage.tsx';
import AdminFoodsPage from './pages/admin/AdminFoodsPage.tsx';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage.tsx';
import AdminSchedulesPage from './pages/admin/AdminSchedulesPage.tsx';
import AdminPreparationPage from './pages/admin/AdminPreparationPage.tsx';
import AdminWastePage from './pages/admin/AdminWastePage.tsx';
import AdminStudentsPage from './pages/admin/AdminStudentsPage.tsx';
import AdminReviewsPage from './pages/admin/AdminReviewsPage.tsx';
import AdminReportsPage from './pages/admin/AdminReportsPage.tsx';
import AdminStaffPage from './pages/admin/AdminStaffPage.tsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.tsx';
import AdminAuditPage from './pages/admin/AdminAuditPage.tsx';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <Routes>
                {/* Public & Student Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/pending" element={<PendingPage />} />
                <Route path="/home" element={<StudentHomePage />} />
                <Route path="/menu" element={<MenuPage />} />
                <Route path="/menu/:menuItemId" element={<FoodDetailPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/orders/:id" element={<OrderDetailPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/reviews" element={<MyReviewsPage />} />

                {/* Public Zero-PII Counter Queue Display */}
                <Route path="/display/:token" element={<QueueDisplayPage />} />

                {/* Staff & Admin Portal */}
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route
                  path="/admin"
                  element={
                    <AdminGuard minRole="STAFF">
                      <AdminDashboardPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/counter"
                  element={
                    <AdminGuard minRole="STAFF">
                      <CounterModePage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/kitchen"
                  element={
                    <AdminGuard minRole="STAFF">
                      <KitchenBoardPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/orders"
                  element={
                    <AdminGuard minRole="STAFF">
                      <AdminOrdersPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/menu"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminMenuPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/foods"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminFoodsPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/categories"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminCategoriesPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/schedules"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminSchedulesPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/preparation"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminPreparationPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/waste"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminWastePage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/students"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminStudentsPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/reviews"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminReviewsPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/reports"
                  element={
                    <AdminGuard minRole="MANAGER">
                      <AdminReportsPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/staff"
                  element={
                    <AdminGuard minRole="SUPER_ADMIN">
                      <AdminStaffPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/settings"
                  element={
                    <AdminGuard minRole="SUPER_ADMIN">
                      <AdminSettingsPage />
                    </AdminGuard>
                  }
                />
                <Route
                  path="/admin/audit"
                  element={
                    <AdminGuard minRole="SUPER_ADMIN">
                      <AdminAuditPage />
                    </AdminGuard>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <Toaster richColors position="top-right" />
            </BrowserRouter>
          </CartProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
