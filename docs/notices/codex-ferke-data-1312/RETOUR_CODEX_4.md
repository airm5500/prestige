Relecture du commit `d371c2191` à partir de `RETOUR_CODEX_3.md`. `git diff HEAD` était vide et les deux fichiers non suivis étaient des CSV d’inventaire et de TVA. Aucun fichier modifié, aucun build ni test lancé.

### 1. Règlement du carnet de dépôt

| Vérification | Verdict et gravité |
|---|---|
| Montant changé pendant le GET | **Tenu si le GET répond, partiel si le GET échoue · faible.** Le retour HTTP déclenche un nouveau contrôle si le montant normalisé a changé. En cas d’échec réseau ou de délai dépassé, le bouton peut d’abord afficher l’ancien montant. Le clic suivant relance alors le contrôle du montant actuel sans envoyer de PUT. `GestionCarnetDepotCtr.js:872–898, 903–917`. |
| GET en échec ou réponse `success:false` | **Tenu · anomalie élevée corrigée.** À montant identique, les deux chemins demandent une confirmation explicite. L’envoi automatique exige `success === true` et un montant jugé habituel. `GestionCarnetDepotCtr.js:884–898, 903–917`. |
| Modification du montant pendant la confirmation | **Tenu immédiatement, avec un défaut résiduel · faible.** Le changement de montant normalisé masque l’avis, efface l’action et restaure le bouton. La minuterie précédente reste toutefois active. Si l’utilisateur arme une seconde confirmation avant la fin du premier délai, l’ancienne minuterie peut fermer la nouvelle confirmation trop tôt. Elle ne déclenche aucune écriture. `GestionCarnetDepotCtr.js:1078–1088`, `correctifs-affichage.js:3046–3058, 3074–3091`. |

### 2. Cautions

| Vérification | Verdict et gravité |
|---|---|
| `addCaution` avec un montant nul ou négatif | **Tenu pour les écritures · anomalie élevée corrigée.** Le refus précède le mouvement de caisse et toute modification de la caution ou de l’historique. La recherche du tiers payant et la lecture de sa caution précèdent encore le contrôle du montant. `CautionTiersPayantServiceImpl.java:67–91`. |
| `supprimerCaution` après un refus de caisse | **Tenu pour une caution positive · anomalie élevée corrigée.** La sortie est demandée avant `em.remove` et un refus est renvoyé immédiatement, y compris lorsque la caisse est fermée. Un solde nul ou négatif passe directement à la suppression. Cette branche compte si la base contient encore des cautions négatives issues du chemin signalé dans la relecture précédente. `CautionTiersPayantServiceImpl.java:182–200, 391–402`, `CaisseServiceImpl.java:808–814`. |

### 3. Points laissés ouverts

| Point | Verdict et gravité |
|---|---|
| Anti-doublon de 15 secondes | **Tenu pour l’intégrité des écritures · moyenne pour le blocage.** La comparaison par valeur absolue peut refuser un retrait après un versement du même montant, ou une opération sur une autre caution. Le refus intervient avant la création du mouvement et les appels de caution le propagent avant de modifier la caution. `CaisseServiceImpl.java:860–879`, `CautionTiersPayantServiceImpl.java:79–89, 108–126, 192–199`. |
| Avis visible après expiration | **Tenu pour l’intégrité des écritures · faible pour l’affichage.** L’expiration restaure le bouton sans masquer l’avis. Elle efface l’état armé, donc le clic suivant repasse par le GET au lieu d’exécuter l’ancienne confirmation. `correctifs-affichage.js:3056–3058, 3074–3088`, `GestionCarnetDepotCtr.js:973–985`. |
| Montant avec espaces transmis brut | **Cohérence non garantie de bout en bout · moyenne.** Pour `225 000`, le GET contrôle `225000` et le PUT transmet la chaîne saisie à un champ `Integer`. Je n’ai trouvé aucun chemin qui transforme cet espace interne en un autre montant entier. Le format peut être rejeté à la désérialisation. Plus largement, une saisie décimale est arrondie pour le GET et transmise brute au PUT, donc l’égalité entre montant contrôlé et montant enregistré dépend de la désérialisation. `GestionCarnetDepotCtr.js:837–843, 857–862, 979–985, 1063–1071`, `ReglementCarnetDTO.java:28, 103–108`, `ReglementServiceImpl.java:533–543`. |
| Ticket Z et balance PDF | **Calcul cohérent en lecture, restitution non vérifiée · moyenne.** Le retrait est enregistré en négatif comme `DEBIT/SORTIE`. Le Z avec mouvements l’ajoute avec son signe au total espèces, tandis que les ventes sont sélectionnées séparément. La balance PDF regroupe le retrait par type caution et ajoute le net des cautions une fois au total espèces. Un versement de 10 000 F suivi d’un retrait de 2 000 F doit donc contribuer pour 8 000 F au total espèces sur ce périmètre. `CaisseServiceImpl.java:875–889`, `GenerateTicketServiceImpl.java:3616–3639, 4050–4059, 4251–4253`, `Balance.java:224–236, 414–420`. |

Le nettoyage du scénario de caution signalé dans `RETOUR_CODEX_3.md` reste **partiellement corrigé · moyenne**. Le filtre inclut désormais les montants du scénario, mais une opération concurrente du même utilisateur et de même montant peut encore être supprimée avec sa transaction et sa notification. `test-caution-signe-moins-1312.js:26–35`.