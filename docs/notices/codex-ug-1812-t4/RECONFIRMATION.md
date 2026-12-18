# Reconfirmation du retour Codex, tours 3 et 4

| Point | Reconfirmation | Suite |
|---|---|---|
| T3 : lignes hors CA dans le diviseur | prouvé : vente H, 31/33 sur la v3 (TVA 5 933 / net 5 600) | corrigé (v4) : diviseur sur les lignes comptées à UG ; 33/33 |
| T3 : coût de la table dérivée | mesuré : 5,5 à 6,5 s sur 1 an contre 3 s avant | remplacée par une sous-requête corrélée : 3,4 s (= v1) |
| T4 : NULL transmis à longValue quand le diviseur est nul | prouvé : vente I (UG à prix 0, seule à son taux), NullPointerException dans buildTva, PDF en échec (32/33) | corrigé (v5) : COALESCE(..., 0) ; 34/34 |
| T3/T4 : UG à 18 % non déduites (Java ne retire que le taux 0) | préexistant | non corrigé, signalé |
| T3/T4 : arrondi indépendant par taux (1 F) | mathématiquement exact, aucun cas réel prouvé | non corrigé, signalé |
| T4 : part enregistrée sans UG de ligne comptée | non répartie (0), occurrence non établie | non corrigé, signalé |
| Division par zéro, paramètres ?2/?3, double comptage, variantes par jour | faux positifs selon Codex, reconfirmés | — |
