# Sanwi, 14/12/2026 : lenteur de frappe sur les caisses

## Données (`D:\sanwi14122026`)

- Trois dossiers `caisse1`, `caisse2` et `caisse3`. Chacun contient :
  - le `server.log` du Payara de la caisse ;
  - le journal de la sonde intégrée (`sonde-gels-2026-12-1x.log`), un relevé par minute et par poste ;
  - l'export de la sonde du poste (`lentes-sonde-…txt`) : touches lentes, gels et fonctions chronométrées, par onglet.
- Un profil Firefox de caisse1 (« 17.04 »). Les fichiers `(1)` et `(2)` sont identiques.
- Postes et navigateurs :
  - caisse1 : BLANDINE, 192.168.1.50 ;
  - caisse2 : KONAN AMANDINE ;
  - caisse3 : VANESSA, 127.0.0.1 ;
  - tous en Firefox 162, 64 bits.
- Heures : l'heure locale vaut l'heure UTC.

## Conclusion

### La lenteur vient de la page ouverte dans Firefox, pas du serveur (prouvé)

1. **Les trois caisses ralentissent selon le même schéma : environ 2 à 3 h après l'ouverture de la page.** Part des
   frappes affichées en plus de 1 s, à l'écran de vente :

   | Heure | caisse1 | caisse2 | caisse3 |
   |---|---|---|---|
   | 07–08 h | 0 % | 0 % | 0 % |
   | 09 h | 1 % | 0 % | 0 % |
   | 10 h | 17 % | 0,2 % | 1,7 % |
   | 11 h | 13 % | 5 % | 13 % |
   | 12 h | 0 % | 16 % | 16 % |
   | 14–15 h | 0 % | 0 % | 0 % |
   | 16 h | 5 % | 1,4 % | 0 % |
   | 17 h | 17 % | 17 % | 2 % |
   | 18 h | 20 % | 15 % | 13 % |
   | 19 h | 25 % | 23 % | 23 % |

   - Le matin, les pages ont été ouvertes vers 07:20. Après le redémarrage de midi (Payara relancé entre 14:15 et
     14:33), elles ont été rouvertes entre 14:15 et 14:35.
   - Chaque fois, la frappe est rapide au début, puis se dégrade de plus en plus.
   - Pires délais : 6,8 s (caisse1), 5,2 s (caisse2) et 5,5 s (caisse3).
2. **Sur caisse1, un nouvel onglet a suffi à tout remettre d'aplomb**, alors que le Payara restait le même (lancé à
   06:41) :
   - de 11:20 à 11:39, 119 frappes sur 579 ont dépassé 1 s ;
   - un nouvel onglet est ouvert à 11:38 ;
   - de 11:40 à 12:40, aucune frappe sur 1 022 n'a dépassé 1 s (pire : 400 ms).
3. **Le délai d'une frappe est mesuré entièrement dans le navigateur** : de la touche jusqu'à l'image suivante. Il ne
   dépend pas du réseau.
4. **Pendant les gels, la page n'attend aucun appel au serveur et n'exécute aucune fonction de l'écran.**
   - caisse1 : 846 gels de plus de 1,1 s, dont 152 de plus de 5 s ; caisse2 : 541 ; caisse3 : 493.
   - Aucun ne contient de fonction de l'écran chronométrée.
   - La plupart n'ont aucun appel en cours.
   - Le fil principal de Firefox est donc pris par autre chose. Le plus vraisemblable est le ramasse-miettes de Firefox,
     sur une mémoire qui a grossi, mais ce n'est pas encore prouvé.
5. **Le nombre d'éléments affichés reste stable** (2 100 à 3 000 nœuds). Les fenêtres masquées ne s'accumulent donc pas
   dans la page.
6. **Les numéros des composants grimpent avec le temps** : de 1 100 après une ouverture à 4 700 en fin de journée. Cela
   fait environ 3 600 composants créés en 4 h 50 pour 161 ventes (caisse1), soit une vingtaine par vente. L'écran de
   vente a été rouvert une dizaine de fois.
   - Ce chiffre ne prouve pas une fuite à lui seul : un composant créé puis détruit fait aussi avancer le compteur.

La part « serveur » des opérations lentes (1 à 5 s) ne prouve rien contre le serveur. La sonde la note quand le
navigateur traite la réponse, et une page bloquée la traite en retard. Les journaux Payara du 14/12 ne contiennent ni
erreur de vente ni manque de mémoire.

### Le profil Firefox ne contient pas l'onglet Prestige

- Le profil couvre 18:29 – 19:04, en pleine lenteur.
- Il ne contient pourtant que le processus principal, le GPU, les extensions et des processus de contenu inactifs.
- Aucune page de Prestige n'y figure, et tous les échantillons sont au repos (processus principal à 0,6 % du
  processeur).
- Il ne permet donc pas de voir ce qui bloque l'onglet.
- Il montre 7 extensions actives dans ce Firefox. L'une d'elles a ouvert 5 fois sa fenêtre `action.html`, ce qui
  ressemble à Tampermonkey. Si l'ancienne sonde Tampermonkey tourne encore dans la page, elle s'ajoute à la sonde
  intégrée et garde ses relevés en mémoire.

### Lien avec la fuite corrigée le 14/12 (WAR 377e63aa2)

- Le WAR 377e63aa2 détruit le menu volant à chaque ouverture d'écran par le menu. Avant, chaque ouverture laissait
  environ 25 composants et 750 nœuds.
- À sanwi, l'écran de vente n'est rouvert qu'une dizaine de fois par demi-journée. Cette fuite explique donc une part de
  l'accumulation, mais pas les quelque 3 600 composants.
- Il reste à mesurer, en laboratoire, le parcours réel de sanwi sur 150 ventes :
  - moyens de paiement mixtes (Mobile Money) ;
  - recherche de client ;
  - ticket monnaie ;
  - fenêtres de VenteCtr en `closeAction: 'hide'`, signalées par Codex et encore « suspectées ».

## À faire sur place (sans attendre)

1. **Recharger la page de vente (F5) à la pause de midi et vers 16 h.** C'est le remède immédiat : à caisse1, un nouvel
   onglet a remis la frappe à moins de 400 ms.
2. **Désactiver Tampermonkey et toute extension inutile** sur les caisses. La sonde intégrée suffit.
3. **Au prochain ralentissement, relever la mémoire de l'onglet** :
   - ouvrir `about:processes` et noter la mémoire de l'onglet Prestige ;
   - ouvrir `about:memory`, cliquer sur « Measure and save… » et envoyer le fichier.
4. **Si un profil est enregistré**, le faire pendant la lenteur, avec le réglage « Développement web », l'onglet Prestige
   ouvert et au premier plan. À l'envoi, ne décocher aucun fil.

## Mesure en laboratoire du parcours de sanwi (14/12 au soir)

Test `src/test/e2e/vente/test-memoire-parcours-sanwi-1412.js` (branche `PRES-/fuite-menu-volant-1412`, 969337f5e),
domain5, base moaye, Chromium.
- 150 ventes de 3 lignes :
  - la première ligne cherchée par le nom, choisie au clavier, quantité 2 ;
  - les deux suivantes lues par leur CIP.
- Une vente sur 4 : WAVE choisi, fenêtre du client annulée, retour en espèces.
- Une vente sur 5 : Assurance puis Au comptant.
- Montant reçu tapé chiffre par chiffre, puis clôture.
- Écran de vente rouvert par le menu toutes les 15 ventes.
- Relevé toutes les 10 ventes, après un ramasse-miettes forcé.

| Croissance par 100 ventes | e2b0105df (avant) | 377e63aa2 (menu corrigé) |
|---|---|---|
| Mémoire JavaScript | +3,6 Mo | +2,9 Mo |
| Nœuds (attachés et détachés) | +2 200 | +698 |
| Composants ExtJS | +165 | +7 |
| Écouteurs | +336 | +7 |
| Cache des éléments ExtJS | +738 | 0 |

- **La fuite du menu volant faisait l'essentiel de l'accumulation sur ce parcours.** 377e63aa2 la supprime.
- **Sans réouverture par le menu** (40 ventes, 377e63aa2), la page reste stable :
  - éléments affichés : 1 353, sans changement ;
  - composants, écouteurs et cache : sans changement.

  Il reste environ 5 nœuds détachés et 40 Ko par vente. C'est faible : environ 6 Mo sur un après-midi de 160 ventes.
- Chaque vente crée et détruit environ 107 composants (numéros ExtJS). C'est l'agitation normale de l'écran, pas une
  fuite, et cela explique la montée des numéros vue à sanwi.
- **La sonde intégrée n'est pas en cause.** Ses relevés sont plafonnés (5 000 touches, 400 fonctions) et rechargés à
  l'ouverture de la page. Ils ne grossissent donc pas avec l'âge de l'onglet.
- **Limite de la mesure.** La mesure se fait sous Chromium, faute de Firefox pour Playwright sur ce poste. Elle ne
  reproduit pas des blocages de plusieurs secondes. Le lien entre cette accumulation et les gels de Firefox à sanwi
  (nettoyage de la mémoire de Firefox sur une page chargée de composants oubliés) reste **supposé**. Pour le confirmer,
  il faut à sanwi un relevé `about:memory` pendant la lenteur, ou une journée complète avec 377e63aa2.

## Suite proposée côté Prestige

- Mesurer en laboratoire la mémoire du parcours de vente de sanwi : 150 ventes, 10 réouvertures de l'écran. Comparer
  e2b0105df et 377e63aa2, et prouver ou écarter une fuite par vente.
- Si une fuite est prouvée, la corriger avec un test qui échoue d'abord, comme pour le menu volant.
