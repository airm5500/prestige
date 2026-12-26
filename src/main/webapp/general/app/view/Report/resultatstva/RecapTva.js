/* global Ext */

/*
 * Recap TVA d'une annee (plan du 24/12, point 8), place dans les deux ecrans de statistique de TVA. Deux presentations
 * des memes chiffres : « Etat annuel » (modele de l'officine) et « Par taux » (colonnes de l'onglet TVA). « Imprimer »
 * sort celle qui est affichee, avec les chiffres de l'ecran. « Bons à vérifier » (demande du 26/12) : bons de l'annee
 * dont la TVA ne correspond pas a leurs produits, charges a part pour ne pas retarder le recap.
 */
Ext.define('testextjs.view.Report.resultatstva.RecapTva', {
    extend: 'Ext.panel.Panel',
    xtype: 'recaptva',
    layout: 'card',
    border: false,

    initComponent: function () {
        var me = this, annee = new Date().getFullYear(), annees = [], i;
        for (i = 0; i < 10; i++) {
            annees.push([annee - i, String(annee - i)]);
        }
        var montant = function (v) {
            return v === null || v === undefined || v === '' ? '&nbsp;' : Ext.util.Format.number(v, '0,000');
        };
        var gras = function (texte, oui) {
            return oui ? '<b>' + texte + '</b>' : texte;
        };
        var colonne = function (titre, champ, jaune) {
            return {
                text: titre, dataIndex: champ, montant: true, width: 110, align: 'right', sortable: false,
                renderer: function (v, meta, rec) {
                    if (jaune) {
                        meta.style = 'background-color:#fff59d;';
                    }
                    return gras(montant(v), rec.get('mois') === 0);
                }
            };
        };
        var colonneTaux = function (titre, champ) {
            return {
                text: titre, dataIndex: champ, flex: 1, minWidth: 110, align: 'right', sortable: false,
                renderer: function (v, meta, rec) {
                    var type = rec.get('type');
                    if (type !== 'TAUX') {
                        meta.style = 'background-color:' + (type === 'SOUS_TOTAL' ? '#f5f5f5' : '#e3e7ec') + ';';
                    }
                    if (champ === 'libelle') {
                        return gras(type === 'TAUX' ? v + ' %' : v, type !== 'TAUX');
                    }
                    return gras(montant(v), type !== 'TAUX');
                }
            };
        };
        me.storeEtat = Ext.create('Ext.data.Store', {
            fields: [{name: 'mois', type: 'int'}, 'libelle', 'ht', 'exonere', 'taxable', 'exigible', 'deductible', 'tvaAPayer'],
            proxy: 'memory'
        });
        me.storeTaux = Ext.create('Ext.data.Store', {
            fields: [{name: 'mois', type: 'int'}, 'type', 'libelle', 'montantHt', 'montantTva', 'montantTtc'],
            proxy: 'memory'
        });
        me.storeBons = Ext.create('Ext.data.Store', {
            fields: ['id', 'grossiste', 'numero', 'date', 'commande', {name: 'ht', type: 'int'}, {name: 'tva', type: 'int'},
                {name: 'tvaAttendue', type: 'int'}, {name: 'ecart', type: 'int'}, 'anomalie', 'tvaAttendueSaisie', 'motif', 'motifPar', 'motifDate'],
            proxy: 'memory'
        });
        var texte = function (v) {
            return Ext.String.htmlEncode(v || '');
        };
        var colonneBon = function (titre, champ, largeur) {
            return {text: titre, dataIndex: champ, width: largeur, align: 'right', renderer: function (v) {
                    /* le format d'Ext oublie le separateur de certains nombres negatifs */
                    return (v < 0 ? '-' : '') + montant(Math.abs(v));
                }};
        };
        var basculer = function (carte) {
            return function (b, enfonce) {
                if (enfonce) {
                    me.getLayout().setActiveItem(carte);
                    me.down('#recapImprimer').setVisible(carte !== 2);
                    me.down('#recapExporter').setVisible(carte === 2);
                    me.down('#recapNote').update(carte === 2 ? me.noteBons : me.noteRecap);
                }
            };
        };
        var groupe = me.id + '-presentation';
        me.noteRecap = 'TVA déductible : bons de livraison entrés en stock, au mois de leur date de livraison.'
                + ' Retours fournisseurs non déduits ; TVA des autres charges non comprise.';
        me.noteBons = 'TVA du bon éloignée de plus de 100 F + 10 % de celle de ses produits, au taux actuel de leur fiche : à comparer'
                + ' à la facture. Aucun montant n\'est corrigé ici.';
        Ext.apply(me, {
            dockedItems: [{
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [{
                            xtype: 'combobox',
                            itemId: 'recapAnnee',
                            fieldLabel: 'Année',
                            labelWidth: 45,
                            width: 130,
                            store: annees,
                            value: annee,
                            editable: false,
                            queryMode: 'local',
                            listeners: {select: function () {
                                    me.charger();
                                }}
                        }, '-', {
                            text: 'État annuel',
                            itemId: 'recapEtat',
                            cls: 'recap-bascule',
                            enableToggle: true,
                            toggleGroup: groupe,
                            allowDepress: false,
                            pressed: true,
                            toggleHandler: basculer(0)
                        }, {
                            text: 'Par taux',
                            itemId: 'recapTaux',
                            cls: 'recap-bascule',
                            enableToggle: true,
                            toggleGroup: groupe,
                            allowDepress: false,
                            toggleHandler: basculer(1)
                        }, {
                            text: 'Bons à vérifier',
                            itemId: 'recapBons',
                            cls: 'recap-bascule',
                            hidden: true,
                            enableToggle: true,
                            toggleGroup: groupe,
                            allowDepress: false,
                            toggleHandler: basculer(2)
                        }, '-', {
                            text: 'Actualiser',
                            itemId: 'recapActualiser',
                            tooltip: 'Recalculer l\'année affichée',
                            handler: function () {
                                me.charger();
                            }
                        }, {
                            text: 'Imprimer',
                            itemId: 'recapImprimer',
                            iconCls: 'printable',
                            tooltip: 'Imprimer la présentation affichée',
                            handler: me.imprimer,
                            scope: me
                        }, {
                            text: 'Exporter Excel',
                            itemId: 'recapExporter',
                            iconCls: 'export_excel_icon',
                            hidden: true,
                            tooltip: 'Exporter les bons à vérifier de l\'année',
                            handler: function () {
                                window.location = '../api/v3/tvas/recap-annuel/bons-a-verifier/excel?annee=' + me.annee();
                            }
                        }, {
                            xtype: 'tbtext',
                            itemId: 'recapVide',
                            hidden: true,
                            text: 'Aucune vente ni bon de livraison sur cette année'
                        }]
                }, {
                    xtype: 'component',
                    dock: 'bottom',
                    itemId: 'recapNote',
                    padding: '4 8',
                    /* a droite : le coin gauche du bas est occupe par la pastille « gels / lentes » */
                    style: 'color:#666;font-size:11px;text-align:right;',
                    html: me.noteRecap
                }],
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'recapGrilleEtat',
                    border: false,
                    columnLines: true,
                    enableColumnMove: false,
                    enableColumnHide: false,
                    store: me.storeEtat,
                    /* colonnes groupees : ExtJS n'y etire rien, la largeur est donc partagee ici */
                    listeners: {resize: function (grille, largeur) {
                            var part = Math.max(100, Math.floor((largeur - 110 - Ext.getScrollbarSize().width - 4) / 6));
                            Ext.suspendLayouts();
                            Ext.each(grille.query('gridcolumn[montant]'), function (c) {
                                c.setWidth(part);
                            });
                            Ext.resumeLayouts(true);
                        }},
                    columns: [{
                            text: 'Mois', dataIndex: 'libelle', width: 110, sortable: false,
                            renderer: function (v, meta, rec) {
                                return gras(v, rec.get('mois') === 0);
                            }
                        }, {
                            text: 'Chiffre d\'affaires',
                            columns: [colonne('HT (X)', 'ht'), colonne('Exonéré', 'exonere', true),
                                colonne('Taxable HT (Y)', 'taxable', true)]
                        }, {
                            text: 'TVA',
                            columns: [colonne('Exigible (Z)', 'exigible'), colonne('Déductible', 'deductible'),
                                colonne('À payer', 'tvaAPayer', true)]
                        }]
                }, {
                    xtype: 'gridpanel',
                    itemId: 'recapGrilleTaux',
                    border: false,
                    columnLines: true,
                    enableColumnMove: false,
                    enableColumnHide: false,
                    store: me.storeTaux,
                    columns: [colonneTaux('Taux', 'libelle'), colonneTaux('Total HT', 'montantHt'),
                        colonneTaux('Total TVA', 'montantTva'), colonneTaux('Total TTC', 'montantTtc')]
                }, {
                    xtype: 'gridpanel',
                    itemId: 'recapGrilleBons',
                    border: false,
                    columnLines: true,
                    store: me.storeBons,
                    /* plusieurs centaines de bons : seules les lignes visibles sont dessinees */
                    plugins: [{ptype: 'bufferedrenderer'}],
                    viewConfig: {emptyText: '<div style="padding:12px">Aucun bon à vérifier sur cette année</div>', deferEmptyText: false},
                    columns: [
                        {text: 'Grossiste', dataIndex: 'grossiste', width: 120, renderer: texte},
                        {text: 'N° du bon', dataIndex: 'numero', width: 115, renderer: texte},
                        {text: 'Date', dataIndex: 'date', width: 105, renderer: function (v) {
                                return v ? texte(String(v).split('-').reverse().join('/')) : '';
                            }},
                        colonneBon('Montant HT', 'ht', 95), colonneBon('TVA du bon', 'tva', 90),
                        colonneBon('TVA des<br>produits', 'tvaAttendue', 95), colonneBon('Écart', 'ecart', 90),
                        {text: 'À vérifier', dataIndex: 'anomalie', width: 220, renderer: texte},
                        /* taux de la fiche change depuis : la raison se lit avec la TVA attendue a ce moment-la */
                        {text: 'TVA des produits<br>à la saisie', dataIndex: 'tvaAttendueSaisie', width: 125, align: 'right', renderer: montant},
                        {text: 'Raison donnée', dataIndex: 'motif', flex: 1, minWidth: 140, renderer: function (v, meta, rec) {
                                if (v) {
                                    meta.tdAttr = 'data-qtip="' + texte(texte(v + ' (' + rec.get('motifPar') + ', ' + rec.get('motifDate') + ')')) + '"';
                                }
                                return texte(v);
                            }}
                    ]
                }],
            listeners: {
                /* charge a la premiere ouverture de l'onglet seulement : douze mois a calculer */
                activate: function () {
                    if (!me.charge) {
                        me.charger();
                    }
                }
            }
        });
        me.callParent(arguments);
    },

    annee: function () {
        return this.down('#recapAnnee').getValue();
    },

    presentation: function () {
        return this.down('#recapTaux').pressed ? 'TAUX' : 'ETAT';
    },

    montrer: function (recap) {
        this.storeEtat.loadData(recap.lignes.concat([recap.total]));
        this.storeTaux.loadData(recap.parTaux);
        this.down('#recapVide').setVisible(!!recap.vide);
    },

    charger: function () {
        var me = this, demande = me.demande = (me.demande || 0) + 1;
        me.charge = true;
        /* jamais les bons d'une autre annee sous celle qui est choisie, meme si le calcul echoue */
        me.storeBons.removeAll();
        me.down('#recapBons').setText('Bons à vérifier...');
        me.setLoading('Calcul de l\'année...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v3/tvas/recap-annuel',
            params: {annee: me.annee()},
            timeout: 600000,
            callback: function (opts, succes, response) {
                /* une autre annee a ete choisie entre-temps : sa reponse seule compte */
                if (me.isDestroyed || demande !== me.demande) {
                    return;
                }
                me.setLoading(false);
                var r = (response && Ext.JSON.decode(response.responseText, true)) || {};
                if (!succes || !r.success) {
                    me.charge = false;
                    me.storeEtat.removeAll();
                    me.storeTaux.removeAll();
                    Ext.Msg.alert('Message', r.msg || 'Un problème avec le serveur');
                    return;
                }
                me.montrer(r);
                me.chargerBons(demande);
            }
        });
    },

    /** Apres le recap, sans masque : l'ecran est deja utilisable. Parametre a 0 : le bouton reste cache. */
    chargerBons: function (demande) {
        var me = this, bouton = me.down('#recapBons');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v3/tvas/recap-annuel/bons-a-verifier',
            params: {annee: me.annee()},
            timeout: 600000,
            callback: function (opts, succes, response) {
                if (me.isDestroyed || demande !== me.demande) {
                    return;
                }
                var r = (succes && response && Ext.JSON.decode(response.responseText, true)) || {};
                bouton.setVisible(r.actif === true);
                bouton.setText('Bons à vérifier (' + (r.success ? r.total : '?') + ')');
                if (r.success && r.data) {
                    me.storeBons.loadData(r.data);
                }
                if (r.actif !== true && bouton.pressed) {
                    me.down('#recapEtat').toggle(true);
                }
            }
        });
    },

    /* l'onglet est ouvert dans le clic (Firefox) ; il recoit le PDF, ou se ferme si l'edition echoue */
    imprimer: function () {
        var me = this, annee = me.annee(), onglet = window.PrestigeEditions.ouvrirOnglet();
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v3/tvas/recap-annuel/print',
            params: {annee: annee, presentation: me.presentation()},
            timeout: 600000,
            callback: function (opts, succes, response) {
                var r = (response && Ext.JSON.decode(response.responseText, true)) || {};
                if (succes && r.success && r.msg) {
                    window.PrestigeEditions.afficher(onglet, '..' + r.msg);
                    /* PDF aux chiffres de l'ecran, ou recalcule s'ils datent (10 min) : l'ecran montre les memes chiffres, si l'annee n'a pas change entre-temps */
                    if (!me.isDestroyed && r.recap && me.annee() === annee) {
                        me.montrer(r.recap);
                    }
                } else {
                    window.PrestigeEditions.fermer(onglet);
                    Ext.Msg.alert('Message', r.msg || 'Impossible de générer le PDF');
                }
            }
        });
    }
});
