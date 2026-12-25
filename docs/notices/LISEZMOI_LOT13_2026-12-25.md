# Prestige : installation du lot 13 (25/12/2026)

**État : campagne 48 terminée le 25/12 : 118 tests joués, 12 échecs déjà connus, aucun nouveau.**

Fichier : `D:\projet\p3\wars-session-principale\prestige-officine-2026-12-25-lot13.war`

## Ce qui change
1. Cautions : déductible ou à titre d'information, filtre dans la liste, trois défauts de calcul corrigés.
2. Liste réserve : mini et maxi fixes, au choix avec le calcul par VMJ.
3. Fiche article : stocks RAY et RES toujours affichés, filtre par action dans l'historique.
4. Grossistes : création et modification sans JSP.
5. Contrôle des achats : colonnes d'action sans en-tête.
6. Menu Aide : plus de gel compté à l'ouverture.
7. Centre de support : le message part avec les réglages mail de `dicisms.properties`.
8. Statistiques TVA : récapitulatif annuel, deux présentations, à l'écran et imprimées.
9. WhatsApp Web : état « En attente », envois de nouveau acceptés, reconnexion immédiate après le scan.

## Ordre d'installation
1. Sauvegarder la base et garder le WAR actuel.
2. Copier dans le dossier `REPORTS` de la pharmacie : `cautions_liste.jrxml`, `recap_tva_annuel.jrxml`,
   `recap_tva_taux.jrxml` (ils sont dans le WAR, sous `WEB-INF\classes\reports`).
3. Déployer le WAR. Les migrations V9.0.5 et V9.0.6 passent toutes seules au démarrage.
4. Si la pharmacie utilise WhatsApp Web : mettre à jour le service le même jour (ci-dessous).

## Service WhatsApp Web (seulement si utilisé)
- Node 20 ou plus récent.
- Copier le nouveau dossier `outils\whatsapp-web` à côté de l'ancien, y lancer `npm ci --ignore-scripts`.
- Lancer en administrateur `service-windows\mettre-a-jour-service.ps1`. Il garde le compte, la file et les règles,
  et revient seul à l'ancienne version si le service ne répond pas.

## À savoir
- Support : si le paramètre `SUPPORT_EMAIL` est vide, une demande envoie un vrai mail. Mettre `AUCUN` pour couper.
- Récap TVA : la somme des 12 mois peut différer de 4 à 5 F par taux du calcul annuel (arrondis) ; le TTC est identique.
