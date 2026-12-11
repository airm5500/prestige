/* global Ext, valheight */

// Conteneur a onglets de la gestion des reserves.
//   - ALL             : tous les articles en reserve (vue historique)
//   - REAPPRO RESERVE : articles ou stock rayon > stock reserve (rayon -> reserve)
//   - REASSORT RAYON  : articles ou stock reserve > stock rayon (reserve -> rayon)
Ext.define('testextjs.view.stockmanagement.reserve.ReserveManager', {
    extend: 'Ext.tab.Panel',
    xtype: 'reservemanager',
    id: 'reservemanagerID',
    requires: [
        'testextjs.view.stockmanagement.reserve.ReserveGrid',
        'testextjs.view.stockmanagement.reserve.SuggestionsGrid',
        'testextjs.view.stockmanagement.reserve.HistoriqueGrid',
        'testextjs.view.stockmanagement.reserve.ListeReserveGrid',
        'testextjs.view.stockmanagement.reserve.MajRapideGrid',
        'testextjs.view.stockmanagement.reserve.MajRapidesPanel'
    ],
    title: 'Gestion des reserves',
    width: '98%',
    height: valheight,
    plain: true,
    maximizable: true,
    closable: false,
    frame: true,
    initComponent: function () {
        // Inject tab color CSS once
        if (!document.getElementById('reserve-tab-styles')) {
            var s = document.createElement('style');
            s.id = 'reserve-tab-styles';
            s.textContent = [
                '.tab-reappro.x-tab { background-color: #d97200 !important; border-color: #b05a00 !important; }',
                '.tab-reappro.x-tab .x-tab-inner, .tab-reappro.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-reappro.x-tab-active { background-color: #ff9500 !important; border-top: 3px solid #fff !important; }',
                '.tab-reassort.x-tab { background-color: #2a6b2e !important; border-color: #1a4a1e !important; }',
                '.tab-reassort.x-tab .x-tab-inner, .tab-reassort.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-reassort.x-tab-active { background-color: #3daa42 !important; border-top: 3px solid #fff !important; }',
                // Retour du 03/11 : classe repetee pour passer devant l'habillage commun des barres
                // (.mv-barre .x-btn.ordo-btn, fond clair) qui rendait le texte blanc invisible, survol compris.
                '.x-btn.btn-reappro-orange.btn-reappro-orange.btn-reappro-orange { background-color: #b45309 !important; background-image: none !important; border-color: #b05a00 !important; }',
                '.x-btn.btn-reappro-orange.btn-reappro-orange.btn-reappro-orange .x-btn-inner { color: #fff !important; font-weight: bold !important; }',
                '.x-btn.btn-reassort-green.btn-reassort-green.btn-reassort-green { background-color: #2e7d32 !important; background-image: none !important; border-color: #1a4a1e !important; }',
                '.x-btn.btn-reassort-green.btn-reassort-green.btn-reassort-green .x-btn-inner { color: #fff !important; font-weight: bold !important; }',
                // Onglet SUGGESTIONS : violet
                '.tab-suggestions.x-tab { background-color: #6a1b9a !important; border-color: #4a137a !important; }',
                '.tab-suggestions.x-tab .x-tab-inner, .tab-suggestions.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-suggestions.x-tab-active { background-color: #8e24aa !important; border-top: 3px solid #fff !important; }',
                '.x-btn.btn-suggestions-violet.btn-suggestions-violet.btn-suggestions-violet { background-color: #8e24aa !important; background-image: none !important; border-color: #4a137a !important; }',
                '.x-btn.btn-suggestions-violet.btn-suggestions-violet.btn-suggestions-violet .x-btn-inner { color: #fff !important; font-weight: bold !important; }',
                '.x-btn.btn-deja-traitee.btn-deja-traitee.btn-deja-traitee { background-color: #2a6b2e !important; background-image: none !important; border-color: #1a4a1e !important; }',
                '.x-btn.btn-deja-traitee.btn-deja-traitee.btn-deja-traitee .x-btn-inner { color: #fff !important; font-weight: bold !important; }',
                // Onglet HISTORIQUE : gris
                '.tab-historique.x-tab { background-color: #5f6368 !important; border-color: #3c4043 !important; }',
                '.tab-historique.x-tab .x-tab-inner, .tab-historique.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-historique.x-tab-active { background-color: #80868b !important; border-top: 3px solid #fff !important; }',
                // Pastille sur l'onglet ACTIF (copie isolee de la pastille des avoirs)
                '.reserve-pastille { display:inline-block; width:10px; height:10px; border-radius:50%; background:#fff; border:2px solid rgba(0,0,0,0.35); margin-right:7px; vertical-align:middle; box-shadow:0 0 0 2px rgba(255,255,255,0.65); animation:reservePastille 1.1s infinite; }',
                '@keyframes reservePastille { 0%,100% { transform:scale(1); opacity:1; } 50% { transform:scale(1.3); opacity:0.7; } }',
                '.reserve-tab-on-label { text-decoration:underline; text-underline-offset:3px; }',
                // Onglet LISTE RESERVE : sarcelle. Retours du 11/12 : le bleu nuit d'origine etait celui de l'onglet
                // selectionne (theme commun « ordo-onglets ») ; bord de la couleur du fond (pas de bord colore).
                '.tab-liste-reserve.x-tab { background-color: #00796b !important; border-color: #00796b !important; }',
                '.tab-liste-reserve.x-tab .x-tab-inner, .tab-liste-reserve.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-liste-reserve.x-tab-active { background-color: #2b5287 !important; border-top: 3px solid #fff !important; }',
                // Boutons inactifs de l'onglet LISTE RESERVE (rien a enregistrer) : grises mais lisibles (contraste >= 4,5)
                '.lr-grille .x-btn-disabled.x-btn-disabled, .mr-grille .x-btn-disabled.x-btn-disabled { opacity: 1 !important; }',
                '.lr-grille .x-btn-disabled.x-btn-disabled .x-btn-inner, .mr-grille .x-btn-disabled.x-btn-disabled .x-btn-inner { color: #4a5868 !important; }',
                // Onglet MAJ RAPIDES (plan du 08/12, point 4) : framboise. Retours du 11/12 : le brun se confondait avec
                // un onglet selectionne ; bord de la couleur du fond (pas de bord colore).
                '.tab-maj-rapide.x-tab { background-color: #ad1457 !important; border-color: #ad1457 !important; }',
                '.tab-maj-rapide.x-tab .x-tab-inner, .tab-maj-rapide.x-tab .x-tab-text { color: #fff !important; font-weight: bold !important; }',
                '.tab-maj-rapide.x-tab-active { background-color: #8d6e63 !important; border-top: 3px solid #fff !important; }'
            ].join('\n');
            document.head.appendChild(s);
        }

        // Met une pastille + libelle souligne sur l'onglet actif, libelle brut sur les autres.
        var updateReservePastille = function (tabPanel) {
            var active = tabPanel.getActiveTab();
            tabPanel.items.each(function (card) {
                var label = card.baseTitle || card.title;
                if (card === active) {
                    card.setTitle('<span class="reserve-pastille"></span><span class="reserve-tab-on-label">'
                            + label + '</span>');
                } else {
                    card.setTitle(label);
                }
            });
        };

        // Explication au survol de chaque onglet : phrase simple, en bleu et en gras, qui dit d'ou part le stock
        // et ou il arrive. Le style est en ligne pour rester prioritaire sur l'habillage de l'infobulle.
        var tip = function (texte) {
            return '<span style="color:#0b57d0;font-weight:bold;">' + texte + '</span>';
        };

        this.items = [
            {
                xtype: 'reservegrid', title: 'TOUT', baseTitle: 'TOUT', gridmode: 'ALL',
                tabConfig: {
                    tooltip: tip('Tous les articles suivis en reserve.<br>'
                            + 'Vue d\'ensemble : le rayon et la reserve sont affiches cote a cote.')
                }
            },
            {
                xtype: 'reservegrid', gridmode: 'REAPPRO',
                title: 'REAPPRO RESERVE (ENVOI EN RESERVE)', baseTitle: 'REAPPRO RESERVE (ENVOI EN RESERVE)',
                tabConfig: {
                    cls: 'tab-reappro',
                    tooltip: tip('On REMPLIT LA RESERVE avec le trop-plein du rayon.<br>'
                            + 'Le stock part DU RAYON &rarr; et arrive EN RESERVE.<br>'
                            + 'Articles proposes : ceux dont le rayon depasse le seuil reserve.')
                }
            },
            {
                xtype: 'reservegrid', gridmode: 'REASSORT',
                title: 'REASSORT RAYON (ENVOI EN RAYON)', baseTitle: 'REASSORT RAYON (ENVOI EN RAYON)',
                tabConfig: {
                    cls: 'tab-reassort',
                    tooltip: tip('On REGARNIT LE RAYON en puisant dans la reserve.<br>'
                            + 'Le stock part DE LA RESERVE &rarr; et arrive AU RAYON.<br>'
                            + 'Articles proposes : ceux dont le rayon est tombe au seuil mini.')
                }
            },
            {
                xtype: 'reservesuggestionsgrid', itemId: 'ongletSuggestions',
                title: 'SUGGESTIONS', baseTitle: 'SUGGESTIONS',
                tabConfig: {
                    cls: 'tab-suggestions',
                    tooltip: tip('Les suggestions enregistrees, a traiter ou deja traitees.<br>'
                            + 'Chaque suggestion garde la trace de ce qui a été proposé,<br>'
                            + 'de ce qui a été retenu et de ce qui a réellement été déplacé.')
                }
            },
            {
                xtype: 'reservehistoriquegrid', itemId: 'ongletHistorique',
                title: 'HISTORIQUE', baseTitle: 'HISTORIQUE',
                tabConfig: {
                    cls: 'tab-historique',
                    tooltip: tip('Tous les mouvements entre le rayon et la reserve.<br>'
                            + 'Rien n\'y est jamais supprime : une erreur se corrige<br>'
                            + 'par un mouvement inverse, qui s\'ajoute a la suite.')
                }
            },
            {
                /* 15/11 : premiere configuration de la reserve sur une longue liste de produits */
                xtype: 'reservelistegrid', itemId: 'ongletListe',
                title: 'LISTE RÉSERVE', baseTitle: 'LISTE RÉSERVE',
                tabConfig: {
                    cls: 'tab-liste-reserve',
                    tooltip: tip('Mettre en réserve une longue liste de produits en une fois.<br>'
                            + 'On coche, la capacité et le seuil sont proposés (VMJ),<br>'
                            + 'on enregistre une seule fois.')
                }
            },
            {
                /* plan du 08/12, point 4 : corriger vite le rayon et la reserve de quelques produits */
                /* demande du 11/12 : liste des MAJ enregistrees, saisie et detail (MajRapidesPanel) */
                xtype: 'reservemajrapidespanel', itemId: 'ongletMajRapide',
                title: 'MAJ RAPIDES', baseTitle: 'MAJ RAPIDES',
                tabConfig: {
                    cls: 'tab-maj-rapide',
                    tooltip: tip('Les MAJ rapides : chacun crée la sienne, la traite et la valide.<br>'
                            + 'On saisit le rayon OU la réserve, l\'autre se calcule :<br>'
                            + 'le total ne change jamais. Motif obligatoire, tout est tracé.')
                }
            }
        ];
        /* demande 60 : sans le droit « Voir les suggestions de reserve », pas d'onglet SUGGESTIONS. Droits pas encore
           connus (cas rare : lus a l'ouverture de l'application) : l'onglet est retire des leur arrivee. */
        var droitsReserve = window.PrestigeDroitsReserve;
        if (droitsReserve && droitsReserve.voirSuggestions() === false) {
            this.items = Ext.Array.filter(this.items, function (it) {
                return it.itemId !== 'ongletSuggestions';
            });
        }
        /* plan du 21/11, point 13 : sans le droit « Voir la liste réserve », pas d'onglet LISTE RÉSERVE */
        if (droitsReserve && droitsReserve.voirListe && droitsReserve.voirListe() === false) {
            this.items = Ext.Array.filter(this.items, function (it) {
                return it.itemId !== 'ongletListe';
            });
        }
        /* plan du 08/12, point 4 : l'onglet MAJ RAPIDES n'apparait qu'avec le droit « MAJ rapides de la réserve »
           confirme. Droits inconnus ou non lus (requete en echec) : pas d'onglet ; il est ajoute des que le droit est
           confirme (afterrender). Contre-verification Codex, point 5. */
        var aMajRapide = function () {
            return !!(droitsReserve && droitsReserve.majRapide && droitsReserve.majRapide() === true);
        };
        var configMajRapide = Ext.Array.findBy(this.items, function (it) {
            return it.itemId === 'ongletMajRapide';
        });
        if (!aMajRapide()) {
            this.items = Ext.Array.filter(this.items, function (it) {
                return it.itemId !== 'ongletMajRapide';
            });
        }
        // Chargement pilote UNIQUEMENT ici. Les grilles ne se chargent plus d'elles-memes a
        // l'affichage : leur chargement automatique se cumulait avec celui declenche au
        // changement d'onglet, et la meme requete partait deux fois.
        var chargerOnglet = function (card) {
            if (card && card.reloadGrid) {
                card.reloadGrid();
            }
        };

        // Onglet a ouvrir, pose par l'appelant (la cloche notamment). Sans cela le premier
        // onglet s'affichait, lancait SA requete, et on basculait ensuite sur SUGGESTIONS : deux
        // chargements pour un seul besoin.
        var ongletDemande = {SUGGESTIONS: 'ongletSuggestions', HISTORIQUE: 'ongletHistorique'}[
                window.PRESTIGE_RESERVE_ONGLET];
        if (ongletDemande) {
            // Index deduit de la liste plutot que fige : ajouter ou deplacer un onglet demain ne
            // doit pas ouvrir le mauvais.
            for (var i = 0; i < this.items.length; i++) {
                if (this.items[i].itemId === ongletDemande) {
                    this.activeTab = i;
                    break;
                }
            }
        }
        window.PRESTIGE_RESERVE_ONGLET = null;

        this.listeners = {
            tabchange: function (tabPanel, newCard) {
                chargerOnglet(newCard);
                updateReservePastille(tabPanel);
            },
            afterrender: function (tabPanel) {
                updateReservePastille(tabPanel);
                if (droitsReserve && droitsReserve.voirSuggestions() === null) {
                    droitsReserve.charger(function () {
                        Ext.each([['#ongletSuggestions', droitsReserve.voirSuggestions()],
                            ['#ongletListe', droitsReserve.voirListe ? droitsReserve.voirListe() : null]], function (c) {
                            var onglet = tabPanel.isDestroyed ? null : tabPanel.down(c[0]);
                            if (onglet && c[1] === false) {
                                if (tabPanel.getActiveTab() === onglet) {
                                    tabPanel.setActiveTab(0);
                                }
                                tabPanel.remove(onglet);
                            }
                        });
                    });
                }
                if (droitsReserve && droitsReserve.charger && !aMajRapide()) {
                    droitsReserve.charger(function () {
                        if (aMajRapide() && !tabPanel.isDestroyed && !tabPanel.down('#ongletMajRapide')) {
                            tabPanel.add(configMajRapide);
                            updateReservePastille(tabPanel);
                        }
                    });
                }
                // Le premier onglet affiche n'a pas recu d'evenement de changement : on le charge ici.
                Ext.defer(function () {
                    chargerOnglet(tabPanel.getActiveTab());
                }, 1);
            }
        };
        this.callParent();
    }
});
