# Retour Codex et reconfirmation : demarrage bloque (purge des suggestions puis SEMOIS), 11/12

Retour brut de Codex : `codex.log` (lecture seule, aucun test lance par Codex).

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| a. Cause | Auto-blocage confirme : transaction CMT du @PostConstruct suspendue pendant SEMOIS (BMT), verrous de t_famille poses par le declencheur V8.4.2 | Confirme (preuve SQL ERROR 1205 sur clementine, puis e2e) | e2e `test-demarrage-purge-semois-1112.js` : WAR livre 16/20 (pipeline 154 s, 3 Lock wait timeout), WAR corrige 20/20 (pipeline 3,9 s) | `@TransactionAttribute(NOT_SUPPORTED)` sur `onStartup()` |
| b. Regressions (atomicite) | Mineur : calendrier, purge factures et purge suggestions valident separement au demarrage ; aucune dependance metier a l'annulation globale | Confirme sans defaut : le pipeline continuait deja apres l'echec d'une etape ; chaque purge garde sa transaction | aucun echec reproductible | aucune |
| c. executePipeline appele par le proxy | Mineur : REQUIRED par defaut, pourrait recreer la transaction englobante | Confirme par test unitaire (echoue sans l'annotation) | `DemarrageSansTransactionEnglobanteTest.lePipelineAppeleDeLExterieurTourneAussiSansTransaction` | `NOT_SUPPORTED` sur `executePipeline` |
| c'. Minuteur de minuit | Mineur : une seule transaction CMT, n'appelle pas SEMOIS | Confirme, pas de blocage possible | — | aucune |
| d. Autres suppressions qui verrouillent t_famille | A surveiller en charge, aucune sequence d'auto-blocage trouvee | Suspecte seulement, non reproduit | — | aucune (pas de test qui echoue) |
| e. Tests | Fiches mal choisies, sentinelle absente, nettoyage incomplet, KILL trop large, start-domain bloquant | Confirme | e2e durci : fiches non deconditionnees vendues sur les mois clos, sentinelle de seuil, KILL du seul bloqueur d'une attente SEMOIS, remise de str_VALUE + dt_UPDATED + seuils, arret avant ecriture si precondition fausse ; unitaire : attributs des methodes reellement appelees | — |
| f. Mois sans l'annee | Confirme | Confirme : decembre 2025 passait pour fait en decembre 2026 | `SemoisCalculDuMoisTest` (6 cas + 10 000 tires, graine 1112) : echoue sur l'ancienne regle, passe | comparaison par YearMonth |

Tests unitaires complets : 3134, 0 echec (une classe sans lien, CodeInterneClientCoherenceTest, tombee faute de memoire
du poste, relancee seule avec -Xmx768m : 4/4).
