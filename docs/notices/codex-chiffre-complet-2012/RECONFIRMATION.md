# Reconfirmation des points de Codex (20/12)

| Point de Codex | Reconfirmation (code relu) | Suite |
|---|---|---|
| Balance « para » (`CaisseServiceImpl.balanceFormatPara`, montant − montantAcc) sensible au prélèvement | Exact, préexistant ; produits hors CA, hors du périmètre fixé (autre branche) | Signalé, non corrigé |
| `MyBean` / `caisseManagement` (JSP) lisent `int_ACCOUNT` / `int_PRICE_OTHER` | Exact, préexistant ; règle : pas de nouveau travail sur les JSP | Signalé |
| `FlagService.upadte` ne restitue pas l'original (`int_ACCOUNT = int_PRICE`, `montantAcc = 0`) | Exact, préexistant | Signalé, question posée |
| Opérations ultérieures / exports reprenant les valeurs écrasées | Exact, préexistant, pas un chiffre d'état | Signalé |
| Test : nettoyage sauté si la réponse du prélèvement se perd | Exact | Corrigé : marqueur posé avant le clic |
| Test : bilan global (sommes) | Exact | Corrigé : bilan ligne par ligne (141 / 141), empreinte des prix |
| Test : cellule Excel non ciblée | Exact | Corrigé : colonne « C.A.NET », ligne du jour |
| Test : écran non relu (réponse seule) | Exact | Corrigé : TTC et espèces lus dans l'écran rendu |
| Test : réponses d'erreur identiques acceptées | Partiel | Corrigé : Ticket Z et activité doivent être du JSON |
| Cache d'états | Faux positif : session neuve pour chaque lecture, et l'ancien code montre bien la baisse (17/30) | Rien |
| Régression KEY_TAKE_INTO_ACCOUNT = 1 sans prélèvement, sources « signale » | Faux positifs (Codex) | Rien |

Résultat : test d'écran 34/34 sur la correction ; 17/30 sur l'ancien code avant renforcement (13 chiffres réduits de 457 620 F).
