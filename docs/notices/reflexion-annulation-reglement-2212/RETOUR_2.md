# Contre-analyse du rapport du 22/12

**Avis : retenir la contre-passation, refuser la mise en œuvre telle que décrite.** Le rapport confond encore trois opérations différentes : corriger une créance, corriger un encaissement et déplacer de l’argent. Cette confusion peut produire une caisse fausse avec une annulation parfaitement autorisée et tracée.

Références abrégées : RM = `reglementManager.java`, SI = `rest/service/impl/`.

## 1. Objections bloquantes

| Objection | Preuve et conséquence | Correction proposée |
|---|---|---|
| **Argent conservé sans affectation** | §5. Un chèque encaissé de 100 000 F, réimputé pour 75 000 F, laisse 25 000 F appartenant au payeur. Le rapport les fait disparaître des règlements. | Exiger une réaffectation intégrale, une restitution justifiée ou un crédit nominatif. À défaut, bloquer. |
| **Annulation partielle d’un chèque groupé** | §3. Annuler 180 000 F sur un chèque encaissé de 500 000 F laisse 320 000 F enregistrés pour 500 000 F réellement reçus. Un rejet bancaire concerne normalement le chèque entier. | Identifier le versement commun. Rejet global obligatoire. Réaffectation partielle uniquement à total conservé. |
| **Fausse régularisation de caisse** | §5 et A9. Un manquant de 50 000 F peut provenir d’un vol indépendant. Il peut aussi avoir déjà été expliqué ou compensé. | Rapprocher chaque correction d’un écart identifié, encore disponible. Interdire sa double utilisation. Ne jamais modifier la clôture originale. |
| **Transaction prétendument indivisible** | RM:1940-1959 peut retourner un dossier malgré un échec. RM:2467-2469 et 2627-2629 absorbent les exceptions. Le lot 2 permet d’annuler avant que le lot 3 permette de refaire. | Livrer ensemble annulation, réimputation et contrôles. Transaction unique, verrouillage de toutes les écritures concernées, unicité de l’inversion et abandon intégral sur erreur. |
| **Historique incohérent** | Annexe B. Dix dossiers annoncés avec ventilation discordante. B1 et B3 montrent des mécanismes capables de fausser les soldes. | Refuser automatiquement toute incohérence entre dossier, bons, facture, groupe et mouvement, même au titulaire. Prévoir un rapprochement supervisé distinct. |
| **Carnets incompatibles avec la règle générale** | SI/ReglementServiceImpl:531-562 modifie directement le compte et crée un carnet sans ventilation de facture par bon dans cette méthode. Le §5 refuse pourtant les règlements sans détail. | Définir une inversion propre au carnet, avec restauration du compte et identification du type d’opération. |
| **Fournisseurs : fausse rentrée d’argent** | SI/achats/ReglementFournisseurServiceImpl:631-641 génère automatiquement une entrée si un mouvement existe. Le lot 5 conserve ce danger. | Exiger la preuve du retour effectif des espèces ou traiter séparément une sortie fictive. |

### Le mouvement négatif ne garantit aucunement des états justes

- **Billetage.** SI/BilletageServiceImpl:81 additionne par utilisateur et heure de création. RM:2073 attribue le mouvement à l’utilisateur courant. Une correction validée par l’adjoint peut tomber dans son tiroir. Identifier explicitement la session de caisse concernée.
- **Balance.** SI/BalanceServiceImpl:112 additionne les montants mais compte chaque ligne. Une annulation augmente donc le nombre d’opérations. Distinguer encaissements, inversions et net.
- **Ticket Z.** SI/GenerateTicketServiceImpl:3988-4007 classe les règlements selon leur type. Un type inconnu peut devenir une entrée. TicketZCalculs:34 additionne règlements et sorties. Écrire simultanément une inversion et une sortie déduit deux fois.
- **Exports.** SI/ErpServiceImpl:375 exige une correspondance dossier, règlement et organisme. Une régularisation isolée peut disparaître de l’export.

**Correction commune :** distinguer montant annulé, variation du tiroir et variation de créance. Une régularisation historique doit être visible dans les états financiers, avec effet physique nul. Archiver les éditions clôturées.

## 2. Objections importantes — les dix garde-fous attaqués

| Garde-fou du §6 | Contournement | Correction |
|---|---|---|
| Deux personnes | Titulaire exempté, complicité possible | Revue indépendante des exceptions du titulaire. |
| Manquant obligatoire | Vol masqué par un faux doublon | Exiger également la preuve du versement réel. |
| Écart affiché | Annuler puis ressaisir séparément | Rapprocher aussi les opérations indépendantes. |
| Demande en attente | Facture réglée entre-temps | Recontrôler tous les soldes à validation. |
| Reçu signé | Signature inventée ou bénéficiaire fictif | Vérifier qualité, identité et disponibilité des espèces. |
| Référence du rejet | Référence inventée ou réutilisée | Conserver l’avis bancaire et contrôler son unicité. |
| Annulation puis suppression | La fraude est seulement constatée après coup | Droit distinct, conservation des pièces et justification préalable. |
| Code ressaisi | Code partagé | Comptes individuels et identification du véritable valideur. |
| Titulaire après 30 jours | Date métier manipulable | Calculer depuis l’horodatage serveur initial. |
| Contrôle serveur | Anciennes routes ou autres circuits oubliés | Centraliser les autorisations et contrôler chaque point d’entrée. |

Autres objections importantes :

- **Plafonds.** RM:1558-1567, 2181-2208. Les diminutions sont conditionnelles et mensuelles. Restaurer décembre pour un règlement de novembre peut bloquer injustement l’assuré. Enregistrer compteur, période, variation et disponibilité.
- **Date.** Annuler puis refaire avec une ancienne date peut modifier le pilotage passé. Séparer date bancaire et date de comptabilisation.
- **Trace unique.** §5 ne garantit ni immuabilité ni conservation des justificatifs, refus et validations. Imposer une référence commune et un historique non modifiable.
- **Suppression et FNE.** Un solde net nul ne suffit pas à autoriser toute suppression. Conserver les relations historiques et vérifier séparément les conditions de l’avoir.

## 3. Vérification exhaustive des annexes A et B

| Repère | Verdict après lecture du code |
|---|---|
| A1 | Messages et absence de route dans les trois ressources confirmés. Absence absolue dans tout Prestige non démontrée. |
| A2 | **Exagéré.** RM:1474 définit la procédure. Seuls les appels groupés apparaissent à 2466 et 2625. Plafonds conditionnels. |
| A3 | Confirmé, notamment SI/ReglementServiceImpl:516-518, 598-600 et 319. |
| A4 | Confirmé pour l’absence d’identifiant commun de versement dans ces méthodes. |
| A5 | Confirmé localement. Session vérifiée à 321 et 410, caisse aux lignes annoncées. |
| A6 | Confirmé. Entrée conditionnelle, sans motif ni droit dédié visible. |
| A7 | Confirmé. SalesServiceImpl:735 filtre explicitement les montants positifs. Une inversion négative seule ne débloquera rien. |
| A8 | Confirmé sous réserve que le contexte fournisse effectivement poste et adresse. |
| A9 | Confirmé. |
| A10 | Confirmé pour le refus de réouverture. Cela ne garantit pas l’immuabilité des réimpressions. |
| A11 | **Faux.** DashBoardServiceImpl:170-179 restitue des lignes avec le reste actuel. PilotageSql:264-271 utilise la date métier et compte les inversions. |
| A12 | Confirmé par la migration, sous réserve de son application effective. |
| B1 | Confirmé statiquement par RM:2588 puis 2603. |
| B2 | Confirmé lorsque `intPAYE` est positif. |
| B3 | Confirmé pour la branche concernée, RM:2309-2310 et 2407-2424. |
| B4 | **Non démontré.** Appels confirmés. Définition SQL du `COMMIT` introuvable dans les fichiers versionnés examinés. |
| B5 | Montant total confirmé, diminution conditionnelle. |
| B6 | Absence de verrou explicite confirmée. RM:1502 prévoit cependant un montant de remplacement. F6 existe. |
| B7 | Confirmé pour `MvtTransaction`, RM:2661-2698 contre 2739. |
| B8 | Confirmé comme A3. |
| B9 | Risque confirmé par les lignes citées. |

Les comptages de base restent non vérifiés. **Erreur mineure :** les cinq modes totalisent 1 360 règlements, contre 1 361 annoncés. Les autres calculs élémentaires sont justes. Les tests annoncent quatre réponses de caisse pour cinq situations.

## 4. Les huit décisions

| Décision | Avis |
|---|---|
| 1. Périmètre | **Non.** Tiers payants d’abord. Carnets après définition de leurs règles propres. |
| 2. Validation | **Oui, sous conditions.** Étendre le double contrôle aux restitutions et réaffectations sensibles. |
| 3. Délai | **Oui.** Trente jours depuis la saisie réelle. |
| 4. Après clôture | **Oui.** Rapprochement obligatoire avec l’écart historique. |
| 5. Bon isolé | **Oui.** À condition de justifier chaque franc conservé. |
| 6. Plafonds | **Oui, sous conditions.** Respecter la période et traiter les anciens écarts séparément. |
| 7. Alertes | **Oui.** Ajouter les annulations suivies de suppression. |
| 8. Historique | **Non en l’état.** Autoriser uniquement les dossiers intégralement reconstituables. |

**Pour une petite officine**, supprimer le commentaire obligatoire pour les motifs standards suffisamment documentés, les suggestions approximatives de chèques groupés et les validations multiples sans risque financier. Garder un seul écran, un état quotidien et des contrôles stricts sur l’argent.

*Lecture statique exclusivement. Aucun fichier modifié, aucun build, serveur ou test lancé.*