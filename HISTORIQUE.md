# Historique du projet AutoGarage Pro

## Version 3 (conversation d'origine sur claude.ai)
- Création d'**AutoGarage Pro** : application monofichier (`index.html`, ~235 Ko) avec Supabase, export Excel (SheetJS), icônes Lucide, PWA (manifest, service worker, icônes).
- Fonctions : véhicules (entrée, statuts, sortie, paiement), voyages, chauffeurs, camions, dépenses et catégories, rapports, utilisateurs avec rôles, invitations par email.
- Déploiement : dépôt GitHub public `AutoGestionPro`, hébergement Vercel (`autogestion.vercel.app`), vérification Google Search Console.
- Envoi des invitations : Edge Function Supabase `send-invitation` via Brevo ; problème rencontré « Unrecognised IP address » (restriction d'IP Brevo).
- Copie de référence : dossier `_ORIGINE/`.

## Version 4 (ce dossier)
Audit puis réécriture complète — voir `CHANGELOG.md` :
- failles critiques corrigées (authentification côté client, base ouverte via la clé publique, hachages exposés, XSS, injection de filtres, `eval`) ;
- erreurs de calcul corrigées (statut payé, chiffre d'affaires, dates UTC) ;
- nouvelle interface, nouveau logo, mode sombre, mobile, mode hors serveur ;
- migrations SQL + Edge Functions sécurisées, migration automatique des comptes v3 ;
- tests automatisés de bout en bout (Playwright / Edge) sans erreur ;
- dossier commercial, contractuel, juridique, financier, livraison, maintenance, technique et utilisateur complété ;
- vidéo de présentation commentée.

## Points d'attention (sécurité)
- La conversation d'origine partagée publiquement contenait un **mot de passe d'application Gmail** : il doit être **révoqué** (compte Google → Sécurité → Mots de passe des applications). Il n'est reproduit nulle part dans ce dossier.
- Tant que `002_securite.sql` n'est pas exécuté, la base de production v3 reste lisible et modifiable par toute personne disposant de la clé publique (présente dans le code de la v3 en ligne).
- Si l'email Brevo échoue avec « Unrecognised IP address », désactiver la restriction d'IP dans Brevo (Paramètres → Sécurité).
