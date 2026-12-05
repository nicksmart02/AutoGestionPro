# Journal des versions — AutoGarage Pro

## 4.0.0 — 2 décembre 2026

Refonte complète de l'application et préparation à la commercialisation.

### Sécurité
- Authentification déléguée à **Supabase Auth** (bcrypt, JWT) ; fin de l'authentification côté navigateur.
- **Row Level Security** sur toutes les tables, droits par rôle (Administrateur / Gestionnaire / Agent) appliqués par la base.
- Les hachages de mots de passe ne sont plus lisibles par l'application ; migration transparente des comptes v3 (`legacy-login`) et effacement des anciens hachages SHA-256.
- Opérations sensibles (invitations, réinitialisation de mot de passe, suppression de compte) déplacées dans des Edge Functions.
- Compte administrateur principal protégé ; impossible de modifier son propre rôle.
- Suppression de `eval`, échappement HTML systématique (XSS), plus aucune concaténation dans les filtres de requêtes.
- En-têtes HTTP : CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy.
- Bibliothèques hébergées localement et figées en version.

### Corrections
- Le statut « Payé » n'est plus attribué sans encaissement ; distinction montant facturé / montant encaissé ; paiements partiels.
- Chiffre d'affaires calculé sur les sommes réellement encaissées.
- Dates calculées en heure locale (fin du décalage d'un jour le soir).
- Devise et format de date des paramètres appliqués partout.
- Le journal n'est plus effacé avec le véhicule.
- `ReferenceError` dans le flux d'invitation corrigé ; lien d'invitation toujours fourni si l'email échoue.
- Disponibilité des chauffeurs et camions synchronisée avec les voyages ; contrôles de conflit.
- Numérotation séquentielle sans doublon des factures (FAC-AAAA-NNNN) et voyages (VOY-AAAA-NNNN).
- Refus des plaques en double au garage ; confirmation en cas de trop-perçu.

### Nouveautés
- Nouvelle identité visuelle (logo, icônes, palette), nouvelle interface responsive, mode sombre.
- Navigation mobile (barre inférieure, tiroir, fenêtres en feuille), bouton d'action flottant.
- Mode **Cet appareil** (sans serveur) avec démonstration pré-remplie, sauvegarde et restauration.
- Contrôle de sortie (check-list), facture imprimable, encaissements successifs.
- Rapports : périodes, résultat net, créances, meilleurs clients, rentabilité par camion, journal de trésorerie, impression.
- Alertes : entretiens de camions, permis expirés, factures impayées.
- PWA : fonctionnement hors ligne, installation, notification des mises à jour.
- Documentation complète, modèles commerciaux, contractuels et juridiques, vidéo de présentation.

## 3.x — version d'origine
Application monofichier (`_ORIGINE/index.html`) : gestion des véhicules, voyages, dépenses, utilisateurs et invitations par email.
