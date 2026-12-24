# Intégrer la comptabilité à Prestige

Rapport de réflexion, sujet 4 sur 4. 22 décembre 2026. Aucun code n'a été écrit, aucun test n'a été lancé.

Trois mots reviennent partout. **Constaté** : lu dans le code ou dans un texte, la preuve est en annexe B ou C. **Suspecté** : lu dans le code, mais aucun test ne l'a prouvé. **Proposé** : mon avis, à décider.

## 1. L'essentiel

1. Prestige connaît presque toutes les opérations de l'officine. Il n'en fait aucune écriture comptable.
2. **Je recommande la voie B comme but** : Prestige prépare des écritures équilibrées, les scelle et les exporte. Le cabinet garde le grand livre général, les salaires, les impôts et le bilan.
3. **Mais je ne vous demande de vous engager que sur la première étape** : un « Journal comptable » en brouillon, d'abord sur une journée, puis sur un mois. Il couvre ventes, encaissements et caisse. Il ne fait que lire, il se contrôle seul et il s'exporte. Le scellement se décide après, si le cabinet valide l'essai.
4. Je déconseille la comptabilité générale complète (voie C) : trop lourde, et trop de responsabilités pour le logiciel.
5. Les codes comptables présents dans Prestige ne suivent pas le plan SYSCOHADA. On ne les reprend pas ; les comptes se règlent avec le cabinet.
6. Une écriture validée ne change plus. On l'annule en négatif, puis on enregistre la bonne.
7. Les principes communs aux quatre sujets tiennent. Deux sont à préciser : garder les deux versions **entières**, et dater la correction du **jour où on la fait**.
8. Trois mécanismes actuels gênent la comptabilité : l'annulation datée au jour de la vente, l'annulation d'un BL qui supprime sa ligne d'achat, et la fonction qui retire un montant du chiffre d'affaires affiché.
9. Une vente normale ne ralentit pas. Seules les corrections, plus rares, enregistrent une trace en plus.
10. Il faut votre décision sur dix points (partie 10) et une séance avec l'expert-comptable.

## 2. Ce que Prestige sait déjà, ce qui manque

### Qui a besoin de quoi

| Personne | Besoin | Aujourd'hui |
|---|---|---|
| Titulaire | Savoir ce qui est encaissé, dû, à payer ; une idée du résultat | Pilotage, balance et charges mensuelles, sans lien avec les comptes |
| Caissier principal | Suivre l'argent jusqu'à la banque ; expliquer un écart | Billetage et écarts de caisse ; rien après la caisse |
| Comptable externe | Des journaux équilibrés, avec pièces, qui ne changent plus après envoi | Aucun export comptable ; il ressaisit à partir d'états |

### Les données, une par une (constaté)

| Donnée | État | Conséquence |
|---|---|---|
| Vente : brut, remise, net, date, caisse, auteur | Présent | Base du journal des ventes |
| Encaissement par mode, deux modes au plus par vente | Présent (`vente_reglement`) | Base du journal de trésorerie |
| Part de chaque organisme | Présent | Créance par organisme |
| Reste de moins de 5 F sur une vente | Remis à zéro, sans trace | Petit écart d'arrondi à écrire |
| TVA de vente, ligne par ligne | Présente ; calculée sur le prix **avant remise** (suspecté) | À trancher avant toute écriture de TVA |
| Différés et leurs règlements | Présents | Créance par client, sans nom dans l'export |
| Règlement d'un organisme | Présent ; un écart n'a pas de nature (rejet, perte, retenue) | Le reste dû ne s'explique pas |
| BL : HT, TVA, TTC | Présent ; TVA au total, pas par taux ; frais d'expédition mêlés au HT | Journal d'achats possible, TVA déductible à contrôler |
| Règlement fournisseur | Présent et numéroté, depuis le 01/11/2026 | Soldes de départ à saisir |
| Retour et avoir fournisseur | Référence, montant HT et date d'avoir prévus ; pas de TVA d'avoir | L'avoir ne diminue pas encore la dette |
| Mouvements et photos de stock | Présents, clôtures de mois conservées | Variation de stock calculable |
| Écart de caisse | Calculé, jamais enregistré comme mouvement | Écriture à créer |
| Frais mobiles, remises en banque, relevés | **Absents** | Pas de trésorerie réelle après la caisse |
| Timbre de quittance | **Absent** du code | Question à l'expert-comptable |
| Comptes comptables | 9 codes anciens, non conformes ; un seul code pour tous les organismes | Table de correspondance neuve |

**Présent ne veut pas dire exact.** Seul l'essai avec le cabinet prouvera que ces données sont fiables.

### Ce qui réécrit le passé (constaté)

- **Treize chemins** du programme modifient des ventes déjà clôturées. C'est écrit dans une migration existante. Elle note le mois touché, pas l'ancienne valeur : elle sert d'alerte, pas de preuve.
- **L'annulation datée** remet une annulation au jour de la vente, jusqu'à 7 jours en arrière par défaut (réglable). Elle peut donc changer un mois déjà remis au cabinet.
- **L'annulation d'un BL** supprime la ligne d'achat du suivi des opérations. Un BL inverse est bien créé, mais l'opération d'origine n'y est plus.
- **L'annulation de clôture de caisse** efface le billetage compté. Le journal n'en garde pas le détail.
- **L'état de TVA** ignore les ventes annulées, un type de vente et les ventes exclues. L'état d'un mois passé change donc si une vente est annulée plus tard.
- **La « ponction »** : une fonction retire un montant choisi de certains états, dont celui de TVA. Elle marque aussi la vente, son mouvement et son règlement. Le prix et le montant encaissé, eux, ne changent pas. **La comptabilité doit lire ces deux montants, jamais les états réduits.** Un paramètre (`KEY_PARAMS`) existe, mis à 0 par une ancienne migration. À 0, il cache le chiffre d'affaires dans l'écran de la fonction et neutralise d'anciens états. Mais, d'après le code, il ne bloque ni le retrait lui-même, ni son effet sur l'état de TVA actuel (lu dans le code, pas prouvé par un test). Voir la décision D7.

## 3. Le cadre à respecter

Je ne suis pas expert-comptable. Le texte de référence est l'Acte uniforme OHADA sur le droit comptable (AUDCIF). Je l'ai lu sur un site privé, qui rappelle que seule la publication officielle fait foi. Liens en annexe C.

| Règle | Source | Effet dans Prestige |
|---|---|---|
| Tout enregistrer, sans retard ni omission | AUDCIF art. 15 | Aucune vente exclue, aucun montant retiré |
| Date d'une pièce faite chez nous : son émission ; d'une pièce reçue : sa réception | art. 16 | Une correction porte la date du jour ; un BL, sa date de réception |
| Opérations de même nature, même lieu, même jour : une seule pièce possible | art. 16 | Un total par jour, par nature et par caisse |
| Partie double, pièce datée, ordre des dates | art. 17 | Chaque écriture porte sa pièce et son opération |
| Livre-journal, grand livre, balance, livre d'inventaire | art. 19 | Prestige tient des journaux auxiliaires ; le cabinet centralise au moins une fois par mois |
| Corriger une erreur de l'exercice : **en négatif, puis l'écriture exacte** | art. 20 | Pas d'écriture de différence. Exercice précédent : le cabinet décide |
| Écriture validée : ni suppression, ni ajout, ni modification ; validation en un mois au plus, clôture au moins trimestrielle | art. 22 | Scellement ; clôture chaque mois, plus stricte que le minimum |
| Date tombant dans une période close : premier jour de la période ouverte, vraie date mentionnée à part | art. 22 | Deux dates sur chaque écriture |
| Conservation dix ans | art. 24 | Archives et export relisibles |
| Pas de compensation | art. 34 | Une dette et une créance ne se fondent pas |
| Stock au coût moyen pondéré ou « premier entré, premier sorti » | art. 43-44 | Le coût moyen de Prestige peut convenir, à valider |

**TVA (Code général des impôts 2025, annexe fiscale 2026).** Les médicaments de la liste UEMOA sont exonérés (art. 355). Le taux normal est de 18 %, et de 9 % pour certains produits, dont les laits (art. 359). Pour un bien, la TVA est due à la livraison, donc même sur une vente à crédit (art. 361). La TVA d'achat des produits exonérés ne se déduit pas (art. 362). Un achat de plus de 250 000 F réglé en espèces n'ouvre pas droit à déduction (art. 373). Depuis 2026, le mobile money n'est plus traité comme des espèces, si le reçu nomme clairement les deux parties et l'objet.

**Facture normalisée.** La foire aux questions officielle cite les pharmacies parmi les professions dispensées d'émettre. Elle ne dit pas si cela couvre les factures aux organismes, que Prestige certifie déjà. Pour les achats, un communiqué de janvier 2026 n'admet plus que la facture normalisée pour justifier charges et TVA. **À confirmer par l'expert-comptable.**

## 4. Chaque opération et son écriture

Tous les comptes ci-dessous viennent du plan SYSCOHADA révisé, mais leur choix reste à valider. Le signe **(?)** marque un compte que je n'ai pas pu confirmer pour cet usage. Le détail des 26 cas est en annexe A. Vingt-quatre ont une écriture ; un programme a vérifié que chacune est équilibrée.

**Lire les comptes :** 571 caisse ; 552 mobile money ; 515 cartes et 513 chèques à encaisser ; 521 banque ; 585 argent en route ; 4111 dû par les organismes et les clients ; 4011 dû aux grossistes ; 701 ventes ; 601 achats ; 4431 TVA facturée ; 4452 TVA récupérable. Les autres sont nommés en annexe A.

| N° | Opération | Débit | Crédit | Exemple | D'où vient la donnée |
|---|---|---|---|---|---|
| A1 | Vente au comptant, espèces | 571 | 701, 4431 | 21 800 | Vente + règlement |
| A2 | Vente payée en espèces et Orange Money | 571, 552 | 701, 4431 | 21 800 | Règlements de la vente |
| A3 | Vente par carte ou par chèque | 515 ou 513 | 701 | 10 000 | Règlements de la vente |
| A4 | Assurance, deux organismes | 4111 par organisme, 571 | 701 | 10 000 | Parts des organismes |
| A5 | Prix de référence | 4111 pour 3 200, 571 pour 1 800 | 701 | 5 000 | Part calculée et gardée par vente |
| A6 | Remise au comptoir | 571 | 701 net, 4431 | 10 620 | Vente |
| A7 | Différé, puis règlement | 4111 client, puis 571 | 701, puis 4111 | 6 000 | Différé et règlement |
| A8 | Règlement d'organisme avec écart ; perte décidée à part | 521 ; 651 | 4111 | 95 000 sur 100 000 | Règlement ; nature de l'écart **à ajouter** |
| A9 | BL, puis facture normalisée | 601, 6015, 4455, puis 4081, 4452 | 4081, puis 4011, 4455 | 261 000 | BL ; TVA par taux et facture **à ajouter** |
| A10 | Unités gratuites | aucune écriture | aucune écriture | 10 payées + 1 | Coût moyen du stock |
| A11 | Retour, puis avoir | 4098, puis 4011 | 601, puis 4098 | 20 000 | Retour ; TVA d'avoir **à ajouter** |
| A12 | Règlement fournisseur | 4011 | 521, 571 ou 552 | 241 000 | Règlement fournisseur |
| A13 | Reversement mobile et frais | 521, 6317 | 552 | 10 000 | **À créer** |
| A14 | Dépense de caisse | compte de charge | 571 | 15 000 | Mouvement de caisse |
| A15 | Versement en banque | 585, puis 521 | 571, puis 585 | 200 000 | Caisse connue ; banque **à créer** |
| A16 | Manquant de caisse, en attente puis expliqué | 4711 (?), puis 6588 (?) | 571, puis 4711 (?) | 1 000 | Billetage validé |
| A17 | Perte, périmé | aucune écriture séparée | aucune | 12 000 | Mouvement de stock |
| A18 | Variation de stock du mois | 6031 | 31 | 50 000 | Stock valorisé de fin de mois |
| A19 | TVA du mois | 4431 | 4452, 4441 | 100 000 | Journaux ; prorata du cabinet |
| A20 | Vente annulée | A1 en négatif | A1 en négatif | − 21 800 | Annulation |
| A21 | Mode de règlement corrigé | A1 en négatif, puis l'exacte | idem | 10 000 | Sujet 3 |
| A22 | Règlement de facture annulé | 521 en négatif | 4111 en négatif | − 95 000 | Sujet 2 |
| A23 | BL corrigé | A9 en négatif, puis l'exacte | idem | 270 000 | Sujet 1 |
| A24 | Monnaie laissée, puis utilisée ou remboursée | 571, puis 4712 (?) | 4712 (?), puis 701 ou 571 | 200 | Ticket monnaie |
| A25 | Arrondi à la caisse | 571, 6588 (?), 4111 | 701 | 5 003 | Calculé : net − encaissé − dû |
| A26 | Mode corrigé après un manquant déjà écrit | écart repris, puis A21 | idem | 10 000 | Sujet 3 et billetage |

### Cinq choix à comprendre

- **La dette de l'organisme naît à la vente**, pas à la facture. La facture regroupe des bons déjà enregistrés. L'enregistrer aussi compterait la vente deux fois. Seule une remise ou un forfait ajouté sur la facture crée une écriture.
- **La perte n'a pas d'écriture séparée.** Avec un inventaire périodique, un produit jeté manque au stock final : il est déjà dans la variation. Une seconde écriture le compterait deux fois. Prestige garde la perte dans un état à part.
- **La gratuité n'est pas un produit.** Elle baisse le coût moyen : 11 boîtes pour 10 000 F, soit environ 909 F la boîte. Le stock garde la valeur totale, 10 000, et non 11 × 909 = 9 999.
- **Un rejet n'est pas une perte.** Le client peut encore devoir la somme, ou la facture peut être fausse. La perte est une décision à part, avec sa pièce et son droit.
- **Le compte 585 montre l'argent en route.** Il doit revenir à zéro quand la banque confirme. S'il reste un solde, de l'argent est sorti de la caisse sans arriver. Chaque versement est rapproché un par un : deux erreurs inverses ne se cachent pas. Cela respecte votre choix du 15/12 : deux saisies séparées, sans lien automatique.

## 5. Les trois voies

| | A. Export simple | B. Journaux scellés + export (recommandée) | C. Comptabilité complète |
|---|---|---|---|
| Ce que fait Prestige | Un fichier de ventes et d'encaissements | Écritures par opération, contrôle, clôture, export | Tout : grand livre général, salaires, immobilisations, états financiers |
| Ce que fait le cabinet | Contrôle et corrige tout | Reçoit, vérifie, complète, déclare | Vérifie |
| Travail pour nous | Petit | Important, mais découpable en lots | Très gros |
| Entretien | Faible | Moyen : tables de comptes et formats | Lourd : chaque loi de finances |
| Risque principal | Un mois exporté change ensuite : on le voit au mieux, on ne l'explique pas | Une opération oubliée dans les règles | Erreur légale ou fiscale imputée au logiciel |
| Responsabilité des comptes | Pharmacie et cabinet | Pharmacie et cabinet ; Prestige répond de l'exactitude de ses journaux | Pharmacie ; Prestige très exposé |
| Gain pour la pharmacie | Moins de ressaisie | Moins de ressaisie, contrôle quotidien, trace, trésorerie | Un seul outil, mais un cabinet qui change ses habitudes |

**L'éditeur du cabinet.** Je n'ai pas pu vérifier les formats actuels de Sage ou Saari. Il faut un vrai fichier modèle du cabinet. En attendant, un fichier neutre suffit : journal, date, pièce, compte, tiers, libellé, débit, crédit.

**A ou B ?** Un export archivé et comparé au précédent voit déjà qu'un mois a changé. C'est notre première étape. Il ne dit pas pourquoi, et n'empêche rien. B apporte cette réponse, mais ne vaut son prix que si le cabinet s'en sert. **Pourquoi pas C ?** Le gain ne couvre pas la responsabilité prise.

## 6. La voie recommandée

### Les règles du registre (proposé)

1. **Jamais deux fois la même écriture.** La clé est unique en base : opération, version, étape (vente, reversement, négatif, exact). Un envoi relu deux fois se reconnaît à son numéro.
2. **Toujours équilibrée**, en francs entiers. Un écart d'arrondi a sa propre ligne, visible.
3. **Une seule règle de date.** Pièce faite par l'officine (vente, correction) : le jour où elle est faite. Pièce reçue (BL, facture, avoir) : le jour de réception. Si ce mois est déjà validé : premier jour ouvert, et la vraie date écrite à côté. La date de saisie est toujours gardée.
4. **Un lien vers l'origine.** Un clic sur l'écriture ouvre la vente, le BL ou le règlement.
5. **Brouillon, puis validé.** Le brouillon se recalcule. Le validé est numéroté sans trou et scellé par une empreinte chaînée. Il ne se rouvre jamais.
6. **Rien de nominatif sur les patients dans l'export.** Des codes seulement.
7. **Ce qui n'est pas compris s'affiche** dans « À traiter ». Cela bloque la validation comptable, jamais la caisse.

### Quand, et sans ralentir la caisse

Les écritures se préparent la nuit, avec un bouton pour relancer. **Une vente normale n'enregistre rien de plus** : elle est sa propre trace. **Une correction ou une annulation enregistre aussitôt l'avant et l'après**, avec l'opération. Sans cela, deux corrections le même jour effaceraient l'état intermédiaire avant la nuit. Il faudra passer en revue les treize chemins connus.

### La clôture du mois

1. Les caisses du mois sont validées, le contrôle quotidien est vert, « À traiter » est vide.
2. Le caissier principal prépare ; le titulaire valide. Ce sont deux personnes, sauf dérogation tracée.
3. Le fichier remis au cabinet reçoit un numéro et une empreinte. On peut le retélécharger à l'identique. L'empreinte part avec lui : une copie existe donc hors de Prestige.

### Les droits (proposé)

Cinq droits séparés de la vente et des corrections : voir les journaux, régler les comptes, préparer et exporter, valider le mois, passer une créance en perte.

### Les écrans

Un menu « Comptabilité » avec quatre écrans simples : **Journal du mois** (période, journal, total débit, total crédit, écart), **À traiter**, **Comptes** (table de correspondance), **Clôture et envois**. Les confirmations se font dans le bouton, sans fenêtre surgissante.

### Le contrôle quotidien

| Ce qu'on vérifie, pour chaque jour | Égalité attendue |
|---|---|
| Ventes | Ventes nettes = encaissé par mode + dû par les organismes + dû par les clients ± arrondi |
| Espèces, caisse par caisse | Ouverture + ventes + autres entrées − sorties − remboursements = attendu, comparé au compté |
| Organismes et clients | Dû de la veille + nouveau − règlements − rejets décidés = dû du jour, tiers par tiers |
| Grossistes (lot 4) | Même calcul, avec les avoirs |
| Écritures | Total débit = total crédit ; aucune opération sans écriture |

Le contrôle part des opérations, pas des écritures : sinon il se contrôlerait lui-même. Un écart donne la liste des opérations en cause.

### La reprise de l'historique

Aucune réécriture du passé. On choisit une date de départ, un premier jour de mois. Le cabinet fournit les soldes d'ouverture : caisse, banque, mobile, organismes, clients, grossistes, stock. Les mois d'avant peuvent servir d'essai en brouillon, jamais d'écritures validées.

## 7. Fraudes, erreurs et garde-fous

| Scénario réaliste | Garde-fou |
|---|---|
| Une vente en espèces est annulée après le départ du client, l'argent est gardé | Motif, second regard au-delà d'un montant **ou d'un cumul par personne et par jour**, liste par caissier |
| Des espèces sont déclarées en mobile, l'argent est pris | Rapprochement des ventes par mode avec le relevé de l'opérateur |
| Un mode est corrigé après la clôture pour cacher un manquant | Caisse close jamais modifiée ; correction visible au jour même, avec la caisse d'origine |
| Un versement sort de la caisse mais n'arrive pas en banque | Solde 585 affiché avec son âge |
| Un règlement d'organisme est annulé puis ressaisi plus bas | Annulation entière, nature de l'écart, valideur différent du demandeur |
| Une créance est passée en perte alors qu'elle a été payée | Droit de perte séparé, pièce demandée, suivi des rejets |
| Un BL est gonflé puis payé | BL, facture normalisée et règlement rapprochés ; règlement impossible au-delà du dû |
| Un BL réglé est annulé | Refus, ou annulation du règlement d'abord |
| Un périmé sort du stock puis se revend | État des pertes à part, par auteur, avec lot et procès-verbal |
| Un avoir promis n'arrive jamais | 4098 affiché avec son âge |
| Le mois est exporté, puis changé | Empreinte du fichier, alerte « mois modifié », correction en période ouverte |
| Deux préparations tournent ensemble | Unicité en base et un seul traitement à la fois |
| Un compte est changé en cours de mois | Réglage daté ; les écritures validées gardent l'ancien |
| Un montant est retiré du chiffre d'affaires affiché | Registre alimenté par les ventes, contrôle de total |
| La base est modifiée à la main | Un administrateur peut recalculer les empreintes. Seule la copie remise au cabinet permet de voir la différence |

## 8. La contre-réflexion avec Codex

Codex a d'abord réfléchi seul, sans voir mon avis (`RETOUR_1.md`). **Il a choisi la même voie B**, avec une première étape très proche : une journée de ventes et d'encaissements. Il a ensuite attaqué ce rapport en 23 objections (`RETOUR_2.md`) et a nuancé son choix. J'ai repris chacune dans le code ou dans le texte cité.

| Ce que Codex a changé | Reconfirmé par |
|---|---|
| Une perte n'est plus écrite avec le règlement : elle se décide à part (O2) | Le code ne qualifie pas l'écart |
| Un mode corrigé après un manquant déjà écrit enlevait deux fois l'argent : cas A26 ajouté (O3) | Calcul refait |
| Le ticket monnaie utilisé n'est pas un remboursement (O1) | Code du ticket monnaie |
| Une seule règle de date, et le récapitulatif journalier est bien prévu (O7, O10) | Article 16, relu |
| Le validé ne se rouvre jamais, même avant l'envoi (O9) | Article 22 |
| Les corrections s'enregistrent tout de suite, pas la nuit (O14) | La migration ne garde que le mois |
| Contrôle quotidien refait : mon égalité sur la caisse était fausse (O17) | Cas A14 à A16 |
| BL et facture séparés, clé d'unicité par étape, copie des empreintes hors de Prestige, seuil par cumul (O4, O18, O19) | Relecture |
| Trop-payé, plafonds consommés, règlements suivants : ajoutés en partie 9 (O20 à O22) | Code des BL et des règlements |
| Mobile money en 2026, effets exacts de la ponction (O11, O12) | Document de la DGI ; code |
| Restes de moins de 5 F : cas A25 (premier retour) | Code de la vente |

**Écarté.**

- « Un troisième mode de règlement serait perdu » (O13) : faux, le programme refuse déjà plus de deux modes.
- « Enregistrer un événement à chaque vente » (O14, en partie) : inutile, la vente est déjà la trace. Seules les corrections en ont besoin.
- « Corriger en inversant débit et crédit » (premier retour) : l'article 20 demande le négatif.
- « Prévoir les dépréciations de stock » (O5, en partie) : c'est le travail du cabinet.

**Notre désaccord.** Codex préfère finalement un export simple renforcé, et décider de B plus tard. Je garde B comme but, car seul B explique un changement au lieu de le constater. Mais je reprends son ordre : **le premier lot est exactement son export renforcé, et B attend l'essai réel.**

## 9. Ce que les sujets 1, 2 et 3 doivent prévoir dès maintenant

La comptabilité n'oblige pas à changer les principes communs. Elle en **précise deux** :

- **La trace garde deux versions entières.** « Montant 261 000 → 270 000 » ne suffit pas. Il faut l'ancienne opération complète et la nouvelle complète.
- **La date comptable est le jour où la correction est faite.** La date de l'opération d'origine reste écrite à côté. Une correction ne reprend jamais la date ancienne, même deux jours après.

**Une fiche de correction commune aux trois sujets**, enregistrée avec l'opération, en une seule fois :

| Champ | Pourquoi |
|---|---|
| Identifiant de la correction et sujet (BL, règlement, mode) | Une correction n'est comptée qu'une fois |
| Type et identifiant de l'opération d'origine, et de la nouvelle | Remonter la chaîne dans les deux sens |
| Rang de version (1, 2, 3…) | Corriger une correction sans rien perdre |
| Opérations dépendantes (règlement, avoir, billetage, reversement) | Voir ce que la correction touche encore |
| Avant complet et après complet, chiffrés | Annuler en négatif, puis enregistrer l'exact |
| Date d'origine, date comptable, date et heure de saisie | Périodes closes |
| Caisse d'origine et caisse de la correction | Ne pas toucher un ticket Z ancien |
| Auteur, valideur, poste, adresse du poste | Qui, où |
| Motif choisi dans une liste, commentaire | Obligatoire |
| État de la période au moment de la correction | Savoir pourquoi elle est au jour même |

| Sujet | En plus |
|---|---|
| 1. BL | HT et TVA **par taux**, frais d'expédition à part, numéro et date de la facture normalisée, part déjà réglée, avec les règlements concernés. Trop-payé et changement de grossiste après règlement : une avance à suivre, jamais un montant perdu. Produits déjà vendus : ancien et nouveau coût. Ne plus supprimer la ligne d'achat à l'annulation : la garder et ajouter l'inverse. |
| 2. Règlement de facture | Montant attendu, reçu, écart et **nature de l'écart** : rejet à représenter, perte, retenue, erreur, trop-perçu. Détail par bon. Banque, référence, date de valeur, remise en banque faite ou non. Plafonds consommés, avant et après. Règlements suivants de la même facture. **Trois cas à distinguer** : règlement jamais reçu, reçu mais imputé à la mauvaise facture, reçu puis rejeté par la banque. |
| 3. Mode de règlement | Montant **par mode** avant et après : une vente peut en avoir plusieurs. Référence du paiement mobile, reversement déjà reçu ou non. Caisse, session, billetage et écart déjà constaté. Ticket monnaie utilisé : à traiter à part. Le total de la vente ne bouge jamais. |

## 10. Les décisions à prendre

**D1. Quelle voie ?** A : export simple, vite fait, mais il n'explique pas les changements. B : journaux scellés, plus de travail, preuve solide. C : comptabilité complète, qui nous expose. **Je recommande le cap B, en n'engageant que le lot 1.** Vous déciderez du reste après un mois d'essai avec le cabinet.

**D2. Que contient la première étape ?** Ventes et caisse seulement, ou aussi les achats. Avec les achats, il faut d'abord régler la TVA par taux et l'annulation des BL. **Je recommande ventes et caisse d'abord.**

**D3. Une ligne par vente, ou un total par jour dans l'export ?** Le détail reste toujours dans Prestige. Un total rend le fichier léger, et l'article 16 le permet par nature d'opération. **Je recommande le total par jour, par nature et par caisse**, avec le détail à portée de clic.

**D4. L'annulation datée au jour de la vente.** Telle quelle, elle change des mois déjà remis. La supprimer retire une fonction utile. **Je recommande de la garder pour les états de gestion des mois non validés, et que la comptabilité prenne toujours le jour réel.** Pour un mois déjà validé, elle est refusée.

**D5. Qui clôture le mois ?** Le titulaire seul, ou le caissier principal puis le titulaire. **Je recommande deux personnes**, avec dérogation tracée pour une petite officine.

**D6. À partir de quel montant faut-il un second regard sur une correction ?** Toujours : lent. Jamais : risqué. Au-delà d'un seuil : équilibré. **Je recommande un seuil réglable, par opération et en cumul du jour**, le même pour les sujets 1, 2 et 3.

**D7. La fonction de « ponction ». Décidé le 24/12/2026 : on n'y touche pas.** Elle reste telle quelle, avec son paramètre. J'avais recommandé de la retirer. Conséquence pour la comptabilité : elle lit toujours le prix et le montant encaissé réels, jamais les états réduits. Si la fonction a servi, l'état de TVA et le journal comptable montreront donc un écart. Ce point reste à signaler à l'expert-comptable.

**D8. Les opérations de banque et les frais mobiles.** La proposition du 14/12 a été mise de côté. Sans elle, la trésorerie s'arrête à la caisse. **Je recommande de la reprendre juste après le registre.**

**D9. La date de départ.** Le début d'un exercice est le plus simple pour les soldes. Le début d'un mois est plus rapide. **Je recommande un essai en brouillon tout de suite, et un départ réel au début d'un exercice.**

**D10. Une seule fiche de correction pour les sujets 1, 2 et 3 ?** Sinon chaque sujet aura sa trace, et la comptabilité trois lecteurs. **Je recommande une fiche commune, à fixer avant de coder ces sujets.**

### Questions à l'expert-comptable

1. Quel logiciel, quel format, combien de chiffres par compte ? Pouvez-vous fournir un fichier modèle ?
2. Quels comptes pour : organismes, écart de caisse en moins et en plus, monnaie laissée, caution, prélèvement du titulaire ?
3. Faut-il séparer les ventes par taux de TVA, par famille, ou les deux ?
4. Quel regroupement acceptez-vous dans le récapitulatif du jour (nature, taux de TVA, caisse) ?
5. La TVA d'une vente remisée se calcule-t-elle bien sur le prix net ? Que faire du passé ?
6. TVA d'achat : affectation par produit ou prorata ? Que faire quand un produit taxé est jeté ?
7. La dispense de facture normalisée vaut-elle pour les factures aux organismes ?
8. Le timbre de quittance s'applique-t-il aux tickets et reçus de la pharmacie ? Pour quels modes ?
9. Le coût moyen arrondi au franc est-il accepté pour le stock ?
10. Un organisme paie moins : comment traiter une retenue, un rejet ou une remise ? Quelle pièce pour passer en perte ?
11. Faut-il un registre validé au sens de l'article 22 dans Prestige, ou seulement dans votre logiciel ?

## 11. Les lots et leurs tests

| Lot | Contenu | Utile dès la fin du lot |
|---|---|---|
| 0. Accord | Séance avec le cabinet, fichier modèle, table des comptes, fiche de correction commune | Les sujets 1 à 3 peuvent démarrer |
| 1. Brouillon | Une journée, puis un mois : ventes, encaissements, caisse ; contrôle quotidien ; anomalies ; export archivé et comparé au précédent ; lecture des opérations seulement | Le cabinet compare avec sa propre saisie ; les écarts sont connus |
| 2. Registre | Après décision : écritures validées, négatif, clôture journal par journal, empreintes, envois numérotés | Un mois remis ne change plus |
| 3. Banque et mobile | Versements, remises, frais, relevés | Trésorerie jusqu'à la banque |
| 4. Achats et stock | BL par taux, avoirs, dettes, variation de stock | Marge et TVA d'achat |
| 5. Lecture | Trésorerie, TVA à vérifier, résultat estimé | Vue du titulaire, marquée « estimation » |

On peut s'arrêter après chaque lot. Le lot 2 ne commence que si le cabinet accepte un mois complet, import réussi et écarts expliqués. Sinon, on reste à l'export.

| Test | Ce qu'il vérifie |
|---|---|
| Cohérence (milliers de cas, graine fixe) | Débit = crédit ; HT + TVA = TTC ; parts des organismes + part client = net ; négatif + origine = zéro ; relance sans double |
| Rapprochement (écran réel) | Même montant sur la vente, le ticket, le ticket Z, la balance, le journal, le fichier exporté et la base, ligne par ligne |
| Bilan avant / après | Une opération donne une écriture, ni plus ni moins ; le brouillon n'écrit rien ailleurs ; une correction donne le négatif et l'exact, et ne touche pas l'ancienne |
| Période close | Annulation, correction de BL, de mode et de règlement après clôture : l'ancien mois garde la même empreinte |
| Panne et doubles | Arrêt pendant la préparation, deux lancements en même temps, date changée à minuit |
| Charge | Temps de validation d'une vente identique avec et sans le registre |
| Ergonomie | Quatre écrans à 1280 × 600, 1366 × 768 et 1920 × 1080 |
| Cas variés | Plusieurs modes, plusieurs organismes, 0 F, plafond, remise, 9 % et 18 %, gratuités, paramètre à 0 et à 1 |

## Annexe A. Les écritures détaillées

Montants en francs CFA. Un crédit ou un débit négatif est voulu : c'est la correction demandée par l'article 20.

**A1. Vente au comptant en espèces.** Médicaments exonérés 10 000 ; crème à 18 %, 11 800 TTC (10 000 + 1 800).

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 21 800 | |
| 701 | Ventes exonérées | | 10 000 |
| 701 | Ventes à 18 % | | 10 000 |
| 4431 | TVA facturée | | 1 800 |

**A2. La même vente, 11 800 en espèces et 10 000 par Orange Money.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 11 800 | |
| 552 | Orange Money | 10 000 | |
| 701 | Ventes exonérées | | 10 000 |
| 701 | Ventes à 18 % | | 10 000 |
| 4431 | TVA facturée | | 1 800 |

**A3. Vente par carte de 10 000, puis versement par la banque avec 200 de commission.** Pour un chèque : 513, sans commission.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 515 | Cartes à encaisser | 10 000 | |
| 701 | Ventes exonérées | | 10 000 |
| 521 | Banque | 9 800 | |
| 6315 | Commissions sur cartes | 200 | |
| 515 | Cartes à encaisser | | 10 000 |

**A4. Assurance, 10 000. Organisme A 70 %, organisme B 20 %, client 10 % en espèces.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4111 | Organisme A | 7 000 | |
| 4111 | Organisme B | 2 000 | |
| 571 | Caisse, part client | 1 000 | |
| 701 | Ventes exonérées | | 10 000 |

**A5. Prix de référence.** Prix de vente 5 000, prix de référence 4 000, taux 80 %. L'organisme doit 4 000 × 80 % = 3 200. Le client paie le reste, 1 800.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4111 | Organisme | 3 200 | |
| 571 | Caisse, part client | 1 800 | |
| 701 | Ventes exonérées | | 5 000 |

**A6. Remise de 10 % sur une crème à 11 800 TTC.** Payé 10 620, soit 9 000 HT et 1 620 de TVA. Prestige garderait 1 800 de TVA, calculée avant la remise : 180 de trop (suspecté).

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 10 620 | |
| 701 | Ventes à 18 %, net de remise | | 9 000 |
| 4431 | TVA facturée | | 1 620 |

**A7. Différé de 6 000 : 2 000 versés, 4 000 réglés plus tard.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 2 000 | |
| 4111 | Client, code sans nom | 4 000 | |
| 701 | Ventes exonérées | | 6 000 |
| 571 | Caisse, règlement | 4 000 | |
| 4111 | Client, code sans nom | | 4 000 |

**A8. Facture de 100 000. Virement reçu 95 000.** Il reste 5 000 : 3 000 à représenter, 2 000 rejetés. Plus tard, le titulaire décide de passer les 2 000 en perte. Si le client doit cette somme, on débite son compte 4111 au lieu de 651.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 521 | Banque | 95 000 | |
| 4111 | Organisme | | 95 000 |
| 651 | Perte décidée, avec sa pièce | 2 000 | |
| 4111 | Organisme | | 2 000 |

**A9. BL : 200 000 exonérés, 50 000 HT à 18 %, 2 000 de frais d'expédition supposés sans TVA. La facture normalisée arrive ensuite.** Si elle arrive avec le BL, on débite 4452 et on crédite 4011 directement. La TVA est ici supposée déductible.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 601 | Achats de marchandises | 250 000 | |
| 6015 | Frais sur achats | 2 000 | |
| 4455 | TVA sur facture attendue | 9 000 | |
| 4081 | Grossiste, facture attendue | | 261 000 |
| 4081 | Grossiste, facture attendue | 261 000 | |
| 4011 | Grossiste | | 261 000 |
| 4452 | TVA récupérable sur achats | 9 000 | |
| 4455 | TVA sur facture attendue | | 9 000 |

**A10. Unités gratuites.** 10 boîtes payées 1 000, 1 gratuite. L'achat reste à 10 000. Le stock reçoit 11 boîtes pour une valeur totale de 10 000, soit environ 909 F la boîte. Aucune écriture en plus.

**A11. Retour accepté de 20 000, produit exonéré ; l'avoir arrive le mois suivant.** Sans accord du grossiste, aucune écriture. Si l'avoir est plus petit que prévu, la différence reste en 4098 jusqu'à explication. Pour un produit taxé, la TVA de l'avoir est à fixer avec le cabinet.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4098 | Avoir à recevoir | 20 000 | |
| 601 | Achats de marchandises | | 20 000 |
| 4011 | Grossiste, avoir reçu | 20 000 | |
| 4098 | Avoir à recevoir | | 20 000 |

**A12. Règlement du BL A9 moins l'avoir A11, par virement.** 261 000 − 20 000 = 241 000.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4011 | Grossiste | 241 000 | |
| 521 | Banque | | 241 000 |

**A13. Orange Money reverse 10 000 à la banque et garde 100.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 521 | Banque | 9 900 | |
| 6317 | Frais de monnaie électronique | 100 | |
| 552 | Orange Money | | 10 000 |

**A14. Dépense payée par la caisse : électricité 15 000, supposée sans TVA déductible.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 6052 | Électricité | 15 000 | |
| 571 | Caisse | | 15 000 |

**A15. Versement de 200 000 en banque : sortie de caisse, puis arrivée.**

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 585 | Virements de fonds | 200 000 | |
| 571 | Caisse | | 200 000 |
| 521 | Banque | 200 000 | |
| 585 | Virements de fonds | | 200 000 |

**A16. Écart de caisse : 200 000 attendus, 199 000 comptés.** Le manquant attend une explication. Il ne devient une charge qu'après décision. Un excédent suit le chemin inverse, vers 7588 (?).

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4711 (?) | Manquant à expliquer | 1 000 | |
| 571 | Caisse | | 1 000 |
| 6588 (?) | Manquant accepté | 1 000 | |
| 4711 (?) | Manquant à expliquer | | 1 000 |

**A17. Périmés pour 12 000.** Aucune écriture séparée : le stock final est plus bas de 12 000, et la variation A18 le contient.

**A18. Stock au début 1 000 000, à la fin 950 000.** Une hausse donne l'écriture inverse.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 6031 | Variation des stocks | 50 000 | |
| 31 | Stock de marchandises | | 50 000 |

**A19. TVA du mois : 100 000 facturés, 60 000 déductibles.** Le cabinet fixe la part déductible. Si la TVA déductible est la plus forte, la différence va au débit de 4449, crédit de TVA à reporter.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4431 | TVA facturée | 100 000 | |
| 4452 | TVA récupérable | | 60 000 |
| 4441 | TVA due | | 40 000 |

**A20. Annulation de la vente A1, remboursée en espèces.** Si le client n'est pas remboursé tout de suite, la caisse ne bouge pas : la somme lui est due, au crédit de 4712 (?).

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | -21 800 | |
| 701 | Ventes exonérées | | -10 000 |
| 701 | Ventes à 18 % | | -10 000 |
| 4431 | TVA facturée | | -1 800 |

**A21. Une vente de 10 000 enregistrée en espèces était en Orange Money.** Le chiffre d'affaires ne change pas.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse, en négatif | -10 000 | |
| 701 | Ventes exonérées, en négatif | | -10 000 |
| 552 | Orange Money, exact | 10 000 | |
| 701 | Ventes exonérées, exact | | 10 000 |

**A22. Annulation du règlement A8, jamais reçu.** La créance de 95 000 revient. La perte de 2 000 est une autre décision : elle s'annule à part. Si l'argent est bien arrivé mais sur la mauvaise facture, on change seulement la facture : la banque ne bouge pas.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 521 | Banque | -95 000 | |
| 4111 | Organisme | | -95 000 |

**A23. Le BL A9 valait 270 000 : 209 000 exonérés au lieu de 200 000. Sa facture était déjà enregistrée.** S'il était réglé plus que son nouveau montant, le trop-payé reste au débit du grossiste.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 601 | Achats, en négatif | -250 000 | |
| 6015 | Frais sur achats, en négatif | -2 000 | |
| 4452 | TVA récupérable, en négatif | -9 000 | |
| 4011 | Grossiste, en négatif | | -261 000 |
| 601 | Achats, exact | 259 000 | |
| 6015 | Frais sur achats, exact | 2 000 | |
| 4452 | TVA récupérable, exact | 9 000 | |
| 4011 | Grossiste, exact | | 270 000 |

**A24. Le client laisse 200 de monnaie.** L'officine les lui doit : ce n'est pas une vente. Plus tard, il s'en sert pour payer 1 000 de médicaments exonérés, avec 800 en espèces. S'il se fait rembourser : débit 4712, crédit 571.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 200 | |
| 4712 (?) | Monnaie due aux clients | | 200 |
| 4712 (?) | Monnaie due aux clients | 200 | |
| 571 | Caisse | 800 | |
| 701 | Ventes exonérées | | 1 000 |

**A25. Arrondi à la caisse.** Vente de 5 003. L'organisme doit 4 000, le client 1 003. Il paie 1 000. Prestige remet à zéro les 3 F restants.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 571 | Caisse | 1 000 | |
| 4111 | Organisme | 4 000 | |
| 6588 (?) | Écart d'arrondi | 3 | |
| 701 | Ventes exonérées | | 5 003 |

**A26. Le même mode corrigé, alors que le manquant était déjà écrit.** La vente de 10 000 était en Orange Money mais saisie en espèces. À la clôture, il « manquait » 10 000, écrits comme en A16. On reprend d'abord ce faux manquant, puis on corrige le mode. La caisse finit juste.

| Compte | Libellé | Débit | Crédit |
|---|---|---|---|
| 4711 (?) | Manquant à expliquer, en négatif | -10 000 | |
| 571 | Caisse, en négatif | | -10 000 |
| 571 | Vente en espèces, en négatif | -10 000 | |
| 701 | Ventes exonérées, en négatif | | -10 000 |
| 552 | Orange Money, exact | 10 000 | |
| 701 | Ventes exonérées, exact | | 10 000 |

## Annexe B. Les preuves dans le code

Chemins sous `src/main/java/`, sauf mention. Lecture seule, version du 22/12/2026.

| Constat | Preuve |
|---|---|
| Codes comptables anciens | `enumeration/NumeComptable.java:13` ; `dal/TTypeMvtCaisse.java` |
| Un seul code pour 595 organismes sur 608, vide pour 13 | Lecture de la base locale de travail, 22/12 |
| Modes, TVA, familles et grossistes sans compte | `dal/TTypeReglement.java`, `TCodeTva.java`, `TFamillearticle.java`, `TGrossiste.java` |
| Montants d'une vente | `dal/MvtTransaction.java` ; `rest/service/impl/SalesServiceImpl.java:223` et `:277` |
| Plusieurs modes par vente | `dal/VenteReglement.java` ; `rest/service/impl/VenteReglementServiceImpl.java:81` |
| TVA calculée sur le prix de ligne, avant remise ; même total repris au calcul du net (non testé) | `rest/service/impl/SalesServiceImpl.java:2387` à `:2395`, `:2434`, `:5371` à `:5387` |
| État de TVA : ventes annulées, exclues et un type de vente ignorés ; montant brut | `rest/service/impl/TvaDataServiceImpl.java:370` à `:376` |
| Paramètre de la ponction : lu pour l'affichage du chiffre d'affaires et d'anciens états, pas avant le retrait | `src/main/resources/db/migration/V4.8.3__update_params.sql` ; `controller/MyBean.java:2433` ; `rest/service/impl/FlagService.java:265` et `:113` ; `rest/CustomRessource.java:39` |
| Montant retiré de l'état de TVA | `rest/service/impl/TvaDataServiceImpl.java:77` et `:103` ; `rest/service/impl/FlagService.java:113` ; `rest/service/impl/BalanceServiceImpl.java:144` |
| Deux modes au plus par vente | `rest/service/impl/SalesServiceImpl.java:4290` |
| Restes de moins de 5 F remis à zéro | `rest/service/impl/SalesServiceImpl.java:252` et `:307` |
| Annulation en négatif au jour même | `rest/service/impl/SalesServiceImpl.java:993` à `:1010` |
| Annulation datée, recul réglable | `rest/service/impl/SalesServiceImpl.java:437` et `:1243` ; `V8.7.9__annulation_datee.sql` |
| Treize chemins réécrivent des ventes closes | `src/main/resources/db/migration/V7.6.48__journal_mois_ventes_modifies.sql` |
| Empreintes chaînées existantes | `V7.6.49__journal_saisie_point_controle.sql` ; `util/vente/ControleChaine.java` |
| Billetage effacé à l'annulation de clôture | `rest/service/impl/CaisseServiceImpl.java:721` à `:732` |
| Validation de caisse sans écriture d'écart | `rest/service/impl/CaisseServiceImpl.java:757` ; `rest/service/impl/caisse/AnalyseEcartsCaisse.java:18` |
| Plafonds modifiés par un règlement | `bll/facture/reglementManager.java:1874` et `:2181` |
| Règlement d'organisme, facture mise à jour sur place | `bll/facture/reglementManager.java:1495` et `:1905` ; `rest/ReglementFactureRessource.java:303` |
| BL modifié sur place, avec journal avant et après | `rest/service/impl/EtatControlBonServiceImpl.java:1015` à `:1060` |
| BL annulé : inverse créé, ligne d'achat supprimée | `rest/service/impl/RetourFournisseurServiceImpl.java:462` à `:480` et `:553` |
| Frais d'expédition dans le HT | `V8.8.4__frais_expedition_grossiste.sql` |
| Règlement fournisseur et annulation | `rest/service/impl/achats/ReglementFournisseurServiceImpl.java:448` et `:656` |
| Avoir fournisseur | colonnes `str_REF_AVOIR`, `int_AVOIR_HT`, `dt_AVOIR` ; `rest/service/impl/PointageBLService.java:181` et `:415` |
| Poste et adresse dans le journal | `rest/service/impl/LogServiceImpl.java:93` |
| Clôtures de stock mensuelles gardées | `V6.9.2__valorisation_bascule_lecture_et_purge.sql:34` |
| Charges mensuelles saisies à la main | `rest/service/impl/PilotageCharges.java:49` |
| Ticket monnaie : utiliser et rembourser sont deux gestes | `rest/service/ticketmonnaie/TicketMonnaieService.java:49` à `:54` |

## Annexe C. Les sources du cadre

- Acte uniforme AUDCIF, articles 13 à 24, 34, 43 et 44 (site privé) : https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/16 , https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/20 et https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/22
- Avis techniques sur l'AUDCIF, OHADA : https://ohada.com/uploads/actualite/4422/Avis-techniques-relatifs-a-l-AUDCIF.pdf
- Plan de comptes révisé (non officiel) : https://plan-comptable-ohada.com/nouvelle-norme-2016/plan-comptable-syscohada-revise.pdf
- Code général des impôts 2025 : https://a-tla.org/cote-divoire/code-general-des-impots
- Mobile money et seuil de 250 000 F, DGI, analyse de l'annexe fiscale 2026 : https://www.dgi.gouv.ci/assets/documents/EBOOK/BODGI_2026/files/basic-html/page126.html
- Facture normalisée, questions officielles : https://www.fne.dgi.gouv.ci/faq.php
- Communiqué du 27/01/2026 : https://www.fne.dgi.gouv.ci/uploads/communiques/pdf_69793fb80d317_FIN_DE_L_USAGE_DE_LA_FACT_NOR_PHYSIQUE.pdf

**Ce que je n'ai pas pu vérifier.** Le texte officiel de l'AUDCIF ; l'arrêté sur la facture normalisée, dont le scan est illisible ; les formats d'import de Sage et Saari ; les modifications du Code général des impôts faites en 2026, autres que celle citée.
