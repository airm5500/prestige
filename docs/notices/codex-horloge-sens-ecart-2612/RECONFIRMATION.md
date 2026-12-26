# Reconfirmation des points de Codex : sens de l'écart de l'horloge (26/12)

Codex a relu en lecture seule ; il n'a rejoué aucun test. Correction elle-même : aucun point.

| Point | Reconfirmation | Suite |
|---|---|---|
| 1. Régularisation ouverte avant la mise à jour : délai décalé de deux fois l'écart | Exact, une seule fois, et seulement si une régularisation est ouverte pendant la mise à jour | Pas de code : la fermer avant de déployer |
| 2. Heure enregistrée fausse si l'on redémarre sans Internet | Exact, préexistant ; la première mesure d'Internet la corrige | Pas de code |
| 3. Signal d'une vente en saisie daté par l'ancienne heure | Exact, seulement pour une vente ouverte pendant l'arrêt de Payara | Pas de code |
| 4. Mesure gardée 4 min après une remise à l'heure | Exact, préexistant, même amplitude ; l'heure retenue est alors en avance et non plus en retard | Signalé, non corrigé ici |
| 5. Nettoyage de l'e2e trop large | Exact | Corrigé : traces du compte de test et blocages simulés seulement, paramètres d'essai rendus, écritures dans le `try` |
| 6. Heure simulée laissée dans `horloge_repere` | Exact (jusqu'au passage suivant de la veille) | Corrigé : heure d'Internet réécrite à la fin |
| 7. Seuil de preuve de 15 s mal décrit | Exact | En-tête corrigé |
| 8. Tolérance de 1 min dans `test-horloge-blocage-2411` | Exact pour un écart inférieur à 30 s environ | Gardée : le nouveau test compare à 2 s près |
| 9. Mesure ancienne et transition non testées | Exact | Suit les points 1 à 4, non modifiés |
