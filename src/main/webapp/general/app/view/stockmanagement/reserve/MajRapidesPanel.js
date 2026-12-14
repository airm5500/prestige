/* global Ext, PrestigeChargement, PrestigeToast */

/*
 * Demande du 11/12 : les MAJ rapides de la reserve deviennent des documents enregistres, comme une commande.
 * Pres de 550 produits a mettre en place : chacun cree sa MAJ sur son poste, la traite et la valide ; une MAJ en cours
 * se reprend d'un autre poste par son auteur ; les autres la consultent.
 *
 * L'onglet MAJ RAPIDES s'ouvre sur la LISTE des MAJ (periode, operateur, etat ; paginee) :
 *  - « Nouvelle MAJ » ouvre la SAISIE (MajRapideGrid liee a la MAJ : chaque ligne est enregistree au serveur) ;
 *  - « Consulter » (double-clic) : la saisie pour l'auteur d'une MAJ en cours (« Reprendre »), sinon le DETAIL en
 *    lecture seule (operateur, date et heure de validation par ligne) ;
 *  - « Imprimer » : PDF des MAJ cochees ; « Créer un inventaire » : produits des MAJ cochees, sans doublon ;
 *  - « Annuler la MAJ » (droit P_RESERVE_MAJ_RAPIDE_ANNULER) : mouvements inverses, tout ou rien ; confirmation dans le
 *    bouton (regle du projet : pas de fenetre surgissante).
 * Demande du 12/12 (ferke) : « Mise en place (import) » importe un fichier (CSV ou Excel) des anciennes fiches de
 * reserve « R… » / « RV … » et ouvre la MISE EN PLACE (MiseEnPlaceGrid) ; colonne « Type » dans la liste ; « Reprendre »
 * ou « Consulter » une mise en place ouvre sa carte.
 */
Ext.define('testextjs.view.stockmanagement.reserve.MajRapidesPanel', {
    extend: 'Ext.panel.Panel',
    xtype: 'reservemajrapidespanel',
    requires: ['testextjs.view.stockmanagement.reserve.MajRapideGrid',
        'testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid', 'testextjs.view.commun.ChampPeriode'],
    layout: 'card',
    border: false,
    cls: 'ml-panneau',

    statics: {
        BASE: '../api/v1/reserve/maj-rapides',
        ETATS: {EN_COURS: 'En cours', VALIDEE: 'Validée', ANNULEE: 'Annulée'},
        LIGNES: {A_VALIDER: 'À valider', VALIDEE: 'Validée', ANNULEE: 'Annulée', ECHEC: 'Échec', REPRISE: 'Échec repris'}
    },

    initComponent: function () {
        var me = this, S = testextjs.view.stockmanagement.reserve.MajRapidesPanel;
        var aujourdhui = new Date(), debut = Ext.Date.add(aujourdhui, Ext.Date.DAY, -30);

        me.listeStore = new Ext.data.Store({
            fields: [{name: 'id', type: 'int'}, 'dtCreation', 'statut', 'userId', 'operateur', 'motif',
                {name: 'nbLignes', type: 'int'}, {name: 'nbValidees', type: 'int'},
                {name: 'nbEchecs', type: 'int'}, {name: 'nbReprises', type: 'int'}, 'dtValidation', 'dtAnnulation',
                'annulePar', 'motifAnnulation', {name: 'modifiable', type: 'boolean'}, 'type', 'inventaireId', 'inventaire'],
            pageSize: 25, remoteSort: false,
            proxy: {type: 'ajax', url: S.BASE, reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    /* la selection ne garde jamais des MAJ d'avant le rechargement (statut perime) */
                    var l = me.down('#mlListe');
                    if (l && l.getSelectionModel().getCount()) {
                        l.getSelectionModel().deselectAll();
                    }
                    var f = function (id) {
                        var c = me.down('#' + id);
                        return c ? c.getValue() : null;
                    };
                    var d = f('mlDu'), a = f('mlAu');
                    st.getProxy().extraParams = {
                        dtStart: d ? Ext.Date.format(d, 'Y-m-d') : '',
                        dtEnd: a ? Ext.Date.format(a, 'Y-m-d') : '',
                        userId: f('mlOperateur') || '',
                        statut: f('mlStatut') || ''
                    };
                },
                load: function () {
                    me.majBoutons();
                }
            }
        });
        me.operateurs = new Ext.data.Store({fields: ['id', 'nom'], data: []});
        me.detailStore = new Ext.data.Store({
            fields: ['ligneId', 'id', 'cip', 'designation', 'rayonVu', 'reserveVu', {name: 'rayon', useNull: true},
                {name: 'reserve', useNull: true}, 'motif', 'commentaire', 'statut', 'etat', 'dtValidation',
                'validePar', 'sens', {name: 'qte', useNull: true}],
            data: []
        });

        var texte = function (v) {
            return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
        };
        var etat = function (v) {
            var c = {EN_COURS: '#8a5a00', VALIDEE: '#1b5e20', ANNULEE: '#b42318'}[v] || '#4a5868';
            return '<span class="ml-etat ml-etat-' + texte(v) + '" style="color:' + c + ';font-weight:bold">'
                    + texte(S.ETATS[v] || v) + '</span>';
        };

        var liste = {
            xtype: 'gridpanel', itemId: 'mlListe', store: me.listeStore, columnLines: true, cls: 'mr-grille',
            selModel: Ext.create('Ext.selection.CheckboxModel', {mode: 'SIMPLE', checkOnly: false}),
            viewConfig: {emptyText: 'Aucune MAJ rapide sur cette période. « Nouvelle MAJ » pour en créer une.',
                deferEmptyText: false},
            columns: [
                {header: 'N°', dataIndex: 'id', width: 60, align: 'right'},
                {header: 'Type', dataIndex: 'type', width: 110, renderer: function (v) {
                        return v === 'MISE_EN_PLACE' ? 'Mise en place' : 'MAJ';
                    }},
                {header: 'Créée le', dataIndex: 'dtCreation', width: 120},
                {header: 'Opérateur', dataIndex: 'operateur', flex: 1, minWidth: 140, renderer: texte},
                {header: 'État', dataIndex: 'statut', width: 90, renderer: etat},
                /* cahier des charges du 13/12 : MAJ ecrite par la cloture d'un inventaire */
                {header: 'Origine', dataIndex: 'inventaire', width: 250, renderer: function (v, m, r) {
                        if (!r.get('inventaireId')) {
                            return '';
                        }
                        var d = String(r.get('dtCreation') || ''), j = d.substring(0, 10), h = d.substring(11, 16);
                        var t = 'Inventaire « ' + (v || '') + ' », clôturé le ' + j + (h ? ' à ' + h : '');
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(t)) + '"';
                        return '<span class="ml-badge-inventaire" style="display:inline-block;padding:1px 7px;'
                                + 'border-radius:9px;background:#e8eef8;color:#1f3b63;font-size:11px">'
                                + texte(t) + '</span>';
                    }},
                {header: 'Produits', dataIndex: 'nbLignes', width: 120, renderer: function (v, m, r) {
                        var e = r.get('nbEchecs');
                        return v + ' (' + r.get('nbValidees') + ' traité' + (r.get('nbValidees') > 1 ? 's' : '') + ')'
                                + (e > 0 ? ' · <span class="ml-echecs">' + e + ' échec' + (e > 1 ? 's' : '') + '</span>' : '');
                    }},
                {header: 'Dernière validation', dataIndex: 'dtValidation', width: 135},
                {header: 'Motif proposé', dataIndex: 'motif', flex: 1, minWidth: 140, renderer: texte},
                {header: 'Annulation', dataIndex: 'dtAnnulation', flex: 1, minWidth: 160, renderer: function (v, m, r) {
                        return v ? texte(v + ' · ' + r.get('annulePar')
                                + (r.get('motifAnnulation') ? ' · ' + r.get('motifAnnulation') : '')) : '';
                    }}
            ],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'mlFiltres', items: [
                        {xtype: 'datefield', itemId: 'mlDu', fieldLabel: 'Du', labelWidth: 22, width: 135,
                            format: 'd/m/Y', value: debut, maxValue: aujourdhui},
                        {xtype: 'datefield', itemId: 'mlAu', fieldLabel: 'au', labelWidth: 20, width: 133,
                            format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                            plugins: [{ptype: 'champperiode', debut: 'mlDu', declencher: 'mlChercher',
                                    libelle: 'Période', largeur: 230}]},
                        {xtype: 'combo', itemId: 'mlOperateur', fieldLabel: 'Opérateur', labelWidth: 62, width: 240,
                            store: me.operateurs, queryMode: 'local', displayField: 'nom', valueField: 'id',
                            editable: false, emptyText: 'Tous', matchFieldWidth: false, listConfig: {minWidth: 180},
                            listeners: {select: function () {
                                    me.chercher();
                                }}},
                        {xtype: 'combo', itemId: 'mlStatut', fieldLabel: 'État', labelWidth: 30, width: 140,
                            editable: false, queryMode: 'local', value: '',
                            store: [['', 'Tous'], ['EN_COURS', 'En cours'], ['VALIDEE', 'Validée'], ['ANNULEE', 'Annulée'],
                                ['ECHECS', 'Avec échecs']],
                            listeners: {select: function () {
                                    me.chercher();
                                }}},
                        {xtype: 'button', itemId: 'mlChercher', text: 'Rechercher', handler: function () {
                                me.chercher();
                            }},
                        '->',
                        {xtype: 'button', itemId: 'mlMiseEnPlace', text: 'Mise en place (import)',
                            tooltip: 'Importer un fichier CSV ou Excel des fiches de réserve R… / RV … (par exemple'
                                    + ' l\'export des produits d\'un emplacement)', handler: function (b) {
                                me.choisirFichier(b);
                            }},
                        {xtype: 'button', itemId: 'mlNouvelle', text: 'Nouvelle MAJ', cls: 'mr-valider',
                            scale: 'medium', handler: function (b) {
                                me.nouvelle(b);
                            }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'top', itemId: 'mlActions', items: [
                        {xtype: 'button', itemId: 'mlConsulter', text: 'Consulter', disabled: true, handler: function () {
                                me.consulter(me.selection()[0]);
                            }},
                        {xtype: 'button', itemId: 'mlImprimer', text: 'Imprimer', disabled: true, handler: function () {
                                me.imprimer(me.selection());
                            }},
                        {xtype: 'button', itemId: 'mlReprendre', text: 'Reprendre les échecs', disabled: true,
                            tooltip: 'Les lignes refusées d\'une MAJ fermée, dans une nouvelle MAJ', handler: function (b) {
                                me.reprendreEchecs(b);
                            }},
                        '-',
                        {xtype: 'textfield', itemId: 'mlInventaireMotif', emptyText: 'Motif de l\'inventaire',
                            width: 200, maxLength: 200, enforceMaxLength: true},
                        {xtype: 'button', itemId: 'mlInventaire', text: 'Créer un inventaire', disabled: true,
                            handler: function (b) {
                                me.inventaire(b);
                            }},
                        '-',
                        {xtype: 'textfield', itemId: 'mlMotifAnnulation', emptyText: 'Motif de l\'annulation',
                            width: 180, maxLength: 255, enforceMaxLength: true, hidden: true},
                        {xtype: 'button', itemId: 'mlAnnuler', text: 'Annuler la MAJ', disabled: true, hidden: true,
                            cls: 'mr-annuler', handler: function (b) {
                                me.annulerMaj(b);
                            }},
                        {xtype: 'button', itemId: 'mlAnnulerNon', text: 'Non', hidden: true, handler: function () {
                                me.annulerMajAbandon();
                            }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'bottom', items: [
                        {xtype: 'tbtext', itemId: 'mlMessage', flex: 1, text: ''}
                    ]
                }, {
                    xtype: 'pagingtoolbar', dock: 'bottom', itemId: 'mlPages', store: me.listeStore, displayInfo: true,
                    displayMsg: 'MAJ {0} à {1} sur {2}', emptyMsg: 'Aucune MAJ'
                }],
            listeners: {
                afterrender: function (g) {
                    if (window.PrestigeEntetes) {
                        PrestigeEntetes.suivre(g);
                        /* carte cachee au rendu (en-tetes de largeur nulle) : ajustee quand elle s'affiche */
                        g.on('activate', function () {
                            Ext.defer(PrestigeEntetes.ajuster, 50, null, [g]);
                        });
                    }
                },
                selectionchange: function () {
                    me.annulerMajAbandon();
                    me.majBoutons();
                },
                itemdblclick: function (v, rec) {
                    me.consulter(rec);
                }
            }
        };

        var saisie = {xtype: 'reservemajrapidegrid', itemId: 'mrPanier', panneau: me};

        var detail = {
            xtype: 'gridpanel', itemId: 'mrDetail', store: me.detailStore, columnLines: true, cls: 'mr-grille',
            viewConfig: {emptyText: 'Aucun produit dans cette MAJ.', deferEmptyText: false},
            columns: [
                {header: 'CIP', dataIndex: 'cip', width: 80},
                {header: 'Désignation', dataIndex: 'designation', flex: 2, minWidth: 160, renderer: texte},
                {header: 'Rayon<br>avant', dataIndex: 'rayonVu', width: 64, align: 'center'},
                {header: 'Réserve<br>avant', dataIndex: 'reserveVu', width: 70, align: 'center'},
                {header: 'Nouvelle<br>réserve', dataIndex: 'reserve', width: 76, align: 'center', renderer: texte},
                {header: 'Nouveau<br>rayon', dataIndex: 'rayon', width: 72, align: 'center', renderer: texte},
                {header: 'Mouvement', dataIndex: 'sens', width: 130, renderer: function (v, m, r) {
                        return v ? texte(v + ' : ' + r.get('qte')) : '';
                    }},
                {header: 'Motif', dataIndex: 'motif', width: 150, renderer: texte},
                {header: 'Commentaire', dataIndex: 'commentaire', flex: 1, minWidth: 110, renderer: texte},
                {header: 'État', dataIndex: 'statut', width: 150, renderer: function (v, m, r) {
                        var t = S.LIGNES[v] || v || '';
                        if (r.get('etat')) {
                            m.tdAttr = 'data-qtip="' + texte(texte(r.get('etat'))) + '"';
                            t += ' · ' + r.get('etat');
                        }
                        return texte(t);
                    }},
                {header: 'Validé par', dataIndex: 'validePar', width: 130, renderer: texte},
                {header: 'Validé le', dataIndex: 'dtValidation', width: 120}
            ],
            listeners: {
                afterrender: function (g) {
                    if (window.PrestigeEntetes) {
                        PrestigeEntetes.suivre(g);
                        /* carte cachee au rendu (en-tetes de largeur nulle) : ajustee quand elle s'affiche */
                        g.on('activate', function () {
                            Ext.defer(PrestigeEntetes.ajuster, 50, null, [g]);
                        });
                    }
                }
            },
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'button', itemId: 'mdRetour', text: '← Liste des MAJ', handler: function () {
                                me.afficherListe();
                            }},
                        {xtype: 'tbtext', itemId: 'mdTitre', text: ''},
                        '->',
                        {xtype: 'button', itemId: 'mdImprimer', text: 'Imprimer', handler: function () {
                                if (me.detailId) {
                                    me.imprimer([me.detailId]);
                                }
                            }}
                    ]
                }]
        };

        var miseEnPlace = {xtype: 'reservemiseenplacegrid', itemId: 'mpCarte', panneau: me};

        me.items = [liste, saisie, detail, miseEnPlace];

        if (!document.getElementById('ml-style')) {
            var s = document.createElement('style');
            s.id = 'ml-style';
            s.textContent = '.ml-message-erreur{color:#b42318;font-weight:bold}.ml-message-ok{color:#1b5e20;font-weight:bold}'
                    + '.ml-echecs{color:#b42318;font-weight:bold}';
            document.head.appendChild(s);
        }
        me.callParent();
    },

    /** Appele par le gestionnaire a l'ouverture de l'onglet. */
    reloadGrid: function () {
        var me = this, carte = me.getLayout().getActiveItem();
        if (carte && carte.itemId === 'mrPanier') {
            carte.reloadGrid();
            return;
        }
        if (carte && carte.itemId === 'mrDetail') {
            return;
        }
        if (carte && carte.itemId === 'mpCarte') {
            carte.reloadGrid();
            return;
        }
        me.chargerOperateurs();
        me.listeStore.loadPage(1);
    },

    chargerOperateurs: function () {
        var me = this;
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/operateurs', method: 'GET',
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                me.operateurs.loadData([{id: '', nom: 'Tous'}].concat(r.data || []));
            }
        });
    },

    chercher: function () {
        this.listeStore.loadPage(1);
    },

    selection: function () {
        return this.down('#mlListe').getSelectionModel().getSelection();
    },

    message: function (texte, ok) {
        var t = this.down('#mlMessage');
        if (t) {
            t.setText(texte ? '<span class="' + (ok ? 'ml-message-ok' : 'ml-message-erreur') + '">'
                    + Ext.String.htmlEncode(texte) + '</span>' : '');
        }
    },

    majBoutons: function () {
        var me = this, sel = me.selection(), un = sel.length === 1;
        var droits = window.PrestigeDroitsReserve, peutAnnuler = !!(droits && droits.majRapideAnnuler
                && droits.majRapideAnnuler() === true);
        var consulter = me.down('#mlConsulter');
        consulter.setDisabled(!un);
        consulter.setText(un && sel[0].get('modifiable') ? 'Reprendre' : 'Consulter');
        me.down('#mlImprimer').setDisabled(!sel.length);
        var reprendre = me.down('#mlReprendre'), echecs = un ? sel[0].get('nbEchecs') : 0;
        reprendre.setDisabled(!(un && echecs > 0 && sel[0].get('statut') !== 'EN_COURS'));
        reprendre.setText('Reprendre les échecs' + (un && echecs > 0 ? ' (' + echecs + ')' : ''));
        me.down('#mlInventaire').setDisabled(!sel.length);
        var annuler = me.down('#mlAnnuler');
        annuler.setVisible(peutAnnuler);
        me.down('#mlMotifAnnulation').setVisible(peutAnnuler);
        annuler.setDisabled(!(un && sel[0].get('statut') !== 'ANNULEE' && !sel[0].get('inventaireId')));
    },

    /** Reponse d'une requete : objet JSON, ou message d'erreur lisible. */
    lire: function (ok, resp) {
        var r = resp && Ext.decode(resp.responseText, true);
        if (!r) {
            return {success: false, msg: 'Pas de réponse du serveur : réessayez.'};
        }
        if (!ok && r.success !== false) {
            r.success = false;
        }
        return r;
    },

    nouvelle: function (b) {
        var me = this, fin = PrestigeChargement.occuper(b, 'Création');
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE, method: 'POST', jsonData: {},
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success || !r.id) {
                    fin('Échec', false);
                    me.message(r.msg || r.message || 'Création refusée.', false);
                    return;
                }
                fin('MAJ n° ' + r.id, true);
                me.ouvrirSaisie(r.id);
            }
        });
    },

    consulter: function (rec) {
        if (!rec) {
            return;
        }
        if (rec.get('type') === 'MISE_EN_PLACE') {
            this.ouvrirMiseEnPlace(rec.get('id'));
        } else if (rec.get('modifiable')) {
            this.ouvrirSaisie(rec.get('id'));
        } else {
            this.ouvrirDetail(rec.get('id'));
        }
    },

    /** Saisie liee a la MAJ : ses lignes a valider sont rechargees (reprise d'un autre poste). */
    ouvrirSaisie: function (id) {
        var me = this, panier = me.down('#mrPanier');
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/' + id, method: 'GET',
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    me.message(r.msg || r.message || 'MAJ introuvable.', false);
                    return;
                }
                if (!r.modifiable) {
                    me.montrerDetail(r);
                    return;
                }
                me.message('');
                me.getLayout().setActiveItem(panier);
                panier.ouvrir(r);
            }
        });
    },

    /** Mise en place : sa carte (modifiable par son auteur tant qu'elle est en cours, sinon en lecture). */
    ouvrirMiseEnPlace: function (id, ignorees) {
        var me = this, carte = me.down('#mpCarte');
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid.BASE + '/' + id, method: 'GET',
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    me.message(r.msg || r.message || 'Mise en place introuvable.', false);
                    return;
                }
                me.message('');
                me.getLayout().setActiveItem(carte);
                carte.ouvrir(r, ignorees);
            }
        });
    },

    /** « Mise en place (import) » : choix du fichier (CSV ou Excel), lu dans le navigateur puis envoye. */
    choisirFichier: function (b) {
        var me = this, input = document.getElementById('ml-fichier-mise-en-place');
        if (!input) {
            input = document.createElement('input');
            input.type = 'file';
            input.id = 'ml-fichier-mise-en-place';
            input.accept = '.csv,.txt,.xlsx,.xls';
            input.style.display = 'none';
            document.body.appendChild(input);
        }
        input.value = '';
        input.onchange = function () {
            var f = input.files && input.files[0];
            if (f) {
                me.importer(b, f);
            }
        };
        input.click();
    },

    importer: function (b, fichier) {
        var me = this, lecteur = new FileReader();
        var fin = PrestigeChargement.occuper(b, 'Import');
        lecteur.onerror = function () {
            fin('Échec', false);
            me.message('Fichier illisible.', false);
        };
        lecteur.onload = function () {
            Ext.Ajax.request({
                url: testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid.BASE + '/import', method: 'POST',
                jsonData: {nom: fichier.name, contenu: lecteur.result}, timeout: 600000,
                callback: function (opt, ok, resp) {
                    var r = me.lire(ok, resp);
                    if (!r.success || !r.id) {
                        fin('Refusé', false);
                        var ign = (r.ignorees || []).length;
                        me.message((r.msg || r.message || 'Import refusé.')
                                + (ign ? ' Exemple : ligne ' + r.ignorees[0].ligne + ', ' + r.ignorees[0].raison : ''),
                                false);
                        return;
                    }
                    fin(r.lignes + ' fiche' + (r.lignes > 1 ? 's' : '') + ' R', true);
                    me.ouvrirMiseEnPlace(r.id, r.ignorees || []);
                }
            });
        };
        lecteur.readAsDataURL(fichier);
    },

    ouvrirDetail: function (id) {
        var me = this;
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/' + id, method: 'GET',
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    me.message(r.msg || r.message || 'MAJ introuvable.', false);
                    return;
                }
                me.montrerDetail(r);
            }
        });
    },

    montrerDetail: function (r) {
        var me = this, S = testextjs.view.stockmanagement.reserve.MajRapidesPanel;
        me.detailId = r.id;
        me.detailStore.loadData(r.lignes || []);
        me.down('#mdTitre').setText('<b>MAJ n° ' + r.id + '</b> · ' + Ext.String.htmlEncode(r.operateur || '')
                + ' · créée le ' + Ext.String.htmlEncode(r.dtCreation || '') + ' · '
                + Ext.String.htmlEncode(S.ETATS[r.statut] || r.statut)
                + (r.dtAnnulation ? ' le ' + Ext.String.htmlEncode(r.dtAnnulation) + ' par '
                        + Ext.String.htmlEncode(r.annulePar || '') : ''));
        me.getLayout().setActiveItem(me.down('#mrDetail'));
    },

    /** Retour a la liste (la MAJ en cours reste en cours, reprise possible). */
    afficherListe: function () {
        var me = this;
        me.getLayout().setActiveItem(me.down('#mlListe'));
        me.chargerOperateurs();
        me.listeStore.load();
    },

    imprimer: function (sel) {
        var ids = Ext.Array.map(sel, function (x) {
            return x && x.get ? x.get('id') : x;
        });
        if (ids.length) {
            window.open(testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/pdf?ids=' + ids.join(','),
                    '_blank');
        }
    },

    inventaire: function (b) {
        var me = this, sel = me.selection(), motif = Ext.String.trim(me.down('#mlInventaireMotif').getValue() || '');
        if (!sel.length) {
            return;
        }
        if (!motif) {
            me.message('Indiquez le motif de l\'inventaire avant de le créer.', false);
            me.down('#mlInventaireMotif').focus();
            return;
        }
        var fin = PrestigeChargement.occuper(b, 'Création');
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/inventaire', method: 'POST',
            jsonData: {ids: Ext.Array.map(sel, function (r) {
                    return r.get('id');
                }), description: motif},
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    fin('Échec', false);
                    me.message(r.msg || r.message || 'Inventaire refusé.', false);
                    return;
                }
                fin('Inventaire créé', true);
                me.down('#mlInventaireMotif').setValue('');
                me.message('Inventaire créé : ' + r.produits + ' produit' + (r.produits > 1 ? 's' : '')
                        + ' (sans doublon). Il se traite dans le menu des inventaires.', true);
            }
        });
    },

    /** Annulation d'une MAJ : premier clic = demande dans le bouton, second clic = annulation (tout ou rien). */
    /**
     * Demande du 13/12 : les lignes refusees d'une MAJ fermee, recopiees dans une nouvelle MAJ (question dans le
     * bouton), qui s'ouvre aussitot.
     */
    reprendreEchecs: function (b) {
        var me = this, sel = me.selection();
        if (sel.length !== 1) {
            return;
        }
        var id = sel[0].get('id'), n = sel[0].get('nbEchecs'), mep = sel[0].get('type') === 'MISE_EN_PLACE';
        PrestigeConfirmation.bouton(b, 'Reprendre ' + n + ' échec' + (n > 1 ? 's' : '') + ' dans une nouvelle '
                + (mep ? 'mise en place' : 'MAJ') + ' ?', function () {
            Ext.Ajax.request({
                url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/' + id + '/reprendre-echecs',
                method: 'POST', jsonData: {}, timeout: 600000,
                callback: function (opt, ok, resp) {
                    var r = me.lire(ok, resp);
                    if (!r.success) {
                        me.message(r.msg || r.message || 'Reprise refusée.', false);
                        return;
                    }
                    me.message(r.repris + ' échec' + (r.repris > 1 ? 's' : '') + ' de la MAJ n° ' + id
                            + ' repris dans la ' + (mep ? 'mise en place' : 'MAJ') + ' n° ' + r.id
                            + (r.restants > 0 ? ' ; ' + r.restants + ' non repris (voir la raison)' : '') + '.', true);
                    me.listeStore.reload();
                    if (mep) {
                        me.ouvrirMiseEnPlace(r.id, r.ignorees);
                    } else {
                        me.ouvrirSaisie(r.id);
                    }
                }
            });
        });
    },

    annulerMaj: function (b) {
        var me = this, sel = me.selection();
        if (sel.length !== 1) {
            return;
        }
        var id = sel[0].get('id');
        if (!b.aConfirmer) {
            b.aConfirmer = true;
            b.addCls('mr-confirmer');
            b.setText('Annuler la MAJ n° ' + id + ' ? Oui');
            me.down('#mlAnnulerNon').show();
            clearTimeout(me.annulerMinuteur);
            me.annulerMinuteur = setTimeout(function () {
                if (!me.isDestroyed) {
                    me.annulerMajAbandon();
                }
            }, 6000);
            return;
        }
        me.annulerMajAbandon();
        var fin = PrestigeChargement.occuper(b, 'Annulation');
        Ext.Ajax.request({
            url: testextjs.view.stockmanagement.reserve.MajRapidesPanel.BASE + '/' + id + '/annuler',
            method: 'POST', jsonData: {motif: Ext.String.trim(me.down('#mlMotifAnnulation').getValue() || '')},
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    fin('Refusée', false);
                    var detail = Ext.Array.map(r.lignes || [], function (l) {
                        return l.produit + ' : ' + l.raison;
                    }).join(' ; ');
                    me.message((r.msg || r.message || 'Annulation refusée.') + (detail ? ' ' + detail : ''), false);
                    return;
                }
                fin('Annulée', true);
                me.down('#mlMotifAnnulation').setValue('');
                me.message(r.msg || ('MAJ n° ' + id + ' annulée.'), true);
                me.listeStore.load();
            }
        });
    },

    annulerMajAbandon: function () {
        var me = this, b = me.down('#mlAnnuler');
        clearTimeout(me.annulerMinuteur);
        if (b) {
            b.aConfirmer = false;
            b.removeCls('mr-confirmer');
            b.setText('Annuler la MAJ');
        }
        var non = me.down('#mlAnnulerNon');
        if (non) {
            non.hide();
        }
    }
});
