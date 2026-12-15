import { DataSource } from 'typeorm';
import { CATEGORIES_V1 } from '../../modules/categories/categories.data';

export interface CategoriesSeedResult {
  creees: number;
  misesAJour: number;
}

/**
 * Crée les 9 catégories V1, ou les remet à jour (nom, icône, ordre) si elles existent déjà.
 * Idempotent : la clé est le slug. Le statut `actif` choisi par un admin n'est jamais écrasé.
 */
export async function seedCategories(ds: DataSource): Promise<CategoriesSeedResult> {
  return ds.transaction(async (m) => {
    let creees = 0;
    for (const [i, c] of CATEGORIES_V1.entries()) {
      const [row] = await m.query(
        `INSERT INTO categories (nom, slug, icone, ordre)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (slug) DO UPDATE
           SET nom = EXCLUDED.nom, icone = EXCLUDED.icone, ordre = EXCLUDED.ordre, updated_at = now()
         RETURNING (xmax = 0) AS inseree`,
        [c.nom, c.slug, c.icone, i + 1],
      );
      if (row.inseree) creees++;
    }
    return { creees, misesAJour: CATEGORIES_V1.length - creees };
  });
}
