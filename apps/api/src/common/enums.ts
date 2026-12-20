export enum Role {
  VENDEUR = 'VENDEUR',
  ADMIN = 'ADMIN',
}

export enum UserStatut {
  /** Compte créé, numéro pas encore vérifié par SMS (US-02) */
  EN_ATTENTE_OTP = 'EN_ATTENTE_OTP',
  ACTIF = 'ACTIF',
  SUSPENDU = 'SUSPENDU',
}

/** Cycle de vie d'une annonce (diagramme d'états du dossier de conception). */
export enum AnnonceStatut {
  /** Créée ou modifiée, attend la modération (US-09, US-20) */
  EN_ATTENTE = 'EN_ATTENTE',
  /** Validée par un admin, visible au catalogue */
  ACTIVE = 'ACTIVE',
  VENDUE = 'VENDUE',
  ARCHIVEE = 'ARCHIVEE',
  /** Refusée avec un motif ; le vendeur la corrige et elle repasse EN_ATTENTE */
  REJETEE = 'REJETEE',
}

/** État du produit (mêmes valeurs que le formulaire de dépôt, US-05). */
export enum EtatProduit {
  NEUF = 'NEUF',
  TRES_BON_ETAT = 'TRES_BON_ETAT',
  BON_ETAT = 'BON_ETAT',
  FONCTIONNEL = 'FONCTIONNEL',
  POUR_PIECES = 'POUR_PIECES',
}

/** Actions journalisées dans admin_logs (US-23). Ajouter une valeur = nouvelle migration. */
export enum AdminAction {
  ANNONCE_VALIDEE = 'ANNONCE_VALIDEE',
  ANNONCE_REJETEE = 'ANNONCE_REJETEE',
  ANNONCE_SUPPRIMEE = 'ANNONCE_SUPPRIMEE',
  VENDEUR_SUSPENDU = 'VENDEUR_SUSPENDU',
  VENDEUR_REACTIVE = 'VENDEUR_REACTIVE',
  VENDEUR_SUPPRIME = 'VENDEUR_SUPPRIME',
  CATEGORIE_CREEE = 'CATEGORIE_CREEE',
  CATEGORIE_MODIFIEE = 'CATEGORIE_MODIFIEE',
}

export enum AdminEntite {
  ANNONCE = 'ANNONCE',
  VENDEUR = 'VENDEUR',
  CATEGORIE = 'CATEGORIE',
}
