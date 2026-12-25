# Prestige : installation du lot 14 (25/12/2026)

**État : campagne 49 terminée le 25/12 : 127 tests joués, 12 échecs déjà connus, aucun nouveau. Fusionné sur integration.**

Fichier : `D:\projet\p3\wars-session-principale\prestige-officine-2026-12-25-lot14.war`

## Ce qui change
1. Ventes différées : plus de dette de −1 F due à l'arrondi.
2. Ventes dépôt : une icône imprime la liste chiffrée des produits de la vente.
3. Clients à la vente : une assurance retirée puis remise est de nouveau enregistrée. Elle garde sa consommation et reste
   bloquée si son plafond est atteint.
4. Ticket FNE des ventes au comptant, **inactif par défaut** :
   - envoi sur le compte Production ou Test choisi dans « Paramètres FNE » ;
   - un ticket de Test porte « sans valeur fiscale » ;
   - une vente annulée reçoit son avoir, sa vente liée aussi ;
   - échecs, relances et avoirs dans le menu « Suivi des tickets RNE ».
5. Récap TVA : la note du bas n'est plus cachée par la pastille « gels / lentes ».

## Ordre d'installation
1. Sauvegarder la base et garder le WAR actuel.
2. Depuis une version d'avant le lot 13 : suivre aussi la notice du lot 13 (fichiers `REPORTS`, WhatsApp Web).
   Depuis le lot 13 : aucun fichier à copier.
3. Déployer le WAR. Les migrations V9.0.1 et V9.0.7 passent toutes seules au démarrage.

## Ticket FNE : avant de l'activer
- Laisser `KEY_RNE_TICKET` à 0 tant que le compte FNE n'a pas été essayé en mode Test.
- Si la réponse de la FNE se perd (coupure réseau), une relance peut certifier deux fois le même ticket : vérifier sur le
  portail FNE avant de relancer.
- Sur une vente différée, le ticket certifie le montant dû par le client, pas la somme encaissée.
- Une vente certifiée ne peut avoir d'avoir automatique que si la FNE a rendu les identifiants de ses lignes.
