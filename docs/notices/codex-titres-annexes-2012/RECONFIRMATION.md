# Reconfirmation des points de Codex : titres « tout compris » des éditions annexes (20/12)

**Avis de Codex sur le code de production : favorable** (relecture statique).
- Le suffixe n'apparaît que si `sansCoches` vaut false.
- Un appel sans le paramètre, et le carnet (BALANCE_CARNET), gardent le titre d'avant.
- Aucun lecteur ne compare ces titres à l'identique.

Codex n'a pas pu rejouer le parcours e2e : sa session est en lecture seule, et le verrou du domaine comme les PDF
intermédiaires doivent être écrits. Il a relu le journal.

| Point de Codex | Reconfirmation (code relu) | Test | Suite |
|---|---|---|---|
| D1 : deux PDF non vérifiés laissent un bilan « OK » | confirmé, défaut du nouveau test | sortie « INCOMPLET (2 non vérifiés) », code 3 | **corrigé** |
| D2 : titres cherchés par morceau, un titre faux passe | confirmé (titres injectés par Codex acceptés) | titres comparés en entier, espaces normalisés ; les deux titres faux de Codex sont refusés (vérifié sous Node) | **corrigé** |
| D3 : adresse relevée non rapprochée du bouton | confirmé, faiblesse du test (aucune confusion dans le journal) | chaque bouton doit donner SON adresse (`analyse/pdf`, `analyse/excel`, `analyse/modes/excel`, `panier/pdf`, `panier/excel`) et son format | **corrigé** |
| D4 : `mode=BALANCE` accepte aussi `BALANCE_CARNET` | confirmé | paramètre `mode` lu et comparé exactement à `BALANCE` | **corrigé** |
| Ergonomie de « Évolution du CA tout compris » à 1280 × 600 | fenêtre de 1 100 px, titre court : pas de défaut suspecté | non rejoué visuellement | sans suite |

Rejeu après durcissement (domain11, capitale) : `test-annexes-durci.log`, 50/50 INCOMPLET (2 PDF de servlet 404 sur ce
domaine, environnement déjà connu). Aucune correction du code de production n'a été nécessaire.
