/* global Ext, PrestigeChargement, PrestigeToast */

/*
 * Onglet MAJ RAPIDES (plan du 08/12, point 4) : corriger vite la repartition rayon / reserve de quelques produits.
 *  - on ajoute des produits au panier (nom ou CIP) ; le rayon et la reserve actuels sont rappeles ;
 *  - on saisit le nouveau rayon OU la nouvelle reserve : l'autre se recalcule, le total rayon + reserve est toujours
 *    atteint, jamais depasse ;
 *  - motif obligatoire (motifs parametrables, le premier est propose), commentaire facultatif ;
 *  - « Valider » : un seul clic, roue de chargement ; chaque produit est valide a part, un refus reste sur sa ligne
 *    avec sa raison, les lignes acceptees quittent le panier ; ✓ sur une ligne la valide seule ;
 *  - chaque mouvement est trace (historique : motif, commentaire, avant / apres, utilisateur, date) ; il ne s'annule
 *    pas depuis l'historique (on refait le mouvement contraire) ; le compteur de ventes n'est jamais touche.
 */
Ext.define('testextjs.view.stockmanagement.reserve.MajRapideGrid', {
    extend: 'Ext.grid.Panel',
    xtype: 'reservemajrapidegrid',
    border: false,
    frame: true,
    columnLines: true,
    cls: 'mr-grille',

    statics: {
        /* meme regle que rest.service.impl.MajRapideReserve : l'autre valeur se deduit du total */
        completer: function (total, saisi, valeur) {
            if (valeur === null || valeur === undefined || valeur === '' || isNaN(valeur)) {
                return null;
            }
            var v = Number(valeur);
            if (v < 0 || v > total || Math.floor(v) !== v) {
                return null;
            }
            return total - v;
        }
    },

    initComponent: function () {
        var me = this, base = '../api/v1/reserve/maj-rapide';
        me.motifsCharges = false;

        me.motifs = new Ext.data.Store({fields: [{name: 'id', type: 'int'}, 'libelle'], data: []});

        me.store = new Ext.data.Store({
            fields: ['id', 'cip', 'designation',
                {name: 'rayonVu', type: 'int'}, {name: 'reserveVu', type: 'int'},
                {name: 'rayon', useNull: true}, {name: 'reserve', useNull: true},
                {name: 'motifId', useNull: true}, 'commentaire', 'etat', 'etatType'],
            data: []
        });

        var produits = new Ext.data.Store({
            fields: ['id', 'cip', 'designation', {name: 'rayon', type: 'int'}, {name: 'reserve', type: 'int'}],
            pageSize: null,
            proxy: {type: 'ajax', url: base + '/produits', extraParams: {limit: 15},
                reader: {type: 'json', root: 'data'}}
        });

        me.dockedItems = [{
                xtype: 'toolbar', dock: 'top', itemId: 'mrHaut', items: [{
                        xtype: 'combo', itemId: 'mrProduit', width: 380, store: produits, queryMode: 'remote',
                        queryParam: 'query', minChars: 2, hideTrigger: true, displayField: 'designation',
                        valueField: 'id', emptyText: 'Ajouter un produit au panier (nom ou CIP)', typeAhead: false,
                        listConfig: {
                            getInnerTpl: function () {
                                return '<b>{cip}</b> {designation} <span style="color:#4a5868">· rayon {rayon} · réserve {reserve}</span>';
                            }
                        },
                        listeners: {
                            select: function (c, recs) {
                                var r = Ext.isArray(recs) ? recs[0] : recs;
                                if (r) {
                                    me.ajouter(r.getData());
                                }
                                c.clearValue();
                            }
                        }
                    }, {
                        xtype: 'combo', itemId: 'mrMotifDefaut', width: 270, store: me.motifs, queryMode: 'local',
                        displayField: 'libelle', valueField: 'id', editable: false, forceSelection: true,
                        fieldLabel: 'Motif proposé', labelWidth: 90,
                        listeners: {
                            select: function (c) {
                                /* les lignes sans motif prennent celui-ci */
                                me.store.each(function (r) {
                                    if (!r.get('motifId')) {
                                        r.set('motifId', c.getValue());
                                    }
                                });
                            }
                        }
                    }, '->', {
                        xtype: 'button', itemId: 'mrVider', text: 'Vider le panier', disabled: true,
                        handler: function (b) {
                            /* confirmation dans le bouton lui-meme */
                            if (!b.aConfirmer) {
                                b.aConfirmer = true;
                                b.setText('Confirmer : vider ?');
                                Ext.defer(function () {
                                    if (!b.isDestroyed && b.aConfirmer) {
                                        b.aConfirmer = false;
                                        b.setText('Vider le panier');
                                    }
                                }, 4000);
                                return;
                            }
                            b.aConfirmer = false;
                            b.setText('Vider le panier');
                            me.store.removeAll();
                            me.majBandeau();
                        }
                    }]
            }, {
                xtype: 'toolbar', dock: 'bottom', itemId: 'mrBas', items: [{
                        xtype: 'tbtext', itemId: 'mrCompteur', flex: 1,
                        text: 'Panier vide : ajoutez un produit. Saisissez le rayon ou la réserve, l\'autre se calcule.'
                    }, {
                        xtype: 'button', itemId: 'mrValider', text: 'Valider le panier', disabled: true,
                        cls: 'mr-valider', scale: 'medium',
                        handler: function (b) {
                            me.valider(b, null);
                        }
                    }]
            }];

        var nombre = function (v) {
            return v === null || v === undefined || v === '' ? '' : v;
        };
        me.columns = [
            {header: 'CIP', dataIndex: 'cip', width: 80},
            {header: 'Désignation', dataIndex: 'designation', flex: 2, minWidth: 160},
            {header: 'Rayon actuel', dataIndex: 'rayonVu', width: 72, align: 'center'},
            {header: 'Réserve actuelle', dataIndex: 'reserveVu', width: 80, align: 'center'},
            {header: 'Total', width: 52, align: 'center', renderer: function (v, m, r) {
                    return r.get('rayonVu') + r.get('reserveVu');
                }},
            {header: 'Nouveau rayon', dataIndex: 'rayon', width: 84, align: 'center', tdCls: 'mr-saisie',
                editor: {xtype: 'numberfield', minValue: 0, allowDecimals: false, hideTrigger: true},
                renderer: nombre},
            {header: 'Nouvelle réserve', dataIndex: 'reserve', width: 88, align: 'center', tdCls: 'mr-saisie',
                editor: {xtype: 'numberfield', minValue: 0, allowDecimals: false, hideTrigger: true},
                renderer: nombre},
            {header: 'Motif', dataIndex: 'motifId', width: 170, tdCls: 'mr-saisie',
                editor: {xtype: 'combo', store: me.motifs, queryMode: 'local', displayField: 'libelle',
                    valueField: 'id', editable: false, forceSelection: true},
                renderer: function (v) {
                    var r = v ? me.motifs.findRecord('id', v, 0, false, true, true) : null;
                    return r ? Ext.String.htmlEncode(r.get('libelle'))
                            : '<span style="color:#b42318">à choisir</span>';
                }},
            {header: 'Commentaire', dataIndex: 'commentaire', flex: 1, minWidth: 110, tdCls: 'mr-saisie',
                editor: {xtype: 'textfield', maxLength: 255, enforceMaxLength: true},
                renderer: function (v) {
                    return Ext.String.htmlEncode(v || '');
                }},
            {header: 'État', dataIndex: 'etat', flex: 1, minWidth: 140, renderer: function (v, m, r) {
                    if (!v) {
                        return '';
                    }
                    m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v)) + '"';
                    var couleur = r.get('etatType') === 'refus' ? '#b42318' : '#4a5868';
                    return '<span class="mr-etat-' + (r.get('etatType') || 'info') + '" style="color:' + couleur
                            + ';font-weight:bold">' + Ext.String.htmlEncode(v) + '</span>';
                }},
            {
                /* texte et non icones : une icone d'actioncolumn est une image, un ✓ dessine en CSS n'y apparait pas */
                header: '', width: 58, align: 'center', sortable: false, menuDisabled: true,
                renderer: function () {
                    return '<span class="mr-valider-ligne" data-qtip="Valider ce produit seul">&#10003;</span>'
                            + '<span class="mr-retirer-ligne" data-qtip="Retirer du panier">&#10005;</span>';
                }
            }
        ];
        me.listeners = {
            cellclick: function (v, td, col, rec, tr, row, e) {
                if (e.getTarget('.mr-valider-ligne')) {
                    me.valider(null, rec);
                } else if (e.getTarget('.mr-retirer-ligne')) {
                    me.store.remove(rec);
                    me.majBandeau();
                }
            }
        };

        me.plugins = [Ext.create('Ext.grid.plugin.CellEditing', {
                clicksToEdit: 1, pluginId: 'mrEdition',
                listeners: {
                    edit: function (ed, e) {
                        me.apresSaisie(e.record, e.field);
                    }
                }
            })];
        me.viewConfig = {emptyText: 'Panier vide : cherchez un produit ci-dessus (nom ou CIP).', deferEmptyText: false,
            markDirty: false};

        if (!document.getElementById('mr-style')) {
            var s = document.createElement('style');
            s.id = 'mr-style';
            s.textContent = '.mr-grille .mr-saisie{background:#f3f7fc}'
                    + '.mr-valider-ligne,.mr-retirer-ligne{display:inline-block;padding:0 5px;cursor:pointer;font-weight:bold;font-size:15px}'
                    + '.mr-valider-ligne{color:#17987e}.mr-retirer-ligne{color:#b42318}'
                    + '.x-btn.mr-valider.mr-valider .x-btn-inner{font-weight:bold}';
            document.head.appendChild(s);
        }
        me.callParent();
    },

    /** Appele par le gestionnaire a l'ouverture de l'onglet : les motifs, une fois. */
    reloadGrid: function () {
        var me = this;
        if (me.motifsCharges) {
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/reserve/maj-rapide/motifs', method: 'GET',
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                me.motifs.loadData(r.data || []);
                me.motifsCharges = true;
                var defaut = me.down('#mrMotifDefaut');
                if (defaut && me.motifs.getCount() && !defaut.getValue()) {
                    defaut.setValue(me.motifs.getAt(0).get('id'));
                }
            }
        });
    },

    ajouter: function (p) {
        var me = this, deja = me.store.findRecord('id', p.id, 0, false, true, true);
        if (deja) {
            deja.set({etat: 'Déjà dans le panier', etatType: 'info'});
            me.getView().focusRow(deja);
            return;
        }
        var defaut = me.down('#mrMotifDefaut');
        me.store.add({id: p.id, cip: p.cip, designation: p.designation, rayonVu: p.rayon, reserveVu: p.reserve,
            rayon: null, reserve: null, motifId: defaut ? defaut.getValue() : null, commentaire: '', etat: '',
            etatType: ''});
        me.majBandeau();
    },

    /** Le rayon ou la reserve vient d'etre saisi : l'autre se recalcule (total atteint, jamais depasse). */
    apresSaisie: function (rec, champ) {
        var me = this, S = testextjs.view.stockmanagement.reserve.MajRapideGrid;
        if (champ !== 'rayon' && champ !== 'reserve') {
            return;
        }
        var total = rec.get('rayonVu') + rec.get('reserveVu'), autre = champ === 'rayon' ? 'reserve' : 'rayon';
        var v = rec.get(champ);
        if (v === null || v === '') {
            rec.set(autre, null);
            rec.set({etat: '', etatType: ''});
            me.majBandeau();
            return;
        }
        var deduit = S.completer(total, champ, v);
        if (deduit === null) {
            rec.set({etat: (champ === 'rayon' ? 'Rayon' : 'Réserve') + ' entre 0 et ' + total + ' (total)',
                etatType: 'refus'});
            rec.set(autre, null);
        } else {
            rec.set(autre, deduit);
            rec.set({etat: '', etatType: ''});
        }
        me.majBandeau();
    },

    majBandeau: function () {
        var me = this, n = me.store.getCount(), refus = 0;
        me.store.each(function (r) {
            if (r.get('etatType') === 'refus') {
                refus++;
            }
        });
        var t = n === 0 ? 'Panier vide : ajoutez un produit. Saisissez le rayon ou la réserve, l\'autre se calcule.'
                : '<b>' + n + '</b> produit' + (n > 1 ? 's' : '') + ' dans le panier'
                + (refus ? ' · <b style="color:#b42318">' + refus + ' refus</b> (colonne État)' : '');
        var c = me.down('#mrCompteur');
        if (c) {
            c.setText(t);
        }
        me.down('#mrValider').setDisabled(n === 0);
        me.down('#mrVider').setDisabled(n === 0);
    },

    /** Valide le panier (bouton) ou une seule ligne (✓). Un refus reste sur sa ligne, une ligne acceptee s'en va. */
    valider: function (bouton, seule) {
        var me = this, recs = seule ? [seule] : me.store.getRange();
        if (!recs.length || me.enCours) {
            return;
        }
        var ed = me.getPlugin('mrEdition');
        if (ed && ed.completeEdit) {
            ed.completeEdit();
        }
        me.enCours = true;
        var fin = bouton ? PrestigeChargement.occuper(bouton, 'Validation') : null;
        Ext.each(recs, function (r) {
            r.set({etat: 'Validation…', etatType: 'info'});
        });
        var lignes = Ext.Array.map(recs, function (r) {
            return {lg_FAMILLE_ID: r.get('id'), rayonVu: r.get('rayonVu'), reserveVu: r.get('reserveVu'),
                rayon: r.get('rayon'), reserve: r.get('reserve'), motifId: r.get('motifId') || 0,
                commentaire: r.get('commentaire') || ''};
        });
        Ext.Ajax.request({
            url: '../api/v1/reserve/maj-rapide', method: 'POST', jsonData: {lignes: lignes},
            callback: function (opt, ok, resp) {
                me.enCours = false;
                var r = Ext.decode(resp && resp.responseText, true);
                if (!ok || !r || !r.details) {
                    Ext.each(recs, function (x) {
                        x.set({etat: (r && (r.msg || r.message)) || 'Pas de réponse du serveur : réessayez.',
                            etatType: 'refus'});
                    });
                    if (fin) {
                        fin('Échec', false);
                    }
                    me.majBandeau();
                    return;
                }
                var acceptes = [];
                Ext.each(r.details, function (d) {
                    var rec = me.store.findRecord('id', d.lg_FAMILLE_ID, 0, false, true, true);
                    if (!rec) {
                        return;
                    }
                    if (d.success) {
                        acceptes.push(rec);
                    } else {
                        var maj = {etat: d.message || d.msg || 'Refusé', etatType: 'refus'};
                        /* valeurs actuelles renvoyees (stock bouge depuis l'affichage) : rappelees a l'ecran */
                        if (typeof d.int_RAYON === 'number' && typeof d.int_RESERVE === 'number'
                                && (d.int_RAYON !== rec.get('rayonVu') || d.int_RESERVE !== rec.get('reserveVu'))) {
                            maj.rayonVu = d.int_RAYON;
                            maj.reserveVu = d.int_RESERVE;
                            maj.rayon = null;
                            maj.reserve = null;
                        }
                        rec.set(maj);
                    }
                });
                me.store.remove(acceptes);
                var n = acceptes.length, refus = r.details.length - n;
                if (fin) {
                    fin(n + ' validé' + (n > 1 ? 's' : '') + (refus ? ', ' + refus + ' refus' : ''), refus === 0);
                }
                if (n && window.PrestigeToast && PrestigeToast.afficher) {
                    PrestigeToast.afficher(n + ' produit' + (n > 1 ? 's' : '') + ' mis à jour', {niveau: 'ok'});
                }
                me.majBandeau();
            }
        });
    }
});
