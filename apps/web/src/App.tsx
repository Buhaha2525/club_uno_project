import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { DepotPage } from './pages/DepotPage';
import { LoginPage } from './pages/LoginPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { RegisterPage } from './pages/RegisterPage';
import { SpacePage } from './pages/SpacePage';
import { VerifyOtpPage } from './pages/VerifyOtpPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<PlaceholderPage titre="Catalogue" carte="US-10" />} />
        <Route path="/deposer" element={<DepotPage />} />
        <Route path="/inscription" element={<RegisterPage />} />
        <Route path="/verification" element={<VerifyOtpPage />} />
        <Route path="/connexion" element={<LoginPage />} />
        <Route
          path="/vendeur/*"
          element={
            <RequireAuth>
              <SpacePage titre="Espace vendeur" carte="US-17" />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/*"
          element={
            <RequireAuth role="ADMIN">
              <SpacePage titre="Back-office" carte="US-24" />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
