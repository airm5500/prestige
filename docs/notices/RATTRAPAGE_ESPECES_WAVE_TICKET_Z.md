# Rattraper les espèces en trop au ticket Z

Script : `outils/officine/rectifier-especes-wave-ticket-z.sql`

## Ce qui est faux, et ce qui ne l'est pas
- **Faux** : le ticket Z des anciennes journées touchées, quand on le réédite. Des ventes payées par Wave y sont comptées en
  espèces.
- **Justes** : les clôtures de caisse, la balance, le chiffre d'affaires, le stock et les parts des organismes.

## Mode d'emploi, sur le serveur, officine fermée
1. Vérifier que Prestige est en version du 12/12/2026 ou plus récente.
2. Lancer le script tel quel : il montre les ventes et n'écrit rien. Comparer la liste avec celle attendue.
3. Sauvegarder la base.
4. Mettre `@APPLIQUER` à 1 en haut du script, puis le relancer. Il doit afficher « TERMINE » et autant de ventes corrigées
   que de ventes trouvées.
5. Redémarrer Prestige, puis rééditer le ticket Z d'une journée touchée : ses espèces doivent être celles de la balance.

## Sécurités
- Ne change que le mode de paiement du mouvement et de l'en-tête du règlement. Aucun montant, aucune date, aucun stock.
- Laisse de côté les ventes annulées, celles payées en plusieurs règlements, et celles avec un reste à payer.
- Garde l'état d'avant dans `zz_mode_mouvement_caisse`. Le retour en arrière est à la fin du script.
- Relancé, il ne change plus rien.
