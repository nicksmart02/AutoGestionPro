# AutoGarage Pro v4

**Logiciel de gestion de garage et de flotte de transport** — entrées/sorties de véhicules, paiements et factures, voyages, chauffeurs, camions, dépenses, rapports et export Excel. Application web installable (PWA), fonctionnant hors connexion, en mode **Cloud** (Supabase) ou **Cet appareil** (100 % local).

![Tableau de bord](APPLICATION/img/screenshot-desktop.png)

## Contenu du dossier

| Dossier | Contenu |
|---|---|
| `APPLICATION/` | L'application web (à déployer sur Vercel, *Root Directory* = `APPLICATION`) |
| `supabase/` | Migrations SQL (schéma, sécurité RLS, premier admin) et Edge Functions |
| `VIDEO/` | Vidéo de présentation commentée (`.mp4`), sous-titres (`.srt`), miniature |
| `COMMERCIAL/` | Présentation, proposition commerciale, devis, cahier des charges |
| `CONTRATS/` | Contrat de prestation, contrat de cession de droits, NDA |
| `DONNÉES JURIDIQUES/` | DPA, politique de confidentialité, politique de sécurité |
| `FINANCES/` | Facture, reçu de paiement, échéancier |
| `LIVRAISON/` | Liste des livrables, PV de livraison, PV de recette, PV de remise des accès |
| `MAINTENANCE/` | Contrat de maintenance, garantie, SLA |
| `TECHNIQUE/` | Architecture, documentation technique, documentation API, guide d'installation |
| `UTILISATEUR/` | Manuel utilisateur, manuel administrateur |
| `_ORIGINE/` | Version 3 d'origine (référence, ne pas déployer) |
| `_ARCHIVES/` | Anciens documents remplacés |

> Dépôt GitHub public : seuls `APPLICATION/` et `supabase/` y sont publiés. Les dossiers documentaires (commercial, contrats, juridique, finances, livraison, maintenance, technique, utilisateur), la vidéo et les archives restent en local (voir `.gitignore`).

Dans les documents Word, les champs **surlignés en jaune** (`[Nom du Client]`, `[Raison sociale de l'éditeur]`…) sont à compléter. Les modèles juridiques doivent être relus par un conseil juridique avant signature.

## Essayer en local

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory APPLICATION
```

Ouvrez <http://localhost:8765>, choisissez **Cet appareil** puis **Explorer la démonstration** (compte `admin` / `Demo@2026`, ou `afi`, `yao` pour tester les rôles Gestionnaire et Agent).

## Mettre en production (Cloud)

Résumé — le détail est dans `TECHNIQUE/Guide installation.docx` :

1. **Sauvegardez la base Supabase** existante.
2. Supabase → *SQL Editor* : exécutez `supabase/migrations/001_schema.sql` puis `002_securite.sql` (base neuve : aussi `003_premier_admin.sql`).
3. Déployez les fonctions :
   ```powershell
   supabase link --project-ref <ref>
   supabase secrets set APP_URL=https://autogestion.vercel.app/ BREVO_API_KEY=<clé> BREVO_SENDER_EMAIL=<expéditeur> BREVO_SENDER_NAME="AutoGarage Pro"
   supabase functions deploy send-invitation
   supabase functions deploy accept-invitation --no-verify-jwt
   supabase functions deploy legacy-login --no-verify-jwt
   supabase functions deploy admin-users
   ```
4. Vercel : importez le dépôt, *Root Directory* = `APPLICATION`, framework *Other*.

Les comptes de la v3 sont migrés automatiquement à leur première connexion (même identifiant, même mot de passe).

> ⚠️ Dès l'exécution de `002_securite.sql`, l'ancienne v3 ne peut plus accéder à la base : déployez la v4 dans la foulée.

## Architecture en bref

- JavaScript natif, sans framework ni compilation ; bibliothèques locales figées (`vendor/`).
- `js/store.js` : règles métier et permissions ; `js/backend-cloud.js` / `js/backend-local.js` : accès aux données ; `js/pages/*` : écrans.
- Sécurité : Supabase Auth (bcrypt), RLS par rôle, aucun secret dans le navigateur, échappement HTML systématique, CSP et HSTS (`vercel.json`).

## Licence

Logiciel propriétaire — © 2026 [Raison sociale de l'éditeur]. Tous droits réservés. Voir `LICENSE`.
