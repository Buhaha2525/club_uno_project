import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';

export interface Categorie {
  id: string;
  nom: string;
  slug: string;
  icone: string;
  ordre: number;
}

/** Catégories actives (GET /categories, US-04). */
export function useCategories() {
  const [list, setList] = useState<Categorie[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api<Categorie[]>('/categories')
      .then(setList)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Impossible de charger les catégories.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  return { list, error, loading, reload: load };
}
