- **Élevée — Interblocage encore possible.** Les articles de la copie sont verrouillés avant la vente d’origine et ses articles (`SalesServiceImpl.java:3959, 4037, 4537, 4653`). Deux modifications croisées A→B et B→A peuvent s’interbloquer. L’ordre annoncé reste incomplet.
- **Élevée — Préexistant, déjà reproduit.** Inversion compteur/encours entre annulation et clôture ordinaires du même organisme.
- **Faible — Test V2.** `enAttente(2)` compte toutes les transactions bloquées de la base. Une activité concurrente étrangère au scénario peut fausser le résultat.

**RAS** sur les trois appels concernant `flush` / `refresh` : aucune écriture perdue ni refus supplémentaire sans retour arrière identifié. Aucune régression relevée pour les ventes sans caution ni pour la TVA.

Relecture statique uniquement, sans modification ni exécution des tests.