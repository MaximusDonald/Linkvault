# LinkVault

Bibliothèque personnelle de liens construite avec Vite, JavaScript et Supabase.

## Fonctionnalités
- Authentification par e-mail et mot de passe
- Stockage cloud PostgreSQL avec politiques Row Level Security
- Ajout, modification, suppression et favoris
- Catégories et tags
- Recherche plein texte côté client, filtres et tris
- Export JSON de la bibliothèque
- Thème clair/sombre, interface responsive

## Mise en route
1. Créer un projet Supabase.
2. Dans Supabase → SQL Editor, exécuter `supabase/schema.sql`.
3. Copier `.env.example` vers `.env` et renseigner l'URL du projet et la clé anon/publishable.
4. Installer et lancer :
   ```bash
   npm install
   npm run dev
   ```
5. Vérifier avec `npm test` puis compiler avec `npm run build`.

## Déploiement Vercel
Importer le dépôt GitHub dans Vercel, choisir le framework Vite et définir `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans les variables d'environnement Production, Preview et Development.

## Sécurité
La clé publique Supabase (anon/publishable) est prévue pour le navigateur. Ne jamais exposer une clé `service_role`. L'accès aux lignes est limité par les politiques RLS et `auth.uid()`.
