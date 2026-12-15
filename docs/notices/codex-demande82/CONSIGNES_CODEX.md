# Contre-vérification Codex : demande 82 (cumul de quantité d'inventaire par le serveur)

Lecture seule. Ne modifie aucun fichier, ne lance aucune requête qui écrit en base, n'ouvre pas `D:\CONF`.

Branche `PRES-/demande82-cumul-inventaire`, commit `838e4ddc8` (diff : `git diff origin/integration/recette-2026-10-29...HEAD`).

Demande d'origine (résumé) :
- A. `POST /api/v1/inventaire/ligne/quantite` accepte `mode` (« ajouter » | « remplacer », absent = remplacer) et `cle`
  (16 à 64 caractères, obligatoire avec « ajouter »). « ajouter » : `int_NUMBER = CASE WHEN dt_UPDATED IS NULL THEN q
  ELSE int_NUMBER + q END` dans une transaction ; deux terminaux simultanés s'additionnent ; une clé déjà reçue ne
  réadditionne pas et rend la même réponse (`dejaTraite: true`) ; clés gardées au moins 7 jours ; réponse
  `{success, id, quantite, ajoute, dejaTraite}`, `quantite` seulement avec `P_INVENTAIRE_VOIR_DEJA_COMPTE` ; mêmes refus
  qu'avant ; mode inconnu → 400 `MODE_INVALIDE`.
- B. `KEY_INVENTAIRE_CUMUL_QUANTITE` vrai pour 1, oui, o, true, vrai, y, yes (casse, espaces ignorés).
- C. `GET /api/v1/user/droits` rend `droitsInventaire` (même forme que `droits` de la connexion).

À vérifier, avec le fichier et la ligne pour chaque point :
1. Régression : l'écran web de saisie d'inventaire et les terminaux actuels (sans `mode`) gardent exactement le même
   comportement et la même réponse.
2. Concurrence : deux « ajouter » simultanés (clés différentes) sur la même ligne ; deux envois simultanés de la même
   clé ; un envoi dont la transaction échoue après la réservation de la clé (la clé reste-t-elle réservée sans
   addition ?).
3. Cohérence de la clé partagée avec le versement en lot (`t_inventaire_versement`) : collision, purge, empreinte.
4. Droits : quantité masquée sans le droit ; session absente ; inventaire clôturé ; ligne inconnue.
5. Cache JPA (entité chargée puis écriture native), transaction (EJB), politique JACC au redéploiement (nouvelle
   méthode d'EJB).
6. Tests : `src/test/java/rest/Demande82CoherenceTest.java` et `src/test/e2e/mobile/test-demande82-cumul-1512.js`
   couvrent-ils ces cas ; manque-t-il un cas qui devrait échouer ?

Écris ton retour dans `docs/notices/codex-demande82/RETOUR_CODEX.md` : pour chaque point, constat, fichier:ligne,
gravité (bloquant, important, mineur), et s'il est prouvé (scénario reproductible) ou supposé.
