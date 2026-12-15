import { Navigate, Route, Routes } from 'react-router-dom';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { RegisterPage } from './pages/RegisterPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<PlaceholderPage titre="Catalogue" carte="US-10" />} />
      <Route path="/inscription" element={<RegisterPage />} />
      <Route path="/verification" element={<PlaceholderPage titre="Vérification du numéro" carte="US-02" />} />
      <Route path="/connexion" element={<PlaceholderPage titre="Connexion" carte="US-03" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
