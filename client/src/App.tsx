import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/Auth';
import { ToastProvider } from './context/Toast';
import { Layout } from './layouts/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { ResourcePage } from './pages/ResourcePage';
import { RecordDetail } from './pages/RecordDetail';
import { UsersPage } from './pages/Users';
import { Account } from './pages/Account';
import { AuditPage } from './pages/Audit';
import { SettingsPage } from './pages/Settings';
import { SearchPage } from './pages/Search';
import { Skeleton } from './components/UI';
import { ChatPage } from './pages/Chat';
import { MemberInfo } from './pages/MemberInfo';
import { MemberDirectory } from './pages/MemberDirectory';
import { MessengerProvider } from './context/Messenger';
import { WeeklyContributions } from './pages/WeeklyContributions';
import { PersonalSanctionsProvider } from './context/PersonalSanctions';
import { InventoryPage } from './pages/Inventory';
import { SanctionCatalog } from './pages/SanctionCatalog';
function Application() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <main className="boot-screen">
        <span className="eyebrow">OUROBOROS · ZUGANG WIRD GEPRÜFT</span>
        <Skeleton />
      </main>
    );
  if (!user) return <Login />;
  if (user.mustChangePassword) return <Account forced />;
  return (
    <MessengerProvider>
      <PersonalSanctionsProvider>
      <a className="skip-link" href="#main-content">
        Zum Inhalt springen
      </a>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="messages/:channel?" element={<ChatPage />} />
          <Route path="member-info/members" element={<MemberDirectory />} />
          <Route path="member-info/:section?/:id?" element={<MemberInfo />} />
          <Route path="warden" element={<Dashboard area="warden" />} />
          <Route path="money" element={<Dashboard area="money" />} />
          <Route path="contributions" element={<WeeklyContributions />} />
          <Route path="sanction-catalog" element={<SanctionCatalog administration />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="inventory/:id" element={<InventoryPage />} />
          <Route path="leadership" element={<Dashboard area="leadership" />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="users/:id" element={<UsersPage />} />
          <Route path="account" element={<Account />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="search" element={<SearchPage key={location.search} />} />
          <Route path=":resource" element={<ResourcePage key={location.pathname} />} />
          <Route path=":resource/:id" element={<RecordDetail key={location.pathname} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </PersonalSanctionsProvider>
    </MessengerProvider>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Application />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
