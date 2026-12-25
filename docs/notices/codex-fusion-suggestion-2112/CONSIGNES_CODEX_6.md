# Contre-vérification n° 6, courte (lecture seule)

Ne rien modifier. Ne rien écrire en base. Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Branche `PRES-/fusion-suggestion-statut-2112`.
Suite de ta relecture 5 (`codex-5.log`). Relire `git diff 8b8f8cbc8..HEAD -- src/main src/test/e2e/plan2012` et le test
non encore commité éventuel (`git diff`) :
1. Point 11 : `SuggestionPharmaMlRessource.commanderMaintenant(id, u, confirme)` revérifie le garde-fou au moment de
   créer la commande (tâche en arrière-plan et route POST `{id}`). Ton essai en mémoire passe-t-il maintenant ?
   Concurrence résiduelle (contrôle puis création sans verrou commun) : gravité réelle ?
2. Point 12.3 : contrôle déplacé dans l'opération de `uneFois` (une clé connue rend sa réponse ; un refus n'est pas gardé).
3. Point 18 : `EnvoiPharmaMl.commanderCsv` s'arrête aussi sur `success:false` + `code:ETAT` ; « déjà commandée » (sans
   code) régénère toujours le fichier.
4. Point 2.4 : `oublierGardeFou` remplace l'objet du cache.
5. Point 21.3 : photo avant/après des colonnes métier de D1 et de ses lignes.
Pour chaque point : constat, gravité, essai. Conclure par un avis (favorable / défavorable). Réponse complète, en français.
