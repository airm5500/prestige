# Contre-verification : plan du 23/12/2026 (branche PRES-/plan-2312, base 613a6ea47)

Lecture seule. Relire `git diff` (rien n'est encore enregistre) et les fichiers nouveaux (`git status --short`).
Repondre en francais. Pour chaque point : fichier et ligne, defaut INTRODUIT ou PREEXISTANT, gravite, scenario concret
(entrees -> resultat faux), et le test qui le prouverait. Ne pas signaler le style. Dire aussi ce qui a ete verifie et juge sain.

1. Import de BL UBIPHARM (`fileupload/FormatUbipharm.java`, `FileFormaManager` cas LABOREX, `DecoupageBl`,
   `CommandeRessource`) : trois presentations (10, 15 et 17 colonnes, avec ou sans etablissement et UG). Colonnes confondues
   entre elles ? Vraies commandes Laborex reconnues a tort comme UBIPHARM ? Numero de BL invente ? Montants, quantites, UG ?
2. Emplacements (`ZoneGeographiqueServiceImpl`, `zonegeographique/.../basculement.js`) : zone vide = tous les emplacements ;
   un basculement « tous » sans origine ni recherche est refuse. Peut-on encore deplacer trop de produits ?
3. Groupes (`GroupeTierspayantRessource`, `groupetierspayants.js`) : la route remplace deux JSP, meme resultat attendu.
4. Coupure (`MvtProduitServiceImpl`, `MouvementProduitImpl`, `CommandeServiceImpl.privilegeAccorde`, `reglementManager`,
   `retourdepotManager.js`) : echec annonce = rien en base. Un appelant attrape-t-il deja cette reponse pour continuer ?
   `setRollbackOnly` annule-t-il un travail qui devait rester ? Un cas legitime est-il maintenant refuse ?
   L'exception relancee par `makeInvoice` / `makePartialInvoice` casse-t-elle un autre appelant ?
5. Tickets (`GenerateTicketServiceImpl`, `SalesRessource`) : une vente assurance avec vente au comptant liee, payee en
   partie par mobile money, imprime le nombre du parametre KEY_NOMBRE_TICKET_OTHER_ESPECE ; toutes les autres : inchangees.
6. Les tests `*-2312.js` et `FormatUbipharmCoherenceTest` prouvent-ils ce qu'ils annoncent ? Restes de donnees possibles ?

Hors sujet (remis en forme par la construction, seront restaures) : Suggestion*Ressource.java, SuggestionImpl.java.
