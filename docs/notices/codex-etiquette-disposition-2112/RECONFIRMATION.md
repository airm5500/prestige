# Reconfirmation des points de Codex (21/12)

| Point | Avis Codex | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 1 Sans disposition | confirmé inchangé | oui (lecture + tests) | unitaire `sansDispositionLeDessinDOrigineEstIdentiqueOctetParOctet`, e2e A (texte et positions = référence ancien code) | aucune |
| 2 QR / DataMatrix / étendus | inchangés | oui | unitaire `qrEtDataMatrixInchanges` | aucune |
| 3.1 Grossiste décoché | corrigé | oui | unitaire + e2e C | corrigé |
| 3.5 / 3.6 Prix ou CIP abrégés dans un cadre trop étroit | confirmé (moteur de personnalisation) | préexistant dans Étiquettage Pro, non reproduit avec la disposition proposée | aucun test qui échoue | signalé, non corrigé |
| 3.9 Grossiste habituel sur panier / ligne si coché | changement réel | oui (grossiste2D) | non (comportement voulu à confirmer) | question ouverte |
| 4 Disposition CODE128 illisible / corrompue | contrôle absent sur la route | une disposition est contrôlée à « Valider » ; état atteignable seulement par la base | aucun test qui échoue | signalé |
| 5 Moteur ANCIEN | non concerné | oui | — | aucune |
| 6.2 G Remise en état du test e2e | confirmé | oui (lancement hors try, panier) | — | corrigé dans le test |
| 7.1 Une lecture SQL par exemplaire | confirmé | oui, introduit pour CODE128 (préexistant pour QR) | unitaire `uneSeuleLectureParTypeEtDimension...` : 35 lectures au lieu de 1 | corrigé (mémorisation par impression) |
| 7.2 Deux dispositions dans une planche | suspecté | conséquence de 7.1 | même test | corrigé par 7.1 |
| 7.3 Préréglages d'Impression Prestige réinitialisés | préexistant | oui (interface) | non | signalé |
| 7.4 Panier soldé / ligne marquée malgré un refus de PDF | préexistant | oui (Etiquete l.131 et 145) | non | signalé |
