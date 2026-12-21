import { lazy, ReactNode, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { CataloguePage } from './pages/CataloguePage';

// L'accueil (catalogue) est dans le paquet principal ; les autres écrans se chargent à la demande :
// premier affichage plus rapide en 3G/4G (US-10).
const DepotPage = lazy(() => import('./pages/DepotPage').then((m) => ({ default: m.DepotPage })));
const FichePage = lazy(() => import('./pages/FichePage').then((m) => ({ default: m.FichePage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const PublishPage = lazy(() => import('./pages/PublishPage').then((m) => ({ default: m.PublishPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const SpacePage = lazy(() => import('./pages/SpacePage').then((m) => ({ default: m.SpacePage })));
const VendeurPage = lazy(() => import('./pages/VendeurPage').then((m) => ({ default: m.VendeurPage })));
const VerifyOtpPage = lazy(() => import('./pages/VerifyOtpPage').then((m) => ({ default: m.VerifyOtpPage })));

const Loading = () => (
  <p className="page hint" role="status">
    Chargement…
  </p>
);
const L = ({ children }: { children: ReactNode }) => <Suspense fallback={<Loading />}>{children}</Suspense>;

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<CataloguePage />} />
        <Route
          path="/annonce/:ref"
          element={
            <L>
              <FichePage />
            </L>
          }
        />
        <Route
          path="/deposer"
          element={
            <L>
              <DepotPage />
            </L>
          }
        />
        <Route
          path="/inscription"
          element={
            <L>
              <RegisterPage />
            </L>
          }
        />
        <Route
          path="/verification"
          element={
            <L>
              <VerifyOtpPage />
            </L>
          }
        />
        <Route
          path="/connexion"
          element={
            <L>
              <LoginPage />
            </L>
          }
        />
        <Route
          path="/publication"
          element={
            <RequireAuth>
              <L>
                <PublishPage />
              </L>
            </RequireAuth>
          }
        />
        <Route
          path="/modifier/:id"
          element={
            <RequireAuth>
              <L>
                <DepotPage key="modifier" />
              </L>
            </RequireAuth>
          }
        />
        <Route
          path="/vendeur/*"
          element={
            <RequireAuth>
              <L>
                <VendeurPage />
              </L>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/*"
          element={
            <RequireAuth role="ADMIN">
              <L>
                <SpacePage titre="Back-office" carte="US-24" />
              </L>
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
