# Contre-verification : diagnostic du poste dans l'ecran Sante (12/12)

Branche `PRES-/diagnostic-poste-1212`, diff `origin/integration/recette-2026-10-29..HEAD`. Tu ne modifies aucun fichier.

## A relire
- `src/main/java/rest/service/impl/serveur/DiagnosticPosteCollecteur.java` : lancement de PowerShell (une fois a la
  fois, 180 s au plus), recherche du rapport, purge (20 gardes).
- `DiagnosticPosteAnalyse.java` : parties, anomalies, lignes semblables a un secret retirees, bornes.
- `SupportDiagnosticRessource.java` : POST/GET `v1/support/diagnostic/poste`, GET `poste/fichier` (401 sans session).
- `SupportSante.js`, `SupportSanteCtr.js` : bouton qui porte l'etat, suivi toutes les 3 s, affichage, telechargement.
- `src/main/resources/diagnostic/collecter-poste.ps1` (copie de `outils/diagnostic/`).

## A chercher
Regressions de l'ecran Sante ; fuite de secret (domain.xml, mots de passe, jetons) ; injection dans la ligne de
commande ; processus PowerShell orphelin ; diagnostic bloque en « en cours » ; double lancement ; XSS dans l'affichage ;
droits (qui peut lancer) ; cout sur le serveur pendant le releve ; tests trop laches.

## A rejouer
- `mvn -o -q test -Dtest=DiagnosticPosteAnalyseTest` (JDK 11).
- Test d'ecran : `BASE=http://localhost:13090/prestige DB_TEST=laborex_v1_db E2E_DOMAINE=domain6
  PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain6 node src/test/e2e/support/test-diagnostic-poste-1212.js`
  (verrou de domain6 respecte).

## Retour
Dans `RETOUR_CODEX.md` (meme dossier) ou dans ta reponse : pour chaque point, gravite, introduit ou preexistant,
emplacement, et le test qui le prouverait.
