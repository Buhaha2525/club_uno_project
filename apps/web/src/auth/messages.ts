export const AUTH_MESSAGES = {
  required: 'Connectez-vous pour continuer.',
  expired: 'Votre session a expiré. Reconnectez-vous.',
  suspended: 'Compte suspendu. Contactez le support.',
  loggedOut: 'Vous êtes déconnecté.',
  forbidden: 'Cette page est réservée aux administrateurs : vous êtes revenu à votre espace.',
};

/** Page d'accueil de chaque rôle après connexion. */
export const HOME_BY_ROLE = { ADMIN: '/admin', VENDEUR: '/vendeur' } as const;
