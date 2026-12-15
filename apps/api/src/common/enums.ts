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
