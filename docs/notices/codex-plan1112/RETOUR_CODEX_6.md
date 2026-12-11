# Retour Codex 6 : cloche de l'en-tête (lecture seule) et reconfirmation

| Avis de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| Clic sur la cloche avant la première réponse des compteurs : avoirs à la date du poste ; le clic passait aussi l'attente du menu (moyenne) | Confirmé, reste de la première correction | « Clic avant la première réponse » (première demande retenue) : échoue avant (2026-10-02 .. 2026-11-01), passe après | Corrigé : le panneau lit d'abord la période du serveur ; menu attendu aussi au clic |
| Menu arrivé après 15 s : pas de recalcul immédiat (moyenne) | Exact, cas limite (menu en échec ou plus de 15 s) : rattrapé au passage suivant | — | Suspecté, non corrigé |
| « Choisir les notifications » ouverte sans menu : enregistrement des seules lignes présentes (moyenne) | Préexistant, sans lien avec les écarts entre postes | — | Suivi à part, non corrigé |
| Écran des avoirs ouvert depuis la cloche : période recalculée au clic (faible) | Exact, même période du serveur sauf passage de minuit | — | Remarque |
| Chiffre des avoirs avec les ventes annulées, liste sans (moyenne, préexistant) | Confirmé : la liste exclut `b_IS_CANCEL` depuis le 22/11, le compteur non | « Vente en avoir annulée » : 0 -> 1 avant (liste 0), inchangé après | Corrigé dans `NotificationsCentreServiceImpl.avoirs` |
| Période calculée deux fois (passage de minuit) (faible) | Exact, une requête à minuit pile | — | Remarque |
| Limites du test (total global, pas de comparaison chiffre / liste) | Juste | Ajouté : chiffre des avoirs = total de la liste ; vrai total au lieu de « 99+ » | Fait |
