# Retour Codex 7 : cloche, contre-vérification de b2b3f3506 puis de 97ae3c16b (lecture seule) et reconfirmation

| Avis de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| Ouverture à froid bloquée tant que les compteurs ne répondent pas (moyenne, introduit) | Confirmé : 30 s (délai Ajax) | « Compteurs sans réponse » : échoue sur b2b3f3506 (30 346 ms), passe après | Corrigé : 3 s au plus, puis date du poste en repli |
| Ancien oracle du test de performance : compte les avoirs annulés | Exact | test-tableau-bord-balance-appaul | Oracle aligné (b_IS_CANCEL = FALSE) |
| Test : demande du poste lent lue trop tôt ; `periodeServeur` absent sur l'ancien code ; identifiant fixe de la vente d'essai | Exact | — | Test corrigé (attente de la demande, garde, identifiant horodaté) |
| Double clic avant l'affichage : réouverture possible | Préexistant (bascule historique) | — | Remarque, non corrigé |
| Menu en échec ou plus de 15 s ; « Choisir les notifications » sans menu | Préexistant ou cas limite | — | Remarque, non corrigé |
| Réponse tardive des compteurs : listes du cache vidées pendant que le panneau est ouvert (moyenne) | Le cycle de 60 s le faisait déjà avant ; la correction ajoute une occurrence possible dans les 30 s suivant l'ouverture | — | Suspecté, non corrigé (aucun test ne le prouve) |
| Période calculée deux fois (minuit) ; vente sans caissier joignable (préexistant) | Exact, cas limite | — | Remarque |

Résultats :
- seul, test-cloche-postes-1112 passe 11/11 ;
- test-cloche passe 18/18, test-frequence-panier-cloche 11/11, test-lot-i 18/18.
Un échec du bilan obtenu dans une série n'a pas été reproduit seul.
