/* ==========================================================================
   AutoGarage Pro — Configuration
   --------------------------------------------------------------------------
   mode :
     'cloud'  → données partagées dans Supabase (multi-postes, multi-utilisateurs)
     'local'  → données enregistrées sur l'appareil (hors ligne, mono-poste / démo)
     'ask'    → l'utilisateur choisit sur l'écran de connexion (par défaut)
   La clé "anon" Supabase est publique par conception : la sécurité est assurée
   par les règles RLS du fichier supabase/migrations/002_securite.sql.
   ========================================================================== */
window.AGP_CONFIG = {
  appName: 'AutoGarage Pro',
  version: '4.0.0',
  releaseDate: '2026-12-02',
  mode: 'ask',
  supabaseUrl: 'https://yilxxxosdnusrsfvpxfq.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlpbHh4eG9zZG51c3JzZnZweGZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3NTY5MDAsImV4cCI6MjA4ODMzMjkwMH0.Re37rvmguYcFML2rlXhCbNgnF1o2rLKq1RMkEUShDsA',
  supportEmail: 'support@autogarage-pro.app',
  defaultCurrency: 'FCFA',
};
