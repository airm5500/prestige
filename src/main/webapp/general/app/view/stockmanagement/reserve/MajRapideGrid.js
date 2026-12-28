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
 * Retours du 11/12 (point A) :
 *  - a l'ouverture de l'onglet, le curseur est dans la recherche du produit ; un code scanne (CIP ou EAN) suivi
 *    d'Entree ajoute le produit reconnu ;
 *  - le produit ajoute se place en tete du panier et la saisie « Nouvelle reserve » (avant « Nouveau rayon ») s'ouvre ;
 *  - l'autre valeur se recalcule a chaque frappe ; une valeur hors de 0..total est signalee tout de suite ;
 *  - Entree dans une saisie, ou la validation, ramene le curseur dans la recherche du produit ;
 *  - « Valider » est vert ; « Annuler » vide le panier et revient aux SUGGESTIONS, confirmation dans le bouton ;
 *  - listes des motifs assez larges pour leurs libelles ; en-tetes contrastes.
 * Demande du 11/12 (MAJ enregistrees, MajRapidesPanel) : la saisie est liee a une MAJ (majId). Chaque ajout, saisie ou
 * retrait est enregistre au serveur : l'auteur reprend sa MAJ d'un autre poste. « Valider » valide les lignes de la
 * MAJ ; « Terminer la MAJ » la ferme ; « Annuler » retire les lignes non validees et sort ; « ← Liste des MAJ » revient
 * a la liste, la MAJ restant en cours.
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
                        xtype: 'button', itemId: 'mrRetourListe', text: '← Liste des MAJ', hidden: true,
                        handler: function () {
                            me.retourListe();
                        }
                    }, {
                        xtype: 'tbtext', itemId: 'mrTitre', hidden: true, text: ''
                    }, {
                        xtype: 'combo', itemId: 'mrProduit', width: 380, store: produits, queryMode: 'remote',
                        queryParam: 'query', minChars: 2, hideTrigger: true, displayField: 'designation',
                        valueField: 'id', emptyText: 'Produit : nom, CIP ou code scanné', typeAhead: false,
                        /* retours du 11/12, A7 : Entree sans ligne choisie = recherche exacte du code (scan) */
                        autoSelect: false, enableKeyEvents: true,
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
                            },
                            specialkey: function (c, e) {
                                if (e.getKey() !== e.ENTER) {
                                    return;
                                }
                                var picker = c.isExpanded && c.getPicker();
                                if (picker && picker.highlightedItem) {
                                    return; /* une ligne de la liste est choisie : l'evenement select l'ajoute */
                                }
                                e.stopEvent();
                                me.chercherCode(c);
                            }
                        }
                    }, {
                        xtype: 'combo', itemId: 'mrMotifDefaut', width: 360, store: me.motifs, queryMode: 'local',
                        displayField: 'libelle', valueField: 'id', editable: false, forceSelection: true,
                        fieldLabel: 'Motif proposé', labelWidth: 90, matchFieldWidth: false,
                        listConfig: {minWidth: 270, maxWidth: 520, cls: 'mr-liste-motifs'},
                        listeners: {
                            select: function (c) {
                                /* les lignes sans motif prennent celui-ci */
                                me.store.each(function (r) {
                                    if (!r.get('motifId')) {
                                        r.set('motifId', c.getValue());
                                        me.enregistrer(r);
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
                            me.store.each(function (r) {
                                me.retirerServeur(r);
                            });
                            me.store.removeAll();
                            me.majBandeau();
                        }
                    }]
            }, {
                xtype: 'toolbar', dock: 'bottom', itemId: 'mrBas', items: [{
                        xtype: 'tbtext', itemId: 'mrCompteur', flex: 1,
                        text: 'Panier vide : ajoutez un produit. Saisissez le rayon ou la réserve, l\'autre se calcule.'
                    }, {
                        /* retours du 11/12, A9 : Annuler, confirmation dans le bouton ; « Non » a cote */
                        xtype: 'button', itemId: 'mrAnnuler', text: 'Annuler', cls: 'mr-annuler', scale: 'medium',
                        handler: function (b) {
                            me.annuler(b);
                        }
                    }, {
                        xtype: 'button', itemId: 'mrAnnulerNon', text: 'Non', cls: 'mr-annuler-non', scale: 'medium',
                        hidden: true,
                        handler: function () {
                            me.annulerAbandon();
                        }
                    }, {
                        /* demande du 11/12 : ferme la MAJ (plus rien a valider) */
                        xtype: 'button', itemId: 'mrTerminer', text: 'Terminer la MAJ', scale: 'medium', hidden: true,
                        handler: function (b) {
                            me.terminer(b);
                        }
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
        /* Entree termine la saisie et ramene le curseur dans la recherche du produit (retours du 11/12, A6) */
        var retourSurEntree = function (f, e) {
            if (e.getKey() === e.ENTER) {
                me.retourProduit = true;
            }
        };
        /* saisie d'une quantite : entier, jamais negatif (le signe moins ne se tape pas), l'autre valeur suit
           a chaque frappe (retours du 11/12, A4 et A5) */
        var editeurQte = function (champ) {
            /* allowExponential (vrai par defaut en ExtJS 4.2) laissait taper « - », « + » et « e » : chiffres seuls */
            return {xtype: 'numberfield', minValue: 0, allowDecimals: false, allowExponential: false, maskRe: /[0-9]/,
                /* la validation d'ExtJS a chaque frappe effacait le signalement « entre 0 et N » pose par saisieEnDirect ;
                   une valeur hors total reste acceptee a la validation de la cellule et la ligne la refuse (plan du 08/12) */
                validateOnChange: false,
                /* un collage passe outre maskRe : sans cette regle, « 1.5 » etait arrondi a 2 en silence ; refuse, la cellule
                   reprend sa valeur d'avant */
                validator: function (brut) {
                    return /^\s*\d*\s*$/.test(String(brut === null || brut === undefined ? '' : brut))
                            || 'Nombre entier, sans signe ni décimale';
                },
                hideTrigger: true, selectOnFocus: true,
                enableKeyEvents: true, itemId: 'mrSaisie-' + champ,
                listeners: {
                    change: function (f, v) {
                        me.saisieEnDirect(champ, f, v);
                    },
                    specialkey: retourSurEntree
                }};
        };
        me.columns = [
            {header: 'CIP', dataIndex: 'cip', width: 80},
            {header: 'Désignation', dataIndex: 'designation', flex: 2, minWidth: 160},
            /* en-tetes sur deux lignes : lisibles en entier sans defilement horizontal a 1280 */
            {header: 'Rayon<br>actuel', dataIndex: 'rayonVu', width: 72, align: 'center'},
            {header: 'Réserve<br>actuelle', dataIndex: 'reserveVu', width: 80, align: 'center'},
            {header: 'Total', width: 52, align: 'center', renderer: function (v, m, r) {
                    return r.get('rayonVu') + r.get('reserveVu');
                }},
            /* retours du 11/12, A3 : « Nouvelle reserve » d'abord, c'est elle qui recoit la saisie */
            {header: 'Nouvelle<br>réserve', dataIndex: 'reserve', width: 88, align: 'center', tdCls: 'mr-saisie',
                editor: editeurQte('reserve'), renderer: nombre},
            {header: 'Nouveau<br>rayon', dataIndex: 'rayon', width: 84, align: 'center', tdCls: 'mr-saisie',
                editor: editeurQte('rayon'), renderer: nombre},
            {header: 'Motif', dataIndex: 'motifId', width: 170, tdCls: 'mr-saisie',
                editor: {xtype: 'combo', store: me.motifs, queryMode: 'local', displayField: 'libelle',
                    valueField: 'id', editable: false, forceSelection: true, matchFieldWidth: false,
                    listConfig: {minWidth: 270, maxWidth: 520, cls: 'mr-liste-motifs'},
                    listeners: {specialkey: retourSurEntree}},
                renderer: function (v) {
                    var r = v ? me.motifs.findRecord('id', v, 0, false, true, true) : null;
                    return r ? Ext.String.htmlEncode(r.get('libelle'))
                            : '<span style="color:#b42318">à choisir</span>';
                }},
            {header: 'Commentaire', dataIndex: 'commentaire', flex: 1, minWidth: 110, tdCls: 'mr-saisie',
                editor: {xtype: 'textfield', maxLength: 255, enforceMaxLength: true,
                    listeners: {specialkey: retourSurEntree}},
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
                /* ✓ et ✕ entiers (58 rognait le ✕) */
                header: '', width: 72, align: 'center', sortable: false, menuDisabled: true,
                renderer: function () {
                    return '<span class="mr-valider-ligne" data-qtip="Valider ce produit seul">&#10003;</span>'
                            + '<span class="mr-retirer-ligne" data-qtip="Retirer du panier">&#10005;</span>';
                }
            }
        ];
        me.listeners = {
            /* retours du 11/12, A6 : en-tetes jamais coupes (meme regle que le suivi des mouvements) */
            afterrender: function (g) {
                if (window.PrestigeEntetes) {
                    PrestigeEntetes.suivre(g);
                    /* carte cachee au rendu (en-tetes de largeur nulle) : ajustee quand elle s'affiche */
                    g.on('activate', function () {
                        Ext.defer(PrestigeEntetes.ajuster, 50, null, [g]);
                    });
                }
            },
            cellclick: function (v, td, col, rec, tr, row, e) {
                if (e.getTarget('.mr-valider-ligne')) {
                    me.valider(null, rec);
                } else if (e.getTarget('.mr-retirer-ligne')) {
                    me.retirerServeur(rec);
                    me.store.remove(rec);
                    me.majBandeau();
                }
            }
        };

        me.plugins = [Ext.create('Ext.grid.plugin.CellEditing', {
                clicksToEdit: 1, pluginId: 'mrEdition',
                listeners: {
                    edit: function (ed, e) {
                        /* ExtJS rend le focus a la grille un instant apres la saisie : si l'utilisateur est deja ailleurs
                           (clic dans la recherche du produit pour en ajouter un autre), sa frappe n'est pas detournee */
                        var a = document.activeElement, v = me.getView();
                        if (a && a !== document.body && v.el && !v.el.contains(a) && v.cancelFocus) {
                            v.cancelFocus();
                        }
                        me.apresSaisie(e.record, e.field);
                        me.enregistrer(e.record);
                        me.retourSiEntree();
                    },
                    canceledit: function (ed, e) {
                        /* la valeur calculee montree pendant la saisie est retiree : la ligne reprend le store */
                        if (e && e.record && me.store.indexOf(e.record) >= 0) {
                            me.getView().refreshNode(me.store.indexOf(e.record));
                        }
                        /* Echap : retour a la recherche du produit, comme Entree */
                        me.retourProduit = false;
                        me.focusProduit();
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
                    /* retours du 11/12, A6 : en-tetes lisibles (texte fonce, gras) */
                    + '.mr-grille .x-column-header .x-column-header-text{color:#1f2d3d !important;font-weight:bold !important}'
                    /* retours du 11/12, A8 : Valider en vert, texte blanc dans tous les etats */
                    + '.x-btn.mr-valider.mr-valider.mr-valider{background:#2e7d32 !important;background-image:none !important;border-color:#1b5e20 !important}'
                    + '.x-btn.mr-valider.mr-valider.mr-valider.x-btn-over{background:#276b2b !important}'
                    + '.x-btn.mr-valider.mr-valider.mr-valider .x-btn-inner{color:#fff !important;font-weight:bold}'
                    + '.x-btn.mr-valider.mr-valider.mr-valider.x-btn-disabled{background:#8fb592 !important;opacity:1 !important}'
                    + '.x-btn.mr-valider.mr-valider.mr-valider.x-btn-disabled .x-btn-inner{color:#fff !important}'
                    + '.x-btn.mr-annuler.mr-annuler.mr-confirmer{background:#b42318 !important;background-image:none !important;border-color:#8a1a12 !important}'
                    + '.x-btn.mr-annuler.mr-annuler.mr-confirmer .x-btn-inner{color:#fff !important;font-weight:bold}'
                    + '.mr-liste-motifs .x-boundlist-item{white-space:nowrap}';
            document.head.appendChild(s);
        }
        me.callParent();
    },

    /** Appele par le gestionnaire a l'ouverture de l'onglet : les motifs, une fois. */
    reloadGrid: function () {
        var me = this;
        /* retours du 11/12, A2 : a chaque ouverture de l'onglet, le curseur va dans la recherche du produit */
        me.focusProduit();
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
            me.saisirReserve(deja);
            return;
        }
        var defaut = me.down('#mrMotifDefaut');
        /* retours du 11/12, A3 et A6 : le produit ajoute vient en tete, sous la recherche, et la saisie de la
           nouvelle reserve s'ouvre */
        var rec = me.store.insert(0, {id: p.id, cip: p.cip, designation: p.designation, rayonVu: p.rayon,
            reserveVu: p.reserve, rayon: null, reserve: null, motifId: defaut ? defaut.getValue() : null,
            commentaire: '', etat: '', etatType: ''})[0];
        me.majBandeau();
        me.enregistrer(rec);
        me.saisirReserve(rec);
    },

    /** Demande du 11/12 : ouvre la saisie d'une MAJ enregistree (r = detail renvoye par le serveur). */
    ouvrir: function (r) {
        var me = this;
        me.majId = r.id;
        me.nbValidees = 0;
        var lignes = [];
        Ext.each(r.lignes || [], function (l) {
            if (l.statut !== 'A_VALIDER') {
                me.nbValidees++;
                return;
            }
            lignes.push({id: l.id, cip: l.cip, designation: l.designation, rayonVu: l.rayonVu, reserveVu: l.reserveVu,
                rayon: l.rayon, reserve: l.reserve, motifId: l.motifId, commentaire: l.commentaire || '',
                etat: l.etat || '', etatType: l.etat ? 'refus' : ''});
        });
        me.store.loadData(lignes);
        me.down('#mrTitre').setText('<b>MAJ n° ' + r.id + '</b> · ' + Ext.String.htmlEncode(r.operateur || '')
                + ' · ' + Ext.String.htmlEncode(r.dtCreation || ''));
        Ext.each(['#mrRetourListe', '#mrTitre', '#mrTerminer'], function (q) {
            me.down(q).show();
        });
        me.majBandeau();
        me.reloadGrid();
    },

    url: function (suite) {
        return '../api/v1/reserve/maj-rapides/' + this.majId + (suite || '');
    },

    /** Ligne enregistree au serveur (ajout ou modification) ; un refus ou un produit deja ailleurs est affiche. */
    enregistrer: function (rec) {
        var me = this;
        if (!me.majId || !rec) {
            return;
        }
        Ext.Ajax.request({
            url: me.url('/lignes'), method: 'PUT',
            jsonData: {lg_FAMILLE_ID: rec.get('id'), rayonVu: rec.get('rayonVu'), reserveVu: rec.get('reserveVu'),
                rayon: rec.get('rayon'), reserve: rec.get('reserve'), motifId: rec.get('motifId') || 0,
                commentaire: rec.get('commentaire') || ''},
            callback: function (opt, ok, resp) {
                var r = ok ? Ext.decode(resp.responseText, true) : null;
                if (me.isDestroyed || me.store.indexOf(rec) < 0) {
                    return;
                }
                if (!r || !r.success) {
                    if (r && r.deja) {
                        me.store.remove(rec);
                        me.signaler(Ext.String.htmlEncode(rec.get('designation')) + ' : déjà validé dans cette MAJ.');
                        me.majBandeau();
                        return;
                    }
                    rec.set({etat: (r && (r.msg || r.message)) || 'Ligne non enregistrée : réessayez.',
                        etatType: 'refus'});
                } else if (r.ailleurs) {
                    rec.set({etat: r.ailleurs, etatType: 'info'});
                } else if (rec.get('etatType') !== 'refus') {
                    rec.set({etat: '', etatType: ''});
                }
                me.majBandeau();
            }
        });
    },

    retirerServeur: function (rec) {
        if (this.majId && rec) {
            Ext.Ajax.request({url: this.url('/lignes/' + encodeURIComponent(rec.get('id'))), method: 'DELETE'});
        }
    },

    /** « ← Liste des MAJ » : la MAJ reste en cours, les saisies sont deja enregistrees. */
    retourListe: function () {
        var me = this, ed = me.getPlugin('mrEdition');
        if (ed && ed.editing) {
            ed.completeEdit();
        }
        me.annulerAbandon();
        /* contre-verification Codex : une MAJ quittee sans aucun produit n'est pas gardee (supprimee au serveur) */
        if (me.majId && !me.store.getCount() && !me.nbValidees) {
            /* la liste se recharge apres la suppression : elle ne montre pas la MAJ vide */
            Ext.Ajax.request({url: me.url('/abandonner'), method: 'POST', jsonData: {}, callback: function () {
                    me.fermer();
                }});
            return;
        }
        me.fermer();
    },

    /** Vide l'ecran de saisie et revient a la liste du panneau. */
    fermer: function () {
        var me = this;
        me.majId = null;
        me.store.removeAll();
        Ext.each(['#mrRetourListe', '#mrTitre', '#mrTerminer'], function (q) {
            me.down(q).hide();
        });
        me.majBandeau();
        if (me.panneau && !me.panneau.isDestroyed) {
            me.panneau.afficherListe();
        }
    },

    terminer: function (b) {
        var me = this;
        if (!me.majId) {
            return;
        }
        var fin = PrestigeChargement.occuper(b, 'Clôture');
        Ext.Ajax.request({
            url: me.url('/terminer'), method: 'POST', jsonData: {},
            callback: function (opt, ok, resp) {
                var r = Ext.decode(resp && resp.responseText, true);
                if (!ok || !r || !r.success) {
                    fin('Refusé', false);
                    me.signaler(Ext.String.htmlEncode((r && (r.msg || r.message)) || 'Pas de réponse du serveur.'));
                    return;
                }
                fin('Terminée', true);
                me.fermer();
            }
        });
    },

    /** Ouvre la saisie « Nouvelle reserve » de la ligne. */
    saisirReserve: function (rec) {
        var me = this;
        Ext.defer(function () {
            if (me.isDestroyed || me.store.indexOf(rec) < 0) {
                return;
            }
            var col = me.headerCt.down('gridcolumn[dataIndex=reserve]');
            me.getView().focusRow(rec);
            me.getPlugin('mrEdition').startEdit(rec, col);
        }, 60);
    },

    /** Curseur dans la recherche du produit, pret pour le suivant. */
    focusProduit: function () {
        var me = this;
        Ext.defer(function () {
            var c = !me.isDestroyed && me.down('#mrProduit');
            if (c && c.isVisible(true)) {
                c.focus(true);
            }
        }, 80);
    },

    retourSiEntree: function () {
        var me = this;
        /* le drapeau est pose par la touche Entree, dans le meme evenement clavier : lu juste apres */
        Ext.defer(function () {
            if (me.retourProduit) {
                me.retourProduit = false;
                me.focusProduit();
            }
        }, 1);
    },

    /** Entree dans la recherche sans ligne choisie : le code (scan ou saisie) est cherche tel quel. */
    chercherCode: function (c) {
        var me = this, code = Ext.String.trim(c.getRawValue() || '');
        if (!code) {
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/reserve/maj-rapide/produits', method: 'GET', params: {query: code, limit: 15},
            callback: function (opt, ok, resp) {
                var r = ok ? Ext.decode(resp.responseText, true) : null, liste = (r && r.data) || [];
                var exacts = Ext.Array.filter(liste, function (x) {
                    return x.exact === true;
                });
                var choisi = exacts.length === 1 ? exacts[0] : (exacts.length === 0 && liste.length === 1 ? liste[0] : null);
                if (choisi) {
                    c.collapse();
                    c.clearValue();
                    me.ajouter(choisi);
                    return;
                }
                if (!liste.length) {
                    me.signaler('Aucun produit suivi en réserve pour « ' + Ext.String.htmlEncode(code) + ' ».');
                    c.focus(true);
                    return;
                }
                /* plusieurs produits : la liste s'ouvre, on choisit */
                c.doQuery(code, true);
            }
        });
    },

    /** Message passager dans le bandeau du bas (code inconnu). */
    signaler: function (texte) {
        var me = this, c = me.down('#mrCompteur');
        if (c) {
            c.setText('<b style="color:#b42318" class="mr-signal">' + texte + '</b>');
        }
        clearTimeout(me.signalMinuteur);
        me.signalMinuteur = setTimeout(function () {
            if (!me.isDestroyed) {
                me.majBandeau();
            }
        }, 5000);
    },

    /** Saisie en cours d'une quantite : l'autre valeur suit, une valeur hors de 0..total est signalee. */
    saisieEnDirect: function (champ, f, v) {
        var me = this, ed = me.getPlugin('mrEdition'), ctx = ed && ed.context;
        var rec = ctx && ctx.record;
        if (!rec || !ed.editing) {
            return;
        }
        var S = testextjs.view.stockmanagement.reserve.MajRapideGrid;
        var total = rec.get('rayonVu') + rec.get('reserveVu'), autre = champ === 'rayon' ? 'reserve' : 'rayon';
        if (!/^\s*\d*\s*$/.test(f.getRawValue() || '')) {
            f.markInvalid('Nombre entier, sans signe ni décimale');
            me.afficherAutre(rec, autre, null);
            return;
        }
        if (v === null || v === undefined || v === '') {
            me.afficherAutre(rec, autre, null);
            return;
        }
        var deduit = S.completer(total, champ, v);
        if (deduit === null) {
            f.markInvalid((champ === 'rayon' ? 'Rayon' : 'Réserve') + ' entre 0 et ' + total + ' (stock total)');
            me.afficherAutre(rec, autre, null);
        } else {
            f.clearInvalid();
            me.afficherAutre(rec, autre, deduit);
        }
    },

    /** Montre la valeur calculee dans la cellule voisine pendant la saisie, sans toucher a l'editeur ouvert. */
    afficherAutre: function (rec, autre, valeur) {
        var me = this, col = me.headerCt.down('gridcolumn[dataIndex=' + autre + ']');
        var noeud = me.getView().getNode(rec), td = noeud && col ? Ext.fly(noeud).down(col.getCellInnerSelector()) : null;
        if (td) {
            td.dom.innerHTML = valeur === null ? '' : String(valeur);
        }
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
        if (me.majId && me.nbValidees) {
            t += ' · ' + me.nbValidees + ' déjà validé' + (me.nbValidees > 1 ? 's' : '') + ' dans cette MAJ';
        }
        var c = me.down('#mrCompteur');
        if (c) {
            c.setText(t);
        }
        me.down('#mrValider').setDisabled(n === 0);
        me.down('#mrVider').setDisabled(n === 0);
    },

    /**
     * Journaux d'appaul du 24/12 : chaque ligne modifiee remettait l'ecran en page (9,3 s d'ecran fige pour un grand
     * panier). Le geste entier n'en demande plus qu'une, a la fin.
     */
    enUneMiseEnPage: function (geste) {
        Ext.suspendLayouts();
        try {
            geste();
        } finally {
            Ext.resumeLayouts(true);
        }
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
        me.enUneMiseEnPage(function () {
            Ext.each(recs, function (r) {
                r.set({etat: 'Validation…', etatType: 'info'});
            });
        });
        var lignes = Ext.Array.map(recs, function (r) {
            return {lg_FAMILLE_ID: r.get('id'), rayonVu: r.get('rayonVu'), reserveVu: r.get('reserveVu'),
                rayon: r.get('rayon'), reserve: r.get('reserve'), motifId: r.get('motifId') || 0,
                commentaire: r.get('commentaire') || ''};
        });
        Ext.Ajax.request({
            url: me.majId ? me.url('/valider') : '../api/v1/reserve/maj-rapide', method: 'POST',
            jsonData: me.majId ? {lignes: lignes, familles: seule ? [seule.get('id')] : []} : {lignes: lignes},
            callback: function (opt, ok, resp) {
                me.enCours = false;
                var r = Ext.decode(resp && resp.responseText, true);
                if (!ok || !r || !r.details) {
                    me.enUneMiseEnPage(function () {
                        Ext.each(recs, function (x) {
                            x.set({etat: (r && (r.msg || r.message)) || 'Pas de réponse du serveur : réessayez.',
                                etatType: 'refus'});
                        });
                    });
                    if (fin) {
                        fin('Échec', false);
                    }
                    me.majBandeau();
                    return;
                }
                var acceptes = [];
                me.enUneMiseEnPage(function () {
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
                });
                me.nbValidees = (me.nbValidees || 0) + acceptes.length;
                me.focusProduit();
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
    },

    /**
     * Retours du 11/12, A9 : « Annuler ». Panier vide : retour direct a l'onglet SUGGESTIONS. Sinon le bouton demande
     * « Vider la liste et sortir ? » (confirmation dans le bouton, regle du projet) : un second clic vide et sort,
     * « Non » (ou 6 s sans reponse) laisse tout en place.
     */
    annuler: function (b) {
        var me = this;
        if (me.store.getCount() && !b.aConfirmer) {
            b.aConfirmer = true;
            b.addCls('mr-confirmer');
            b.setText('Vider la liste et sortir ? Oui');
            me.down('#mrAnnulerNon').show();
            clearTimeout(me.annulerMinuteur);
            me.annulerMinuteur = setTimeout(function () {
                if (!me.isDestroyed) {
                    me.annulerAbandon();
                }
            }, 6000);
            return;
        }
        me.annulerAbandon();
        var ed = me.getPlugin('mrEdition');
        if (ed && ed.editing) {
            ed.cancelEdit();
        }
        if (me.majId) {
            /* demande du 11/12 : les lignes non validees sont retirees ; une MAJ sans ligne validee disparait */
            Ext.Ajax.request({url: me.url('/abandonner'), method: 'POST', jsonData: {}});
            me.fermer();
        }
        me.store.removeAll();
        me.majBandeau();
        var onglets = me.up('tabpanel'), cible = onglets && (onglets.down('#ongletSuggestions') || onglets.items.getAt(0));
        if (cible) {
            onglets.setActiveTab(cible);
        }
    },

    /** « Non » : la demande est retiree, le panier reste. */
    annulerAbandon: function () {
        var me = this, b = me.down('#mrAnnuler');
        clearTimeout(me.annulerMinuteur);
        if (b) {
            b.aConfirmer = false;
            b.removeCls('mr-confirmer');
            b.setText('Annuler');
        }
        var non = me.down('#mrAnnulerNon');
        if (non) {
            non.hide();
        }
    }
});
