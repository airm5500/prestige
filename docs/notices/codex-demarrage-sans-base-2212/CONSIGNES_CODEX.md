# Contre-verification : demarrage de Prestige quand la base est absente

Lecture seule. Ne modifie aucun fichier, ne lance aucun test. Reponds en francais dans ta sortie finale.

## Contexte
Tenena, 21/12 : MariaDB demarree 29 minutes apres Payara. Le calcul d'avance du pilotage a tente 37 mois x 8 grandeurs
(11 min de demarrage, 9,4 Mo de piles) et a pu enregistrer des mois incomplets au retour de la base ; horloge/public
attendait le verrou du pool de connexions (jusqu'a 5 min).

## Correction (diff dans docs/notices/codex-demarrage-sans-base-2212/diff.patch)
- SondeBase (nouvelle) : essai du port de la base, 1 s au plus, garde 5 s, sans le pool ;
- HorlogeVeille, HorlogeService : base absente = dernieres valeurs lues, aucune connexion demandee ; la veille de la
  minute attend la base (sinon le premier passage prenait l'heure de Windows pour vraie) ;
- PilotageAgregats : panne de connexion = mois abandonne (transaction annulee), compteur pannesDeBase pour arreter les
  boucles, une ligne de journal sans pile ;
- PilotageAgregatScheduler : reprise par minuteur toutes les 5 minutes ; PilotageSuiviService : arret au premier echec.

## Ce que je te demande
1. Regressions possibles : transactions EJB (REQUIRES_NEW, NOT_SUPPORTED, setRollbackOnly), TimerService dans un
   singleton gere par le bean, verrou du singleton pendant la reprise, executeur, concurrence du compteur statique.
2. La sonde : faux « absente » (reseau lent des caisses), faux « joignable », hote du pool, cout quand la base va bien.
3. Horloge : le blocage reste-t-il correct (recul, regularisation, trace) base absente puis revenue ?
4. Les tests prouvent-ils les defauts ? Faiblesses ?
5. Pour chaque point : gravite, preuve (fichier:ligne), introduit ou preexistant.
