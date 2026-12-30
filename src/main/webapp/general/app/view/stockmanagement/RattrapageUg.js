/* global Ext, PrestigeConfirmation */

/*
 * Rattrapage des unites gratuites oubliees a l'entree en stock d'un BL (demande du 30/12). API v1/rattrapage-ug, droit
 * P_SM_RATTRAPAGE_UG, menu GESTION DU STOCK (V9.2.3).
 *  - « Rattraper » : chercher le BL (numero, code ou nom d'un produit), saisir les UG oubliees en face des produits ;
 *    pour un produit deja compte depuis l'entree (inventaire, ajustement), dire si les boites sont deja dans le stock.
 *  - « Historique » : ce qui a ete rattrape ; une erreur s'y annule.
 * Confirmation dans les boutons, messages dans l'ecran : aucune fenetre.
 */
Ext.define('testextjs.view.stockmanagement.RattrapageUg', {
    extend: 'Ext.panel.Panel',
    xtype: 'rattrapageug',
    cls: 'rattrapageug',
    title: 'Rattrapage d\'unités gratuites',
    layout: 'fit',

    initComponent: function () {
        var me = this;
        var texte = function (v) {
            return me.e(v);
        };
        var nombre = function (v) {
            return me.f(v);
        };
        var magasin = function (url, champs, taille) {
            return Ext.create('Ext.data.Store', {fields: champs, pageSize: taille,
                proxy: {type: 'ajax', url: '../api/v1/rattrapage-ug/' + url, timeout: 60000,
                    reader: {type: 'json', root: 'data', totalProperty: 'total'}}});
        };
        me.bons = magasin('bons', ['id', 'reference', 'date', 'grossiste', {name: 'produits', type: 'int'}, {name: 'ug', type: 'int'}], 50);
        me.bons.on({
            beforeload: function (st) {
                st.getProxy().extraParams = {query: me.recherche};
            },
            load: function (st, recs, ok) {
                if (me.isDestroyed) {
                    return;
                }
                var o = st.getProxy().getReader().rawData || {};
                me.down('#rugSuite').update(o.suite ? 'Les 50 plus récents. Précisez la recherche pour les autres.' : '');
                if (!ok) {
                    me.dire('Liste des BL indisponible (droit ou connexion).', false);
                }
                me.bon = null;
                me.lignes.removeAll();
                me.titrer();
                if (me.recherche && recs && recs.length === 1) {
                    me.down('#rugBons').getSelectionModel().select(0);
                }
            }
        });
        me.lignes = Ext.create('Ext.data.Store', {fields: ['detailId', 'produitId', 'cip', 'nom', {name: 'recu', type: 'int'}, {name: 'ug', type: 'int'},
                {name: 'stock', type: 'int'}, {name: 'stockUg', type: 'int'}, 'entreLe', 'dejaComptees', {name: 'comptages', type: 'int'}, {name: 'lots', type: 'int'},
                {name: 'lot', convert: function (v) {
                        return Ext.String.trim(v || '');
                    }},
                /* la cellule rend une date, l'API attend AAAA-MM-JJ */
                {name: 'peremption', convert: function (v) {
                        return Ext.isDate(v) ? Ext.Date.format(v, 'Y-m-d') : v || '';
                    }},
                {name: 'oubliees', type: 'int', defaultValue: 0}, {name: 'avecStock', defaultValue: null}]});
        me.faits = magasin('historique', ['id', 'faitLe', 'refBl', 'grossiste', 'cip', 'nom', {name: 'quantite', type: 'int'}, {name: 'avecStock', type: 'boolean'},
            {name: 'stockAvant', type: 'int'}, {name: 'stockApres', type: 'int'}, {name: 'ugAvant', type: 'int'}, {name: 'ugApres', type: 'int'}, 'auteur', 'annuleLe', 'annulePar',
            {name: 'blAnnule', type: 'boolean'}, {name: 'annulable', type: 'boolean'}], 50);
        me.faits.on({
            beforeload: function (st) {
                st.getProxy().extraParams = {query: me.recherche};
            },
            load: function (st, recs, ok) {
                if (!me.isDestroyed) {
                    me.majAnnuler();
                    if (!ok) {
                        me.dire('Historique indisponible (droit ou connexion).', false);
                    }
                }
            }
        });
        var champ = function (largeur, texteColonne, dataIndex, editeur, rendu, bulle) {
            return {text: texteColonne, dataIndex: dataIndex, width: largeur, tooltip: bulle, editor: editeur, sortable: false,
                align: dataIndex === 'oubliees' ? 'right' : 'left', renderer: function (v, m, r) {
                    if (dataIndex !== 'oubliees' && me.avecStock(r) === false) {
                        return '';
                    }
                    m.style = 'background:#fffbe6;cursor:text';
                    return rendu(v, r);
                }};
        };
        Ext.apply(me, {
            dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'textfield', itemId: 'rugRecherche', width: 330, emptyText: 'N° de BL, code ou nom d\'un produit, puis Entrée', listeners: {specialkey: function (c, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.chercher();
                                    }
                                }}},
                        {xtype: 'button', itemId: 'rugChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                me.chercher();
                            }},
                        {xtype: 'button', itemId: 'rugTout', text: 'Tout afficher', cls: 'ordo-btn', handler: function () {
                                me.down('#rugRecherche').setValue('');
                                me.chercher();
                            }},
                        {xtype: 'component', itemId: 'rugRetour', flex: 1, margin: '0 0 0 12', html: ''}
                    ]}],
            items: [{xtype: 'tabpanel', itemId: 'rugOnglets', plain: true, listeners: {tabchange: function () {
                            me.dire('', true);
                            me.chercher();
                        }}, items: [
                        {xtype: 'container', title: 'Rattraper', itemId: 'rugRattraper', layout: {type: 'hbox', align: 'stretch'}, items: [
                                {xtype: 'grid', itemId: 'rugBons', title: '1. BL entrés en stock', flex: 3, minWidth: 330, maxWidth: 440, store: me.bons, columnLines: true, margin: '0 6 0 0',
                                    viewConfig: {emptyText: '<div style="padding:12px">Aucun BL entré en stock ne correspond.</div>', deferEmptyText: false, loadMask: true},
                                    columns: [
                                        {text: 'BL', dataIndex: 'reference', flex: 3, renderer: function (v, m) {
                                                m.tdAttr = 'data-qtip="' + me.e(me.e(v)) + '"';
                                                return me.e(v);
                                            }},
                                        {text: 'Date', dataIndex: 'date', width: 90},
                                        {text: 'Grossiste', dataIndex: 'grossiste', flex: 2, renderer: function (v, m) {
                                                m.tdAttr = 'data-qtip="' + me.e(me.e(v)) + '"';
                                                return me.e(v);
                                            }},
                                        {text: 'UG', dataIndex: 'ug', width: 44, align: 'right', tooltip: 'Unités gratuites déjà enregistrées sur ce BL', renderer: nombre}
                                    ],
                                    listeners: {
                                        beforeselect: function (sm, r) {
                                            if (me.envoi || me.saisies().length && me.bon && me.bon.get('id') !== r.get('id')) {
                                                me.dire('Saisie non enregistrée sur le BL ' + me.bon.get('reference') + ' : enregistrez-la ou videz-la d\'abord.', false);
                                                return false;
                                            }
                                        },
                                        select: function (sm, r) {
                                            me.ouvrir(r);
                                        }
                                    },
                                    dockedItems: [{xtype: 'component', dock: 'bottom', itemId: 'rugSuite', padding: '3 6', html: ''}]},
                                {xtype: 'grid', itemId: 'rugLignes', title: '2. Produits du BL', flex: 8, store: me.lignes, columnLines: true,
                                    plugins: [Ext.create('Ext.grid.plugin.CellEditing', {pluginId: 'rugSaisie', clicksToEdit: 1})],
                                    viewConfig: {emptyText: '<div style="padding:12px">Choisissez un BL à gauche.</div>', deferEmptyText: false, markDirty: false, getRowClass: function (r) {
                                            return me.cherche(r) ? 'rug-cherche' : '';
                                        }},
                                    columns: [
                                        {text: 'CIP', dataIndex: 'cip', width: 76, renderer: texte},
                                        {text: 'Produit', dataIndex: 'nom', flex: 1, minWidth: 125, renderer: function (v, m, r) {
                                                m.tdAttr = 'data-qtip="' + me.e(me.e(v)) + '"';
                                                return me.cherche(r) ? '<b>' + me.e(v) + '</b>' : me.e(v);
                                            }},
                                        {text: 'Reçu', dataIndex: 'recu', width: 58, align: 'right', tooltip: 'Boîtes payées reçues, hors UG', renderer: nombre},
                                        {text: 'UG', dataIndex: 'ug', width: 44, align: 'right', tooltip: 'Unités gratuites déjà enregistrées sur ce BL', renderer: nombre},
                                        {text: 'Stock', dataIndex: 'stock', width: 62, align: 'right', tooltip: 'Stock actuel du rayon', renderer: nombre},
                                        champ(106, 'UG oubliées', 'oubliees', {xtype: 'textfield', maskRe: /[0-9]/, maxLength: 4, enforceMaxLength: true, selectOnFocus: true,
                                            listeners: {specialkey: function (c, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        me.suivante();
                                                    }
                                                }}}, function (v) {
                                            return v ? '<b>' + me.f(v) + '</b>' : '';
                                        }, 'Cliquer pour saisir ; Entrée passe au produit suivant'),
                                        {text: 'Ces boîtes sont', dataIndex: 'avecStock', width: 218, sortable: false, tdCls: 'rug-boites', renderer: function (v, m, r) {
                                                return me.choix(r);
                                            }},
                                        champ(80, 'Lot', 'lot', {xtype: 'textfield', maxLength: 40, enforceMaxLength: true, selectOnFocus: true}, function (v) {
                                            return me.e(v);
                                        }, 'Lot du BL, modifiable si les UG portent un autre lot'),
                                        champ(108, 'Péremption', 'peremption', {xtype: 'datefield', format: 'd/m/Y', altFormats: 'Y-m-d|d/m/y|d-m-Y|dmY|dmy', minValue: Ext.Date.add(new Date(), Ext.Date.DAY, 1)}, function (v) {
                                            return me.jour(v);
                                        }, 'Péremption du BL, modifiable')
                                    ],
                                    listeners: {
                                        afterrender: function (g) {
                                            /* derniere cellule de la grille : Tab n'a pas de suivante, la saisie est validee quand meme */
                                            g.getEl().on('keydown', function (e) {
                                                var pl = g.getPlugin('rugSaisie'), actif = pl.getActiveEditor();
                                                if (e.getKey() === e.TAB && actif) {
                                                    Ext.defer(function () {
                                                        if (!g.isDestroyed && pl.getActiveEditor() === actif && actif.editing) {
                                                            pl.completeEdit();
                                                        }
                                                    }, 20);
                                                }
                                            }, null, {capture: true});
                                        },
                                        beforeedit: function (ed, c) {
                                            if (me.envoi) {
                                                return false;
                                            }
                                            /* deja comptees : elles sont deja dans un lot, rien n'y est ajoute */
                                            if (c.field !== 'oubliees' && me.avecStock(c.record) === false) {
                                                me.dire('Boîtes déjà comptées : leur lot ne change pas.', true);
                                                return false;
                                            }
                                            if (c.field === 'oubliees' && !c.value) {
                                                c.value = '';
                                            }
                                        },
                                        edit: function () {
                                            me.calculer();
                                        },
                                        cellclick: function (vue, td, i, r, tr, l, e) {
                                            var b = e.getTarget('.rug-choix');
                                            if (b && !me.envoi) {
                                                r.set('avecStock', b.getAttribute('data-stock') === '1');
                                                me.calculer();
                                            }
                                        }
                                    },
                                    dockedItems: [{xtype: 'toolbar', dock: 'bottom', items: [
                                                {xtype: 'component', itemId: 'rugResume', html: ''}, '->',
                                                {xtype: 'button', itemId: 'rugVider', text: 'Vider la saisie', cls: 'ordo-btn', disabled: true, handler: function () {
                                                        me.vider();
                                                    }},
                                                {xtype: 'button', itemId: 'rugEnregistrer', text: 'Enregistrer les UG', cls: 'ordo-btn-primaire', disabled: true, handler: function (b) {
                                                        me.enregistrer(b);
                                                    }}
                                            ]}]}
                            ]},
                        {xtype: 'grid', title: 'Historique', itemId: 'rugFaits', store: me.faits, columnLines: true,
                            viewConfig: {emptyText: '<div style="padding:12px">Aucun rattrapage.</div>', deferEmptyText: false},
                            columns: [
                                {text: 'Fait le', dataIndex: 'faitLe', width: 118},
                                {text: 'Par', dataIndex: 'auteur', width: 120, renderer: texte},
                                {text: 'BL', dataIndex: 'refBl', width: 110, renderer: texte},
                                {text: 'Grossiste', dataIndex: 'grossiste', width: 110, renderer: texte},
                                {text: 'CIP', dataIndex: 'cip', width: 80, renderer: texte},
                                {text: 'Produit', dataIndex: 'nom', flex: 1, minWidth: 150, renderer: texte},
                                {text: 'UG', dataIndex: 'quantite', width: 50, align: 'right', renderer: nombre},
                                {text: 'Stock', dataIndex: 'stockApres', width: 100, align: 'right', tooltip: 'Stock du rayon avant et après', renderer: function (v, m, r) {
                                        return r.get('avecStock') ? me.f(r.get('stockAvant')) + ' → ' + me.f(v) : 'inchangé';
                                    }},
                                {text: 'UG en stock', dataIndex: 'ugApres', width: 90, align: 'right', renderer: function (v, m, r) {
                                        return me.f(r.get('ugAvant')) + ' → ' + me.f(v);
                                    }},
                                {text: 'État', dataIndex: 'annuleLe', width: 175, renderer: function (v, m, r) {
                                        m.tdAttr = v ? 'data-qtip="' + me.e(me.e('Annulé par ' + r.get('annulePar'))) + '"' : '';
                                        return v ? '<b style="color:#b91c1c">Annulé le ' + me.e(v) + '</b>' : r.get('blAnnule') ? '<b style="color:#b91c1c">BL annulé</b>' : 'Enregistré';
                                    }}
                            ],
                            listeners: {selectionchange: function () {
                                    me.majAnnuler();
                                }},
                            dockedItems: [{xtype: 'pagingtoolbar', dock: 'bottom', store: me.faits, displayInfo: true},
                                {xtype: 'toolbar', dock: 'bottom', items: [
                                        {xtype: 'button', itemId: 'rugAnnuler', text: 'Annuler ce rattrapage', cls: 'ordo-btn', disabled: true, handler: function (b) {
                                                me.annuler(b);
                                            }}
                                    ]}]}
                    ]}]
        });
        me.recherche = '';
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.chercher();
        });
    },

    e: function (v) {
        return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
    },

    f: function (v) {
        return String(Math.round(Number(v || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },

    jour: function (v) {
        return v ? this.e(String(v).split('-').reverse().join('/')) : '';
    },

    dire: function (texte, ok) {
        this.down('#rugRetour').update('<span style="display:block;line-height:16px;white-space:normal;font-weight:bold;color:' + (ok ? '#15803d' : '#b91c1c') + '">' + this.e(texte) + '</span>');
    },

    surHistorique: function () {
        return this.down('#rugOnglets').getActiveTab().itemId === 'rugFaits';
    },

    chercher: function () {
        var me = this;
        me.recherche = Ext.String.trim(me.down('#rugRecherche').getValue() || '');
        if (me.surHistorique()) {
            me.faits.loadPage(1);
        } else if (me.saisies().length) {
            me.dire('Saisie non enregistrée sur le BL ' + me.bon.get('reference') + ' : enregistrez-la ou videz-la d\'abord.', false);
        } else {
            me.bons.load();
        }
    },

    /** Produit trouve par la recherche : mis en avant dans le BL. */
    cherche: function (r) {
        var q = this.recherche.toLowerCase();
        return !!q && (String(r.get('cip')).toLowerCase().indexOf(q) === 0 || String(r.get('nom')).toLowerCase().indexOf(q) >= 0);
    },

    titrer: function () {
        this.down('#rugLignes').setTitle('2. Produits du BL' + (this.bon ? ' ' + this.e(this.bon.get('reference')) + ' (' + this.e(this.bon.get('date')) + ')' : ''));
        this.calculer();
    },

    ouvrir: function (r) {
        var me = this, grille = me.down('#rugLignes');
        me.bon = r;
        me.lignes.removeAll();
        me.titrer();
        me.dire('', true);
        grille.setLoading('Lecture du BL…');
        Ext.Ajax.request({
            url: '../api/v1/rattrapage-ug/bons/' + encodeURIComponent(r.get('id')) + '/lignes', timeout: 60000,
            callback: function (o, s, rep) {
                if (me.isDestroyed || me.bon !== r) {
                    return;
                }
                grille.setLoading(false);
                var j = Ext.JSON.decode(rep.responseText || '', true) || {};
                if (j.success !== true) {
                    me.dire(j.msg || 'Produits du BL indisponibles : réessayez.', false);
                    return;
                }
                me.lignes.loadData(j.data);
                var i = me.lignes.findBy(function (l) {
                    return me.cherche(l);
                });
                if (i > 0) {
                    grille.getView().getNode(i).scrollIntoView();
                }
                me.calculer();
            }
        });
    },

    saisies: function () {
        return this.lignes.queryBy(function (r) {
            return r.get('oubliees') > 0;
        }).items;
    },

    /** Sans inventaire ni ajustement depuis l'entree : ajoutees au stock, sauf choix contraire. */
    avecStock: function (r) {
        var v = r.get('avecStock');
        return v === true || v === false ? v : r.get('dejaComptees') ? null : true;
    },

    choix: function (r) {
        if (!(r.get('oubliees') > 0)) {
            return r.get('dejaComptees') ? '<span style="white-space:normal;color:#92400e">' + this.e(r.get('dejaComptees')) + '</span>' : '';
        }
        var v = this.avecStock(r), bouton = function (stock, texte, bulle) {
            var actif = v === stock;
            return '<button type="button" class="rug-choix" data-stock="' + (stock ? 1 : 0) + '" aria-pressed="' + actif + '" data-qtip="' + bulle
                    + '" style="font:inherit;font-weight:' + (actif ? 'bold' : 'normal') + ';padding:3px 7px;white-space:nowrap;border-radius:4px;cursor:pointer;border:1px solid '
                    + (actif ? '#17987e;background:#17987e;color:#fff' : '#94a3b8;background:#fff;color:#1f2937') + '">' + texte + '</button>';
        };
        return '<div style="display:flex;gap:4px;overflow:visible">' + bouton(true, 'À ajouter', 'Les boîtes entrent au rayon : stock et UG augmentent')
                + bouton(false, 'Déjà comptées', 'Les boîtes sont déjà dans le stock : seule la quantité UG augmente') + '</div>'
                + (r.get('dejaComptees') ? '<div style="white-space:normal;margin-top:3px;color:' + (v === null ? '#b91c1c;font-weight:bold' : '#92400e') + '">'
                        + this.e(r.get('dejaComptees')) + (v === null ? ' : choisissez' : '') + '</div>' : '');
    },

    calculer: function () {
        var me = this, l = me.saisies(), boites = 0, stock = 0;
        Ext.each(l, function (r) {
            boites += r.get('oubliees');
            stock += me.avecStock(r) ? r.get('oubliees') : 0;
        });
        me.down('#rugResume').update(l.length ? '<b>' + me.f(boites) + '</b> UG sur <b>' + l.length + '</b> produit(s), dont <b>' + me.f(stock) + '</b> à ajouter au stock' : '');
        me.down('#rugEnregistrer').setDisabled(!l.length || !!me.envoi);
        me.down('#rugVider').setDisabled(!l.length || !!me.envoi);
    },

    vider: function () {
        Ext.each(this.saisies(), function (r) {
            r.set({oubliees: 0, avecStock: null});
        });
        this.dire('', true);
        this.calculer();
    },

    /** Entree : la cellule « UG oubliees » du produit suivant s'ouvre. */
    suivante: function () {
        var me = this, grille = me.down('#rugLignes'), ed = grille.getPlugin('rugSaisie'), c = ed.context, i = c ? c.rowIdx + 1 : 0;
        if (i < me.lignes.getCount()) {
            Ext.defer(function () {
                if (!me.isDestroyed) {
                    ed.startEdit(me.lignes.getAt(i), grille.down('gridcolumn[dataIndex=oubliees]'));
                }
            }, 60);
        }
    },

    enregistrer: function (b) {
        var me = this, l = me.saisies(), aChoisir = Ext.Array.filter(l, function (r) {
            return me.avecStock(r) === null;
        });
        if (!l.length) {
            return;
        }
        if (aChoisir.length) {
            me.dire(aChoisir[0].get('nom') + ' : ' + aChoisir[0].get('dejaComptees') + ' depuis l\'entrée. Choisissez « À ajouter » ou « Déjà comptées ».', false);
            me.down('#rugLignes').getView().getNode(aChoisir[0]).scrollIntoView();
            return;
        }
        var boites = Ext.Array.sum(Ext.Array.map(l, function (r) {
            return r.get('oubliees');
        })), corps = {blId: me.bon.get('id'), lignes: Ext.Array.map(l, function (r) {
                return {detailId: r.get('detailId'), ugVues: r.get('ug'), quantite: r.get('oubliees'), avecStock: me.avecStock(r), comptages: r.get('comptages'), lot: r.get('lot'), peremption: r.get('peremption')};
            })};
        PrestigeConfirmation.bouton(b, 'Confirmer : ' + me.f(boites) + ' UG ?', function () {
            /* la saisie a pu changer pendant la confirmation : rien ne part, l'utilisateur confirme ce qu'il voit */
            if (Ext.encode(Ext.Array.map(me.saisies(), function (r) {
                return [r.get('detailId'), r.get('oubliees'), me.avecStock(r), r.get('lot'), r.get('peremption')];
            })) !== Ext.encode(Ext.Array.map(corps.lignes, function (x) {
                return [x.detailId, x.quantite, x.avecStock, x.lot, x.peremption];
            }))) {
                me.dire('La saisie a changé : cliquez de nouveau sur « Enregistrer les UG ».', false);
                return;
            }
            me.envoyer('', corps, function (o) {
                var bon = me.bon;
                bon.set('ug', bon.get('ug') + o.boites);
                bon.commit();
                me.ouvrir(bon);
                me.dire(me.f(o.boites) + ' UG enregistrée(s) sur ' + o.produits + ' produit(s) du BL ' + bon.get('reference') + '.', true);
            });
        });
    },

    choisi: function () {
        return this.down('#rugFaits').getSelectionModel().getSelection()[0];
    },

    majAnnuler: function () {
        var r = this.choisi();
        this.down('#rugAnnuler').setDisabled(!r || !r.get('annulable') || !!this.envoi);
    },

    annuler: function (b) {
        var me = this, r = me.choisi();
        if (!r) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : retirer ' + me.f(r.get('quantite')) + ' UG ?', function () {
            if (me.choisi() !== r) {
                me.dire('La ligne choisie a changé : recommencez.', false);
                return;
            }
            me.envoyer('/' + encodeURIComponent(r.get('id')) + '/annuler', {}, function (o) {
                me.dire('Rattrapage annulé : ' + me.f(o.boites) + ' UG retirée(s), ' + r.get('nom') + '.', true);
                me.lignes.removeAll();
                me.faits.load();
            });
        });
    },

    /** Un seul envoi a la fois ; sans reponse, l'ecran dit de verifier avant de recommencer. */
    envoyer: function (chemin, corps, apres) {
        var me = this;
        if (me.envoi) {
            return;
        }
        me.envoi = true;
        me.calculer();
        me.majAnnuler();
        me.dire('En cours…', true);
        Ext.Ajax.request({
            url: '../api/v1/rattrapage-ug' + chemin, method: 'POST', timeout: 60000, headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode(corps),
            callback: function (q, s, rep) {
                var o = Ext.JSON.decode(rep.responseText || '', true) || {};
                me.envoi = false;
                if (me.isDestroyed) {
                    return;
                }
                me.calculer();
                me.majAnnuler();
                if (o.success === true) {
                    apres(o);
                } else {
                    me.dire(o.msg || 'Le serveur n\'a pas répondu : vérifiez l\'historique avant de recommencer.', false);
                }
            }
        });
    }
});
