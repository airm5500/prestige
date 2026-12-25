# Contre-vérification n° 5, courte (lecture seule)

Ne rien modifier. Ne rien écrire en base. Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Branche `PRES-/fusion-suggestion-statut-2112`.
Relire `git diff 98b744c83..8b8f8cbc8` (suite de ta relecture 4, `codex-4.log` ; suite donnée point par point dans
`RETOUR_CODEX.md`, section « Relecture 4 ») :
1. `SuggerercdeManager.js` : `oublierGardeFou` après un refus du serveur (CSV : `commanderCsv` → `apres(false)` ;
   PharmaML : réponse `code: GARDE_FOU`). Juste, complet, sans régression (suggestion sans garde-fou, double appel) ?
2. Tests : grossistes sans adresse PharmaML (point 21.4), précondition avant les appels PharmaML directs, contrat exact
   par route, « rien d'écrit » (21.2/21.3), précondition éliminatoire de l'ancienne fusion (20.2), test 15.1.
3. Les points que j'ai écartés faute de preuve (11, 18, 12.3, 14) : es-tu d'accord pour les laisser comme points
   ouverts non prouvés, sans correction ? Sinon, donne un essai reproductible qui les prouve.
Pour chaque point : constat, gravité, essai. Conclure par un avis (favorable / défavorable). Réponse complète, en français.
