# Orion
1. PC serveur : lancer `server\start.bat`, lier Tailscale. Il affiche ORION_URL et ORION_KEY (clé gardée dans `server\cle.txt`).
2. GitHub : envoyer tout le contenu, puis Settings > Secrets and variables > Actions > New repository secret.
3. Créer `ORION_URL`. Pour `ORION_KEY`, voir ci-dessous.
4. Actions > Construire l'installateur > Run workflow. L'installateur est dans Releases.

## Clé : deux choix
- **Privé (conseillé)** : ne pas créer `ORION_KEY`. L'application demande la clé une fois.
- **Automatique** : créer `ORION_KEY`. Elle est intégrée à l'exe : toute personne qui le télécharge peut l'extraire.
Changer de clé : supprimer `server\cle.txt` et relancer start.bat.
