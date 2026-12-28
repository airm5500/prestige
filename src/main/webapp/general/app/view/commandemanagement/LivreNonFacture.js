/* global Ext, PrestigeConfirmation */

/*
 * Livre non facture (25/12) : produits entres en stock que le grossiste n'a pas factures. API v1/livre-non-facture,
 * droit P_SM_LIVRE_NON_FACTURE, menu GESTION DES COMMANDES (V9.0.8).
 *  - « À régulariser » : cocher les lignes, corriger la quantite ou le prix dans la grille, puis soit enregistrer la
 *    facture recue (comptee a sa date), soit indiquer que le grossiste reprend les boites encore en stock.
 *  - « Factures et reprises » : ce qui a ete fait ; une facture saisie par erreur s'y annule.
 *  - « Constats » (27/12) : trace remise au grossiste, voir ConstatsLivraison.js.
 * Confirmation dans les boutons, messages dans l'ecran : aucune fenetre.
 */
Ext.define('testextjs.view.commandemanagement.LivreNonFacture', {
    extend: 'Ext.panel.Panel',
    xtype: 'livrenonfacture',
    cls: 'livrenonfacture',
    title: 'Livré non facturé',
    layout: 'fit',
    requires: ['testextjs.view.commandemanagement.ConstatsLivraison'],

    initComponent: function () {
        var me = this;
        var nombre = function (v) {
            return me.f(v);
        };
        var magasin = function (url, champs, apres) {
            return Ext.create('Ext.data.Store', {
                fields: champs, pageSize: 100,
                proxy: {type: 'ajax', url: '../api/v1/livre-non-facture/' + url, timeout: 60000,
                    reader: {type: 'json', root: 'data', totalProperty: 'total'}},
                listeners: {
                    beforeload: function (st) {
                        st.getProxy().extraParams = {grossisteId: me.down('#lnfGrossiste').getValue() || '',
                            query: Ext.String.trim(me.down('#lnfRecherche').getValue() || '')};
                    },
                    load: function (st, recs, ok) {
                        if (!me.isDestroyed) {
                            apres(st.getProxy().getReader().rawData || {}, ok);
                        }
                    }
                }
            });
        };
        me.store = magasin('a-regulariser', ['id', 'refBl', 'dateBl', {name: 'jours', type: 'int'}, 'grossisteId', 'grossiste', 'produitId', 'cip', 'nom',
            {name: 'quantite', type: 'int'}, {name: 'facturee', type: 'int'}, {name: 'reprise', type: 'int'}, {name: 'reste', type: 'int'},
            {name: 'prixPrevu', type: 'int'}, {name: 'tauxTva', type: 'int'}, {name: 'stock', type: 'int'},
            {name: 'aTraiter', type: 'int', mapping: 'reste'}, {name: 'prixFacture', type: 'int', mapping: 'prixPrevu'}], function (o, ok) {
            me.down('#lnfResume').update(!ok || o.success === false
                    ? '<span style="color:#b91c1c">' + me.e(o.msg || 'Liste indisponible (droit ou connexion).') + '</span>'
                    : '<b>' + me.f(o.boites) + '</b> boîte(s) à régulariser, <b>' + me.f(o.valeur) + ' F</b> au prix prévu');
            me.calculer();
        });
        me.faits = magasin('operations', ['id', 'type', 'faitLe', 'reference', 'dateFacture', 'refBl', 'grossiste', 'cip', 'nom',
            {name: 'quantite', type: 'int'}, {name: 'prixPrevu', type: 'int'}, {name: 'prix', type: 'int'}, {name: 'montant', type: 'int'},
            'factureId', {name: 'annule', type: 'boolean'}], function () {
            me.majAnnuler();
        });
        me.grossistes = Ext.create('Ext.data.Store', {fields: ['id', 'libelle'], autoLoad: true,
            proxy: {type: 'ajax', url: '../api/v1/livre-non-facture/grossistes', enablePaging: false, reader: {type: 'json', root: 'data'}}});
        var saisissable = function (texte, champ, largeur, bulle) {
            return {text: texte, dataIndex: champ, width: largeur, align: 'right', tdCls: 'lnf-saisie', tooltip: bulle,
                editor: {xtype: 'textfield', maskRe: /[0-9]/, maxLength: 9, enforceMaxLength: true, selectOnFocus: true},
                renderer: function (v, m) {
                    m.style = 'background:#fffbe6;cursor:text';
                    return me.f(v);
                }};
        };
        Ext.apply(me, {
            dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'combobox', itemId: 'lnfGrossiste', fieldLabel: 'Grossiste', labelWidth: 65, width: 290, store: me.grossistes, valueField: 'id',
                            displayField: 'libelle', queryMode: 'local', editable: false, emptyText: 'Tous', listeners: {select: function () {
                                    me.charger();
                                }}},
                        {xtype: 'textfield', itemId: 'lnfRecherche', width: 230, emptyText: 'BL, facture, CIP ou nom, puis Entrée', listeners: {specialkey: function (c, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.charger();
                                    }
                                }}},
                        {xtype: 'button', itemId: 'lnfChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                me.charger();
                            }},
                        {xtype: 'button', itemId: 'lnfTout', text: 'Tout afficher', cls: 'ordo-btn', handler: function () {
                                me.down('#lnfGrossiste').clearValue();
                                me.down('#lnfRecherche').setValue('');
                                me.charger();
                            }},
                        '->', {xtype: 'component', itemId: 'lnfResume', html: ''}
                    ]}],
            items: [{xtype: 'tabpanel', itemId: 'lnfOnglets', plain: true, listeners: {tabchange: function () {
                            me.charger();
                        }}, items: [
                        {xtype: 'grid', title: 'À régulariser', itemId: 'lnfGrille', store: me.store, columnLines: true,
                            selModel: Ext.create('Ext.selection.CheckboxModel', {checkOnly: true, mode: 'MULTI',
                                /* ouvrir une cellule selectionnait sa ligne seule et decochait toutes les autres */
                                selectByPosition: Ext.emptyFn}),
                            plugins: [Ext.create('Ext.grid.plugin.CellEditing', {pluginId: 'lnfSaisie', clicksToEdit: 1})],
                            viewConfig: {emptyText: '<div style="padding:12px">Aucun produit livré non facturé en attente.</div>', deferEmptyText: false},
                            columns: [
                                {text: 'BL', dataIndex: 'refBl', width: 110, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'Date', dataIndex: 'dateBl', width: 85},
                                {text: 'Jours', dataIndex: 'jours', width: 50, align: 'right', tooltip: 'Jours écoulés depuis le BL'},
                                {text: 'Grossiste', dataIndex: 'grossiste', width: 120, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'CIP', dataIndex: 'cip', width: 80},
                                {text: 'Produit', dataIndex: 'nom', flex: 1, minWidth: 160, renderer: function (v, m) {
                                        m.tdAttr = 'data-qtip="' + me.e(me.e(v)) + '"';
                                        return me.e(v);
                                    }},
                                {text: 'Livré', dataIndex: 'quantite', width: 55, align: 'right', tooltip: 'Boîtes livrées non facturées', renderer: nombre},
                                {text: 'Reste', dataIndex: 'reste', width: 55, align: 'right', tooltip: 'Boîtes ni facturées ni reprises', renderer: nombre},
                                {text: 'Stock', dataIndex: 'stock', width: 60, align: 'right', tooltip: 'Stock actuel : seules ces boîtes peuvent être reprises', renderer: function (v, m, r) {
                                        return v < r.get('reste') ? '<b style="color:#b91c1c">' + me.f(v) + '</b>' : me.f(v);
                                    }},
                                {text: 'Prix prévu', dataIndex: 'prixPrevu', width: 80, align: 'right', renderer: nombre},
                                saisissable('Quantité', 'aTraiter', 75, 'Boîtes facturées ou reprises : cliquer pour modifier'),
                                saisissable('Prix facturé', 'prixFacture', 90, 'Prix d\'achat de la facture : cliquer pour modifier')
                            ],
                            listeners: {
                                selectionchange: function () {
                                    me.calculer();
                                },
                                validateedit: function (ed, c) {
                                    var v = String(c.value === null ? '' : c.value), max = c.field === 'aTraiter' ? c.record.get('reste') : 999999999;
                                    if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > max) {
                                        me.dire(c.field === 'aTraiter' ? 'Quantité entre 1 et ' + max + '.' : 'Prix facturé invalide.', false);
                                        return false;
                                    }
                                    c.value = Number(v);
                                },
                                edit: function (ed, c) {
                                    c.record.commit();
                                    if (Number(c.originalValue) !== c.value) {
                                        me.down('#lnfGrille').getSelectionModel().select(c.record, true);
                                    }
                                    me.calculer();
                                }
                            },
                            dockedItems: [{xtype: 'pagingtoolbar', dock: 'bottom', store: me.store, displayInfo: true},
                                {xtype: 'toolbar', dock: 'bottom', enableOverflow: false, items: [
                                        {xtype: 'textfield', itemId: 'lnfFacture', fieldLabel: 'N° facture', labelWidth: 65, width: 210, maxLength: 20, enforceMaxLength: true},
                                        {xtype: 'datefield', itemId: 'lnfDate', fieldLabel: 'du', labelWidth: 18, width: 130, format: 'd/m/Y', maxValue: new Date(), value: new Date()},
                                        {xtype: 'component', itemId: 'lnfHt', width: 125, html: ''},
                                        {xtype: 'textfield', itemId: 'lnfTva', fieldLabel: 'TVA', labelWidth: 30, width: 110, maskRe: /[0-9]/, maxLength: 9, enforceMaxLength: true, enableKeyEvents: true,
                                            fieldStyle: 'text-align:right', listeners: {keyup: function () {
                                                    me.tvaSaisie = true;
                                                    me.calculer();
                                                }}},
                                        {xtype: 'component', itemId: 'lnfTtc', width: 135, html: ''},
                                        {xtype: 'button', itemId: 'lnfFacturer', text: 'Enregistrer la facture', cls: 'ordo-btn-primaire', disabled: true, handler: function (b) {
                                                me.facturer(b);
                                            }},
                                        {xtype: 'button', itemId: 'lnfReprendre', text: 'Repris par le grossiste', cls: 'ordo-btn', disabled: true, handler: function (b) {
                                                me.reprendre(b);
                                            }},
                                        {xtype: 'button', itemId: 'lnfConstat', text: 'Constat', cls: 'ordo-btn', disabled: true,
                                            tooltip: 'Préparer un constat avec les lignes cochées', handler: function () {
                                                me.constater();
                                            }}
                                    ]},
                                {xtype: 'toolbar', dock: 'bottom', items: [{xtype: 'component', itemId: 'lnfRetour', minHeight: 18, html: ''}]}]
                        },
                        {xtype: 'grid', title: 'Factures et reprises', itemId: 'lnfFaits', store: me.faits, columnLines: true,
                            viewConfig: {emptyText: '<div style="padding:12px">Aucune facture ni reprise.</div>', deferEmptyText: false, getRowClass: function (r) {
                                    return r.get('annule') ? 'lnf-annule' : '';
                                }},
                            columns: [
                                {text: 'Fait le', dataIndex: 'faitLe', width: 120},
                                {text: 'Opération', dataIndex: 'type', width: 130, renderer: function (v, m, r) {
                                        return (v === 'FACTURE' ? 'Facture reçue' : 'Reprise') + (r.get('annule') ? ' <b style="color:#b91c1c">annulée</b>' : '');
                                    }},
                                {text: 'Référence', dataIndex: 'reference', width: 120, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'Date facture', dataIndex: 'dateFacture', width: 90},
                                {text: 'BL', dataIndex: 'refBl', width: 110, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'Grossiste', dataIndex: 'grossiste', width: 120, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'CIP', dataIndex: 'cip', width: 80},
                                {text: 'Produit', dataIndex: 'nom', flex: 1, minWidth: 150, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'Quantité', dataIndex: 'quantite', width: 70, align: 'right', renderer: nombre},
                                {text: 'Prix prévu', dataIndex: 'prixPrevu', width: 80, align: 'right', renderer: nombre},
                                {text: 'Prix facturé', dataIndex: 'prix', width: 85, align: 'right', renderer: function (v, m, r) {
                                        return r.get('type') === 'FACTURE' ? me.f(v) : '';
                                    }},
                                {text: 'Montant HT', dataIndex: 'montant', width: 90, align: 'right', renderer: nombre}
                            ],
                            listeners: {selectionchange: function () {
                                    me.majAnnuler();
                                }},
                            dockedItems: [{xtype: 'pagingtoolbar', dock: 'bottom', store: me.faits, displayInfo: true},
                                {xtype: 'toolbar', dock: 'bottom', items: [
                                        {xtype: 'button', itemId: 'lnfAnnuler', text: 'Annuler la facture', cls: 'ordo-btn', disabled: true, handler: function (b) {
                                                me.annuler(b);
                                            }},
                                        {xtype: 'component', itemId: 'lnfRetourFaits', margin: '0 0 0 12', html: ''}
                                    ]}]
                        },
                        {xtype: 'constatslivraison', filtres: function () {
                                return {grossisteId: me.down('#lnfGrossiste').getValue() || '',
                                    query: Ext.String.trim(me.down('#lnfRecherche').getValue() || '')};
                            }}
                    ]}]
        });
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.charger();
        });
    },

    e: function (v) {
        return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
    },

    f: function (v) {
        return String(Math.round(Number(v || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },

    surRegulariser: function () {
        return this.down('#lnfOnglets').getActiveTab().itemId === 'lnfGrille';
    },

    charger: function () {
        if (this.down('#lnfOnglets').getActiveTab().itemId === 'lnfConstats') {
            this.down('#lnfConstats').charger();
            return;
        }
        (this.surRegulariser() ? this.store : this.faits).loadPage(1);
    },

    dire: function (texte, ok) {
        this.down(this.surRegulariser() ? '#lnfRetour' : '#lnfRetourFaits').update('<span style="color:' + (ok ? '#15803d' : '#b91c1c') + '">' + this.e(texte) + '</span>');
    },

    cochees: function () {
        return this.down('#lnfGrille').getSelectionModel().getSelection();
    },

    /** Montants de la facture : HT des lignes cochees ; TVA au taux de chaque produit, tant qu'elle n'est pas saisie. */
    calculer: function () {
        var me = this, l = me.cochees(), ht = 0, tva = 0, champ = me.down('#lnfTva');
        Ext.each(l, function (r) {
            var m = r.get('aTraiter') * r.get('prixFacture');
            ht += m;
            tva += m * r.get('tauxTva') / 100;
        });
        if (!l.length) {
            me.tvaSaisie = false;
        }
        if (!me.tvaSaisie) {
            champ.setValue(l.length ? String(Math.round(tva)) : '');
        }
        me.down('#lnfHt').update(l.length ? 'HT <b>' + me.f(ht) + '</b>' : '');
        me.down('#lnfTtc').update(l.length ? 'TTC <b>' + me.f(ht + Number(champ.getValue() || 0)) + '</b>' : '');
        me.down('#lnfFacturer').setDisabled(!l.length || me.envoi);
        me.down('#lnfReprendre').setDisabled(!l.length || me.envoi);
        me.down('#lnfConstat').setDisabled(!l.length || me.envoi);
    },

    /** Lignes cochees -> onglet « Constats », pre-rempli (rien n'est enregistre). */
    constater: function () {
        var me = this, l = me.cochees(), unique = function (champ) {
            return Ext.Array.unique(Ext.Array.map(l, function (r) {
                return r.get(champ);
            }));
        };
        if (unique('grossisteId').length > 1) {
            me.dire('Un constat ne concerne qu\'un seul grossiste : choisissez-le en haut de l\'écran.', false);
            return;
        }
        var constats = me.down('#lnfConstats'), bl = unique('refBl');
        me.down('#lnfOnglets').setActiveTab(constats);
        constats.preparer(l[0].get('grossisteId'), bl.length === 1 ? bl[0] : '', Ext.Array.map(l, function (r) {
            return {produitId: r.get('produitId'), cip: r.get('cip'), nom: r.get('nom'), quantite: r.get('aTraiter'), motif: 'LIVRE_NON_FACTURE'};
        }));
    },

    facturer: function (b) {
        var me = this, l = me.cochees(), ref = Ext.String.trim(me.down('#lnfFacture').getValue() || ''), date = me.down('#lnfDate');
        var tva = me.down('#lnfTva').getValue();
        if (!ref) {
            me.dire('Saisissez le numéro de la facture.', false);
            me.down('#lnfFacture').focus();
            return;
        }
        if (!date.getValue() || !date.isValid()) {
            me.dire('Date de la facture absente, invalide ou dans le futur.', false);
            date.focus();
            return;
        }
        if (!/^\d+$/.test(tva || '')) {
            me.dire('Saisissez la TVA de la facture (0 si aucune).', false);
            me.down('#lnfTva').focus();
            return;
        }
        if (Ext.Array.unique(Ext.Array.map(l, function (r) {
            return r.get('grossisteId');
        })).length > 1) {
            me.dire('Une facture ne concerne qu\'un seul grossiste : choisissez-le en haut de l\'écran.', false);
            return;
        }
        var corps = {reference: ref, date: Ext.Date.format(date.getValue(), 'Y-m-d'), tva: Number(tva), lignes: Ext.Array.map(l, function (r) {
                return {id: r.get('id'), reste: r.get('reste'), quantite: r.get('aTraiter'), prix: r.get('prixFacture')};
            })};
        PrestigeConfirmation.bouton(b, 'Confirmer la facture ?', function () {
            me.envoyer('factures', corps, function (o) {
                me.down('#lnfFacture').setValue('');
                me.dire('Facture ' + ref.toUpperCase() + ' enregistrée : TTC ' + me.f(o.ttc) + ' F.', true);
            });
        });
    },

    reprendre: function (b) {
        var me = this, l = me.cochees(), corps = {lignes: Ext.Array.map(l, function (r) {
                return {id: r.get('id'), reste: r.get('reste'), quantite: r.get('aTraiter')};
            })};
        var boites = Ext.Array.sum(Ext.Array.map(l, function (r) {
            return r.get('aTraiter');
        }));
        PrestigeConfirmation.bouton(b, 'Confirmer : sortir ' + me.f(boites) + ' ?', function () {
            me.envoyer('reprises', corps, function (o) {
                me.dire(me.f(boites) + ' boîte(s) sortie(s) du stock, sans avoir. Retour ' + o.retours.join(', ') + '.', true);
            });
        });
    },

    majAnnuler: function () {
        var s = this.down('#lnfFaits').getSelectionModel().getSelection(), r = s.length ? s[0] : null;
        this.down('#lnfAnnuler').setDisabled(!r || r.get('type') !== 'FACTURE' || r.get('annule') || this.envoi);
        if (r && r.get('type') === 'REPRISE' && !r.get('annule')) {
            this.down('#lnfRetourFaits').update('Une reprise s\'annule depuis le menu « Retour fournisseur » (retour ' + this.e(r.get('reference')) + ').');
        }
    },

    annuler: function (b) {
        var me = this, r = me.down('#lnfFaits').getSelectionModel().getSelection()[0];
        if (!r) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Annuler ' + r.get('reference') + ' ?', function () {
            me.envoyer('factures/' + encodeURIComponent(r.get('factureId')) + '/annuler', {}, function () {
                me.dire('Facture ' + r.get('reference') + ' annulée : ses produits sont de nouveau à régulariser.', true);
            });
        });
    },

    /** Un seul envoi a la fois ; la liste est relue dans tous les cas (reponse perdue comprise). */
    envoyer: function (chemin, corps, apres) {
        var me = this, fin = function (o) {
            me.envoi = false;
            if (me.isDestroyed) {
                return;
            }
            if (o.success === true) {
                apres(o);
                me.tvaSaisie = false;
                /* une ligne traitee en partie reste dans la liste : elle ne doit pas rester cochee */
                me.down('#lnfGrille').getSelectionModel().deselectAll();
                me.charger();
            } else {
                me.dire(o.msg || 'Le serveur n\'a pas répondu : vérifiez la liste avant de recommencer.', false);
                if (!o.msg) {
                    me.charger();
                }
            }
            me.calculer();
            me.majAnnuler();
        };
        if (me.envoi) {
            return;
        }
        me.envoi = true;
        me.calculer();
        me.dire('En cours…', true);
        Ext.Ajax.request({
            url: '../api/v1/livre-non-facture/' + chemin, method: 'POST', timeout: 60000, headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode(corps),
            success: function (r) {
                fin(Ext.JSON.decode(r.responseText, true) || {});
            },
            failure: function (r) {
                fin(Ext.JSON.decode(r.responseText || '', true) || {});
            }
        });
    }
});
