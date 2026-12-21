/* global Ext */

// Fenetre de traitement d'une suggestion de reserve.
//
// Traitement en DEUX TEMPS : on ajuste d'abord les quantites retenues (aucun stock
// ne bouge), puis le bouton "Traiter" execute les mouvements et affiche le compte
// rendu detaille.
//
// Saisie au clavier reprise du gestionnaire de suggestions de commande :
//   - Entree sur une quantite   -> enregistre puis passe au produit suivant
//   - Entree sur la valeur zero -> retire la ligne, sans aucun mouvement de stock
Ext.define('testextjs.view.stockmanagement.reserve.action.traitementSuggestion', {
    extend: 'Ext.window.Window',
    xtype: 'reservetraitementsuggestion',
    requires: ['Ext.grid.*', 'Ext.data.*', 'Ext.window.Window'],
    config: {
        suggestionid: '',
        parentview: null,
        /** Retours du 25/10 (point 10) : identifiants des produits a montrer seuls (produits d'un bon), ou null. */
        produits: null
    },

    // Repere visuel par etat de ligne (§5 : distinguer proposee, modifiee, supprimee, reussie, echouee)
    etatStyle: {
        PROPOSEE: {libelle: 'Proposee', couleur: '#555555'},
        MODIFIEE: {libelle: 'Modifiee', couleur: '#6600cc'},
        SUPPRIMEE: {libelle: 'Retiree', couleur: '#999999'},
        TRAITEE: {libelle: 'Traitee', couleur: '#2a6b2e'},
        ECHEC: {libelle: 'Echec', couleur: '#c0392b'},
        SANS_OBJET: {libelle: 'Sans objet', couleur: '#7a7a7a'},
        ANNULEE: {libelle: 'Annulee', couleur: '#a8231c'}
    },

    /** Plan du 15/12, point 8 : ligne non traitee parce que la reserve etait a 0 au traitement. */
    sansObjet: function (rec) {
        return rec.get('str_ETAT') === 'ECHEC' && rec.get('str_CODE_ECHEC') === 'RIEN_A_ENVOYER';
    },

    /** Plan du 15/12, point 9 : bulle de lecture (tableau chronologique et conclusion), fermee par sa croix ou Echap. */
    montrerHistorique: function (rec, icone) {
        var me = this, e = Ext.String.htmlEncode;
        me.fermerHistorique();
        if (Ext.tip.QuickTipManager && Ext.tip.QuickTipManager.getQuickTip()) {
            Ext.tip.QuickTipManager.getQuickTip().hide();
        }
        var largeur = Math.min(860, Ext.Element.getViewportWidth() - 20),
                hauteur = Math.max(160, Ext.Element.getViewportHeight() - 120);
        var bulle = me.bulleHistorique = Ext.create('Ext.tip.ToolTip', {
            cls: 'bulle-theme', autoHide: false, closable: true, shadow: false, width: largeur, maxWidth: largeur,
            title: e((rec.get('int_CIP') || '') + ' - ' + (rec.get('str_NAME') || '')) + ' : ce qui est arrivé au produit',
            html: '<div class="sugg-histo-chargement">Chargement…</div>',
            listeners: {hide: function (t) {
                Ext.getDoc().un('keydown', me.echapHistorique, me);
                Ext.defer(function () {
                    if (!t.isDestroyed) {
                        t.destroy();
                    }
                }, 1);
                if (me.bulleHistorique === t) {
                    me.bulleHistorique = null;
                }
            }}
        });
        bulle.showBy(icone, 'tl-bl?', [0, 6]);
        Ext.getDoc().on('keydown', me.echapHistorique, me, {capture: true});
        Ext.Ajax.request({
            url: '../api/v1/suggestion-reserve/ligne/' + encodeURIComponent(rec.get('lg_SUGGESTION_RESERVE_DETAIL_ID')) + '/historique',
            method: 'GET',
            success: function (r) {
                if (bulle.isDestroyed) {
                    return;
                }
                var res = Ext.JSON.decode(r.responseText, true) || {}, h;
                if (!res.success) {
                    h = '<div>' + e(res.msg || res.message || 'Historique indisponible.') + '</div>';
                } else {
                    h = '<table class="sugg-histo-table"><thead><tr><th>Date et heure</th><th>Ce qui se passe</th><th>Opérateur</th>'
                            + '<th>Rayon</th><th>Réserve</th></tr></thead><tbody>'
                            + Ext.Array.map(res.lignes || [], function (l) {
                                var n = function (x) {
                                    return x === null || x === undefined ? '—' : String(x);
                                };
                                return '<tr><td class="d">' + e(l.date || '') + '</td><td>' + e(l.quoi || '') + '</td><td>'
                                        + e(l.operateur || '') + '</td><td class="n">' + n(l.rayon) + '</td><td class="n">'
                                        + n(l.reserve) + '</td></tr>';
                            }).join('') + '</tbody></table>'
                            + '<div class="sugg-histo-conclusion">' + e(res.conclusion || '') + '</div>';
                }
                bulle.update(h);
                var corps = bulle.body;
                if (corps) {
                    corps.setStyle({maxHeight: hauteur + 'px', overflowY: 'auto', overflowX: 'hidden'});
                }
                bulle.doLayout();
                bulle.showBy(icone, 'tl-bl?', [0, 6]);
            },
            failure: function () {
                if (!bulle.isDestroyed) {
                    bulle.update('<div>Historique indisponible.</div>');
                }
            }
        });
    },

    fermerHistorique: function () {
        if (this.bulleHistorique && !this.bulleHistorique.isDestroyed) {
            this.bulleHistorique.hide();
        }
    },

    echapHistorique: function (ev) {
        if (ev.getKey() === ev.ESC && this.bulleHistorique && !this.bulleHistorique.isDestroyed) {
            /* capture : la bulle se ferme avant que la fenetre ne voie la touche, qui ne la ferme donc pas */
            this.bulleFermeeA = Date.now();
            this.fermerHistorique();
            ev.stopEvent();
        }
    },

    /** Echap ferme d'abord la bulle de l'historique, puis seulement la fenetre. */
    onEsc: function () {
        if (this.bulleHistorique && !this.bulleHistorique.isDestroyed && this.bulleHistorique.isVisible()) {
            this.fermerHistorique();
            return;
        }
        if (this.bulleFermeeA && Date.now() - this.bulleFermeeA < 500) {
            return;
        }
        this.callParent(arguments);
    },

    initComponent: function () {
        var me = this;
        var id = me.getSuggestionid();
        var baseUrl = '../api/v1/suggestion-reserve/';

        var store = new Ext.data.Store({
            autoLoad: false,
            fields: [
                'lg_SUGGESTION_RESERVE_DETAIL_ID', 'lg_FAMILLE_ID', 'int_CIP', 'str_NAME',
                {name: 'int_QTE_PROPOSEE', type: 'int'},
                {name: 'int_QTE_RETENUE', type: 'int'},
                {name: 'int_QTE_DEPLACEE', type: 'int'},
                {name: 'int_STOCK_RAYON', type: 'int'},
                {name: 'int_STOCK_RESERVE', type: 'int'},
                {name: 'int_SEUIL_DECLENCHEUR', type: 'int'},
                {name: 'int_CIBLE', type: 'int'},
                {name: 'int_DISPONIBLE', type: 'int'},
                {name: 'int_STOCK_RAYON_ACTUEL', type: 'int'},
                {name: 'int_STOCK_RESERVE_ACTUEL', type: 'int'},
                {name: 'int_PROPOSITION_ACTUELLE', type: 'int'},
                'str_FORMULE', 'str_ETAT', 'str_CODE_ECHEC', 'str_MOTIF_LIGNE', 'lg_MOUVEMENT_ID',
                /* plan du 15/12, point 8 : declencheur en clair (court pour la cellule, entier pour l'infobulle) */
                'str_DECLENCHEUR_COURT', 'str_DECLENCHEUR'
            ],
            proxy: {
                type: 'ajax',
                url: baseUrl + encodeURIComponent(id),
                reader: {type: 'json', root: 'lignes'}
            }
        });

        /* Retours du 25/10 (point 10) : apres une entree en stock, seuls les produits du bon s'affichent ; le
           traitement porte sur toute la suggestion : avant toute action, tout est de nouveau affiche. */
        var bandeauBon = Ext.create('Ext.Component', {dock: 'top', hidden: true, itemId: 'filtreBon', padding: '6 10',
            style: 'background:#eef4fb;border-bottom:1px solid #c5d6ea;font-size:12px', html: '',
            listeners: {afterrender: function (c) {
                    c.getEl().on('click', function (e) {
                        e.preventDefault();
                        toutAfficher();
                    }, null, {delegate: 'a'});
                }}});
        var filtreBonActif = !!(me.getProduits() && me.getProduits().length);
        var appliquerFiltreBon = function () {
            if (!filtreBonActif) {
                return;
            }
            var ids = me.getProduits(), total = store.getCount();
            store.filterBy(function (r) {
                return Ext.Array.contains(ids, r.get('lg_FAMILLE_ID'));
            });
            var autres = total - store.getCount();
            /* retour du 04/11 : la suggestion du bon ne contient que ses produits ; rien a masquer, pas de bandeau */
            if (autres <= 0) {
                toutAfficher();
                return;
            }
            bandeauBon.update('Produits du bon de livraison seulement : <b>' + store.getCount() + '</b> sur ' + total
                    + (autres > 0 ? ' (la suggestion contient ' + autres + ' autre(s) produit(s)) — <a href="#">Tout afficher</a>' : ''));
            bandeauBon.show();
        };
        var toutAfficher = function () {
            filtreBonActif = false;
            if (store.isFiltered()) {
                store.clearFilter();
            }
            bandeauBon.hide();
        };

        var cellEditing = Ext.create('Ext.grid.plugin.CellEditing', {
            pluginId: 'cellplugin',
            clicksToEdit: 1,
            listeners: {
                // On retient la ligne en cours d'edition : plus fiable que d'interroger la position
                // courante du modele de selection au moment ou la touche Entree est relachee.
                beforeedit: function (editor, e) {
                    // Une ligne dont le mouvement est deja passe n'est plus modifiable : en
                    // changer la quantite retenue ferait mentir le compte rendu, puisque le stock
                    // a bouge de l'ancienne valeur. Le serveur refuse deja, l'ecran ne doit pas
                    // laisser croire que c'est possible.
                    var etat = e.record && e.record.get('str_ETAT');
                    // plan du 15/12 (suite) : ouverte sur un autre poste, consultation seule (le drapeau
                    // « disabled » du greffon ne suffisait pas : la saisie s'ouvrait quand meme)
                    if (etat === 'TRAITEE' || etat === 'SUPPRIMEE' || etat === 'ANNULEE'
                            || me.suggestionCloturee || me.modifiable === false) {
                        return false;
                    }
                    me.ligneEnCours = e.rowIdx;
                }
            }
        });

        // Passe la main a la quantite de la ligne suivante ; a la derniere ligne on s'arrete.
        var focusLigne = function (rowIndex) {
            Ext.defer(function () {
                var grid = me.grid;
                if (!grid || rowIndex >= store.getCount()) {
                    return;
                }
                var rec = store.getAt(rowIndex);
                if (!rec) {
                    return;
                }
                // On saute les lignes qui ne sont plus saisissables.
                var etatLigne = rec.get('str_ETAT');
                if (etatLigne === 'SUPPRIMEE' || etatLigne === 'TRAITEE' || etatLigne === 'ANNULEE') {
                    focusLigne(rowIndex + 1);
                    return;
                }
                var col = grid.down('gridcolumn[dataIndex=int_QTE_RETENUE]');
                if (col) {
                    cellEditing.startEdit(rec, col);
                }
            }, 150);
        };

        // Enregistre la quantite retenue. Zero retire la ligne cote serveur.
        var enregistrerQuantite = function (rec, valeur, rowIndex) {
            Ext.Ajax.request({
                method: 'PUT',
                url: baseUrl + 'ligne/' + encodeURIComponent(rec.get('lg_SUGGESTION_RESERVE_DETAIL_ID')) + '/quantite',
                jsonData: {int_QTE: valeur},
                success: function (response) {
                    var res = Ext.JSON.decode(response.responseText, true) || {};
                    if (res.success === false) {
                        Ext.MessageBox.alert('Message', res.message || 'Operation impossible.');
                        return;
                    }
                    rec.set('str_ETAT', res.str_ETAT || rec.get('str_ETAT'));
                    rec.set('int_QTE_RETENUE', valeur);
                    rec.commit();
                    /* plan du 20/12, point 4.b : la derniere ligne restante d'une suggestion traitee en partie vient
                       d'etre retiree : la suggestion est cloturee, l'en-tete et les boutons sont relus */
                    if (res.suggestion_terminee) {
                        charger();
                        var pvq = me.getParentview();
                        if (pvq && pvq.reloadGrid) {
                            pvq.reloadGrid();
                        }
                        if (window.PrestigeToast) {
                            PrestigeToast.afficher(res.message || 'Suggestion clôturée.', {niveau: 'ok'});
                        }
                        if (typeof refreshNotificationBadge === 'function') {
                            refreshNotificationBadge();
                        }
                        return;
                    }
                    focusLigne(rowIndex + 1);
                },
                failure: function () {
                    Ext.MessageBox.alert('Erreur', 'Enregistrement impossible.');
                }
            });
        };

        var colEtat = {
            header: 'Etat', dataIndex: 'str_ETAT', width: 80, align: 'center',
            renderer: function (v, m, rec) {
                /* plan du 15/12, point 8 : plus rien a envoyer au traitement (reserve a 0) : « Sans objet » en gris */
                var s = me.sansObjet(rec) ? me.etatStyle.SANS_OBJET : (me.etatStyle[v] || {libelle: v, couleur: '#555555'});
                m.style = 'color:' + s.couleur + ';font-weight:bold;';
                return s.libelle;
            }
        };

        var grid = Ext.create('Ext.grid.Panel', {
            store: store,
            dockedItems: [bandeauBon],
            flex: 1,
            border: false,
            selModel: {selType: 'cellmodel'},
            /* plan du 15/12 : place de la barre verticale toujours reservee (ecran de 600 px de haut : les colonnes
               flexibles ne debordent plus en largeur) */
            reserveScrollbar: true,
            plugins: [cellEditing],
            columns: [
                {header: 'CIP', dataIndex: 'int_CIP', width: 85},
                /* Plan du 08/11, point 9c : largeurs minimales revues pour tenir dans la fenetre sans defilement
                   horizontal (somme des minimums : 1 250 px avant, 1 080 px apres) */
                {header: 'Designation', dataIndex: 'str_NAME', flex: 2, minWidth: 140,
                    /* plan du 15/12, point 9 : bouton « i » devant le nom (toujours visible, meme quand un nom long
                       est coupe) : ce qui est arrive au produit */
                    renderer: function (v, m) {
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v || '')) + '"';
                        return '<span class="sugg-histo-info" role="button" aria-label="Ce qui est arrivé au produit"'
                                + ' data-qtip="Ce qui est arrivé au produit depuis la suggestion">i</span> '
                                + Ext.String.htmlEncode(v || '');
                    }
                },
                {
                    header: 'Declencheur', dataIndex: 'str_FORMULE', flex: 2, minWidth: 130,
                    renderer: function (v, m, rec) {
                        /* plan du 15/12, point 8 : texte court dans la cellule, phrase entiere (a la creation, puis
                           maintenant) en infobulle ; ancienne formule figee si le serveur ne donne pas le texte */
                        var court = rec.get('str_DECLENCHEUR_COURT') || v || '', entier = rec.get('str_DECLENCHEUR') || v || '';
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(entier)) + '"';
                        return '<span style="color:#0b57d0;">' + Ext.String.htmlEncode(court) + '</span>';
                    }
                },
                {
                    /* Plan du 08/11, point 9c : « Stock a la creation » et « Stock actuel » en une seule colonne,
                       « rayon / reserve » ; la fleche n'apparait que si le stock a change depuis la creation. */
                    header: 'Stock rayon / réserve', itemId: 'colStock', dataIndex: 'int_STOCK_RAYON', width: 165, align: 'center',
                    tooltip: 'Stock rayon / stock réserve à la création de la suggestion, puis (→) le stock actuel s\'il a changé.',
                    renderer: function (v, m, rec) {
                        var avant = v + ' / ' + rec.get('int_STOCK_RESERVE'),
                                rayon = rec.get('int_STOCK_RAYON_ACTUEL'), reserve = rec.get('int_STOCK_RESERVE_ACTUEL'),
                                connu = rayon !== undefined && rayon !== null,
                                maintenant = rayon + ' / ' + reserve;
                        // Signale une proposition qui a vieilli depuis sa creation.
                        if (connu && (rayon !== v || reserve !== rec.get('int_STOCK_RESERVE'))) {
                            m.style = 'color:#b06000;font-weight:bold;';
                            m.tdAttr = 'data-qtip="A la création : rayon ' + v + ', réserve ' + rec.get('int_STOCK_RESERVE')
                                    + '<br>Aujourd\'hui : rayon ' + rayon + ', réserve ' + reserve
                                    + '<br>Le stock a changé depuis la création de la suggestion."';
                            return avant + ' → ' + maintenant;
                        }
                        m.tdAttr = 'data-qtip="Rayon ' + v + ', réserve ' + rec.get('int_STOCK_RESERVE') + ' (inchangé depuis la création)"';
                        return avant;
                    }
                },
                {header: 'Cible', dataIndex: 'int_CIBLE', width: 55, align: 'center'},
                {header: 'Dispo', dataIndex: 'int_DISPONIBLE', width: 55, align: 'center'},
                {
                    header: 'Proposee', dataIndex: 'int_QTE_PROPOSEE', width: 80, align: 'center',
                    renderer: function (v, m) {
                        // Immuable : c'est la trace de ce que le systeme avait propose.
                        m.style = 'color:#0b57d0;font-weight:bold;';
                        return v;
                    }
                },
                {
                    header: 'Qte retenue', dataIndex: 'int_QTE_RETENUE', width: 95, align: 'center',
                    editor: {
                        xtype: 'numberfield', minValue: 0, allowBlank: false, selectOnFocus: true,
                        enableKeyEvents: true, hideTrigger: true,
                        // Meme mise en evidence que le champ de recherche produit de la vente :
                        // la case en cours de saisie se repere immediatement.
                        fieldStyle: 'background-color:#fff8c4;font-weight:bold;text-align:center;',
                        listeners: {
                            focus: function (fld) {
                                Ext.defer(function () {
                                    if (fld.inputEl && fld.inputEl.dom) {
                                        fld.inputEl.dom.select();
                                    }
                                }, 30);
                            },
                            specialkey: function (field, e) {
                                if (e.getKey() !== e.ENTER) {
                                    return;
                                }
                                e.stopEvent();
                                var rowIndex = (me.ligneEnCours === undefined || me.ligneEnCours === null)
                                        ? 0 : me.ligneEnCours;
                                var rec = store.getAt(rowIndex);
                                if (!rec) {
                                    return;
                                }
                                var valeur = parseInt(field.getValue(), 10);
                                if (isNaN(valeur) || valeur < 0) {
                                    return;
                                }
                                cellEditing.completeEdit();
                                enregistrerQuantite(rec, valeur, rowIndex);
                            }
                        }
                    },
                    renderer: function (v, m, rec) {
                        var etat = rec.get('str_ETAT');
                        if (etat === 'SUPPRIMEE') {
                            m.style = 'color:#999999;text-decoration:line-through;';
                            return v;
                        }
                        if (etat === 'ANNULEE') {
                            m.style = 'color:#a8231c;text-decoration:line-through;font-weight:bold;';
                            return v;
                        }
                        // Vert et gras des qu'une quantite a ete validee : on distingue d'un coup d'oeil
                        // ce qui a ete confirme de ce qui attend encore une saisie.
                        if (etat === 'MODIFIEE' || etat === 'TRAITEE') {
                            m.style = 'color:#1e7e34;font-weight:bold;';
                            return v;
                        }
                        m.style = 'color:#6600cc;font-weight:bold;';
                        return v;
                    }
                },
                {header: 'Deplacee', dataIndex: 'int_QTE_DEPLACEE', width: 80, align: 'center'},
                colEtat,
                {
                    header: 'Motif / echec', dataIndex: 'str_MOTIF_LIGNE', flex: 1.3, minWidth: 90,
                    renderer: function (v, m, rec) {
                        var code = rec.get('str_CODE_ECHEC');
                        if (me.sansObjet(rec)) {
                            code = '';
                            m.style = 'color:#7a7a7a;';
                        }
                        var txt = (code ? '[' + code + '] ' : '') + (v || '');
                        /* double encodage : le QuickTip relit l'attribut comme du HTML ; un motif saisi reste du texte */
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(txt)) + '"';
                        return Ext.String.htmlEncode(txt);
                    }
                }
            ],
            viewConfig: {emptyText: 'Aucune ligne.', deferEmptyText: false},
            listeners: {
                /* plan du 15/12, point 9 : clic sur « i » : historique de la ligne, en lecture seule */
                cellclick: function (g, td, col, rec, tr, ligne, e) {
                    var icone = e && e.getTarget('.sugg-histo-info');
                    if (icone) {
                        cellEditing.cancelEdit();
                        me.montrerHistorique(rec, icone);
                        return false;
                    }
                }
            }
        });
        me.grid = grid;
        store.on('beforeload', me.fermerHistorique, me);
        me.on({destroy: me.fermerHistorique, hide: me.fermerHistorique, scope: me});
        if (!Ext.get('sugg-histo-style')) {
            Ext.util.CSS.createStyleSheet('.sugg-histo-info{display:inline-block;width:15px;height:15px;margin-right:3px;'
                    + 'border-radius:50%;background:#1E5FA8;color:#fff;font:bold italic 11px/15px Georgia,serif;text-align:center;'
                    + 'cursor:pointer;vertical-align:1px}.sugg-histo-info:hover{background:#c26500}'
                    + '.sugg-histo-table{border-collapse:collapse;width:100%}.sugg-histo-table th{text-align:left;font-weight:bold;'
                    + 'padding:2px 8px 4px 0;border-bottom:1px solid rgba(255,255,255,.5)}.sugg-histo-table td{padding:2px 8px 2px 0;'
                    + 'vertical-align:top}.sugg-histo-table td.n{text-align:right;white-space:nowrap}.sugg-histo-table td.d{white-space:nowrap}'
                    + '.sugg-histo-conclusion{margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.5);font-weight:bold}',
                    'sugg-histo-style');
        }

        var entete = Ext.create('Ext.Component', {
            height: 46,
            padding: '4 8',
            html: ''
        });

        // Bandeau d'avertissement : n'apparait que si quelqu'un d'autre occupe la suggestion.
        var bandeauVerrou = Ext.create('Ext.Component', {
            hidden: true,
            padding: '6 10',
            style: 'background:#fdecea;border:1px solid #e0b4b0;color:#a02620;font-weight:bold;',
            html: ''
        });

        // Applique le resultat du verrou : saisie autorisee, ou consultation seule.
        var appliquerVerrou = function (res) {
            me.modifiable = (res.modifiable !== false);
            if (me.modifiable) {
                bandeauVerrou.hide();
            } else {
                bandeauVerrou.update('&#9888; ' + Ext.String.htmlEncode(res.motif_lecture_seule
                        || 'Cette suggestion est occupee : consultation seule.'));
                bandeauVerrou.show();
            }
            // La saisie et les actions qui modifient le stock sont coupees en consultation seule.
            cellEditing.disabled = !me.modifiable;
            me.btnTraiter.setDisabled(!me.modifiable);
            if (!me.modifiable) {
                btnReessayer.hide();
                me.btnAnnuler.hide();
                me.btnCloturer.hide();
            }
        };

        var majEntete = function (e) {
            if (!e) {
                return;
            }
            var sens = (e.str_CATEGORIE === 'RESERVE')
                    ? 'RAYON &rarr; RESERVE (on range le trop-plein)'
                    : 'RESERVE &rarr; RAYON (on regarnit le rayon)';
            entete.update(
                    '<div style="font-size:12px;">'
                    + '<b>' + Ext.String.htmlEncode(e.str_REF || '') + '</b>'
                    + ' &nbsp;|&nbsp; <span style="color:#0b57d0;font-weight:bold;">' + sens + '</span>'
                    + ' &nbsp;|&nbsp; Statut : <b>' + Ext.String.htmlEncode(e.str_STATUT || '') + '</b>'
                    + ' &nbsp;|&nbsp; Origine : ' + Ext.String.htmlEncode(e.str_ORIGINE || '')
                    + ' &nbsp;|&nbsp; Motif : ' + Ext.String.htmlEncode(e.motif_libelle || '-')
                    + '</div><div style="font-size:11px;color:#666;margin-top:2px;">'
                    + 'Creee le ' + Ext.String.htmlEncode(e.dt_CREATED || '')
                    + ' par ' + Ext.String.htmlEncode(e.str_USER_CREATEUR || '-')
                    + (e.str_USER_TRAITANT ? ' &nbsp;|&nbsp; Traitee par ' + Ext.String.htmlEncode(e.str_USER_TRAITANT) : '')
                    + (e.str_USER_CLOTURE ? ' &nbsp;|&nbsp; Cloturee par ' + Ext.String.htmlEncode(e.str_USER_CLOTURE) : '')
                    + '</div>');
        };

        var btnReessayer = Ext.create('Ext.button.Button', {
            text: 'Reessayer les lignes en echec',
            hidden: true,
            handler: function () {
                toutAfficher();
                lancerTraitement(baseUrl + encodeURIComponent(id) + '/reessayer', true);
            }
        });

        var lancerTraitement = function (url, estReprise) {
            var progress = Ext.MessageBox.wait('Veuillez patienter...', 'Traitement en cours');
            /* contre-verification du 21/12 : le serveur ne traite que les lignes affichees ici ; un produit ajoute
               par une vente depuis le chargement est refuse (CONTENU_MODIFIE) et la liste est rechargee */
            var vues = [];
            if (!estReprise) {
                toutAfficher();
                /* seulement les lignes affichees comme a traiter : une ligne retiree ici puis reproposee par une vente
                   n'a pas ete vue a traiter (contre-verification n°2) */
                store.each(function (r) {
                    var e = r.get('str_ETAT');
                    if (e !== 'SUPPRIMEE' && e !== 'TRAITEE' && e !== 'ANNULEE') {
                        vues.push(r.get('lg_SUGGESTION_RESERVE_DETAIL_ID'));
                    }
                });
            }
            Ext.Ajax.request({
                method: 'PUT',
                url: url,
                jsonData: estReprise ? undefined : {lignes_vues: vues},
                success: function (response) {
                    progress.hide();
                    var res = Ext.JSON.decode(response.responseText, true) || {};
                    if (res.success === false) {
                        Ext.MessageBox.alert('Message', res.message || 'Traitement impossible.');
                        if (res.code === 'CONTENU_MODIFIE' || res.code === 'SUGGESTION_CLOTUREE') {
                            charger();
                        }
                        return;
                    }
                    charger();
                    afficherCompteRendu(res);
                    var pv = me.getParentview();
                    if (pv && pv.reloadGrid) {
                        pv.reloadGrid();
                    }
                    if (typeof refreshNotificationBadge === 'function') {
                        refreshNotificationBadge();
                    }
                },
                failure: function () {
                    progress.hide();
                    Ext.MessageBox.alert('Erreur', estReprise ? 'La reprise a echoue.' : 'Le traitement a echoue.');
                }
            });
        };

        // Compte rendu detaille : on ne se contente pas d'un "18 / 20 traites".
        var afficherCompteRendu = function (res) {
            var lignes = function (arr, vide) {
                if (!arr || arr.length === 0) {
                    return '<div style="color:#888;padding:4px;">' + vide + '</div>';
                }
                var h = '';
                for (var i = 0; i < arr.length; i++) {
                    var a = arr[i];
                    var code = a.str_CODE_ECHEC === 'RIEN_A_ENVOYER' ? ' <b style="color:#7a7a7a;">Sans objet</b> '
                            : a.str_CODE_ECHEC ? ' <b style="color:#c0392b;">[' + Ext.String.htmlEncode(a.str_CODE_ECHEC) + ']</b> ' : '';
                    // Une ligne non traitee doit TOUJOURS dire pourquoi : sans cela on lisait le
                    // nom de l'article sans savoir ce qui s'etait passe.
                    var raison = a.str_RAISON
                            ? '<div style="color:#b06000;padding-left:12px;">' + Ext.String.htmlEncode(a.str_RAISON) + '</div>'
                            : '';
                    h += '<div style="padding:3px 6px;border-bottom:1px solid #eee;">'
                            + Ext.String.htmlEncode(a.int_CIP || '') + ' - ' + Ext.String.htmlEncode(a.str_NAME || '')
                            + ' &nbsp;<span style="color:#666;">(retenue ' + (a.int_QTE_RETENUE || 0)
                            + ', deplacee ' + (a.int_QTE_DEPLACEE || 0) + ')</span>'
                            + code + Ext.String.htmlEncode(a.str_MOTIF_LIGNE || '')
                            + raison
                            + '</div>';
                }
                return h;
            };
            // Identite de la suggestion rappelee dans le compte rendu : reference, statut, motif,
            // dates, et les utilisateurs qui l'ont creee puis cloturee.
            var e = res.entete || {};
            var identite = '<div style="padding:6px;background:#efe7f5;border:1px solid #cbb4dc;margin-bottom:8px;">'
                    + '<b>' + Ext.String.htmlEncode(e.str_REF || '') + '</b>'
                    + ' &nbsp;|&nbsp; Statut : <b>' + Ext.String.htmlEncode(e.str_STATUT || '') + '</b>'
                    + ' &nbsp;|&nbsp; Motif : ' + Ext.String.htmlEncode(e.motif_libelle || '-')
                    + '<br><span style="color:#555;">Creee le ' + Ext.String.htmlEncode(e.dt_CREATED || '')
                    + ' par <b>' + Ext.String.htmlEncode(e.str_USER_CREATEUR || '-') + '</b>'
                    + (e.str_USER_TRAITANT
                            ? ' &nbsp;|&nbsp; Traitee par <b>' + Ext.String.htmlEncode(e.str_USER_TRAITANT) + '</b>'
                            : '')
                    + (e.dt_CLOTURE
                            ? ' &nbsp;|&nbsp; Cloturee le ' + Ext.String.htmlEncode(e.dt_CLOTURE)
                              + ' par <b>' + Ext.String.htmlEncode(e.str_USER_CLOTURE || '-') + '</b>'
                            : '')
                    + '</span></div>';

            var html = '<div style="font-size:12px;">'
                    + identite
                    + '<div style="padding:6px;background:#f5f7fa;border:1px solid #ddd;margin-bottom:8px;">'
                    + '<b>Demandes :</b> ' + (res.total_demande || 0)
                    + ' &nbsp;|&nbsp; <b style="color:#2a6b2e;">Reussis :</b> ' + (res.total_reussi || 0)
                    + ' &nbsp;|&nbsp; <b style="color:#c0392b;">Echoues :</b> ' + (res.total_echoue || 0)
                    + (res.total_sans_objet ? ' &nbsp;|&nbsp; <b style="color:#7a7a7a;">Sans objet :</b> ' + res.total_sans_objet : '')
                    + ' &nbsp;|&nbsp; Retires : ' + (res.total_supprime || 0)
                    + ' &nbsp;|&nbsp; Ignores : ' + (res.total_ignore || 0)
                    + '</div>'
                    + '<b>Articles traites</b>' + lignes(res.articles_traites, 'Aucun.')
                    + '<br><b>Articles non traites</b>' + lignes(res.articles_non_traites, 'Aucun.')
                    + '</div>';
            Ext.create('Ext.window.Window', {
                title: 'Compte rendu du traitement',
                width: 760, height: 520, modal: true, autoScroll: true,
                bodyPadding: 8, html: html,
                buttons: [{
                        text: 'Exporter (CSV)',
                        handler: function () {
                            exporterCompteRendu(res);
                        }
                    }, {
                        text: 'Exporter (Excel)',
                        handler: function () {
                            telechargerFichier(baseUrl + encodeURIComponent(id) + '/compte-rendu/excel');
                        }
                    }, {
                        text: 'Imprimer',
                        handler: function () {
                            window.open('../webservices/stockmanagement/reserve/ws_generate_pdf_suggestion.jsp?mode='
                                    + 'compte_rendu&id=' + encodeURIComponent(id), '_blank');
                        }
                    }, {
                        text: 'Fermer',
                        handler: function () {
                            this.up('window').close();
                        }
                    }]
            }).show();
            btnReessayer.setVisible(!!res.relancable);
        };

        // Telechargement par iframe cachee : la fenetre courante n'est ni quittee ni rechargee.
        var telechargerFichier = function (url) {
            var frame = document.getElementById('suggestion-export-frame');
            if (!frame) {
                frame = document.createElement('iframe');
                frame.id = 'suggestion-export-frame';
                frame.style.display = 'none';
                document.body.appendChild(frame);
            }
            frame.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + '_dc=' + new Date().getTime();
        };

        var exporterCompteRendu = function (res) {
            var sep = ';';
            var esc = function (v) {
                v = (v === null || v === undefined) ? '' : String(v);
                return (v.indexOf(sep) >= 0 || v.indexOf('"') >= 0 || v.indexOf('\n') >= 0)
                        ? '"' + v.replace(/"/g, '""') + '"' : v;
            };
            var out = ['CIP;Designation;Qte retenue;Qte deplacee;Etat;Code;Motif'];
            var pousser = function (arr) {
                Ext.each(arr || [], function (a) {
                    out.push([esc(a.int_CIP), esc(a.str_NAME), esc(a.int_QTE_RETENUE), esc(a.int_QTE_DEPLACEE),
                        esc(a.str_CODE_ECHEC === 'RIEN_A_ENVOYER' ? 'SANS OBJET' : a.str_ETAT),
                        esc(a.str_CODE_ECHEC === 'RIEN_A_ENVOYER' ? '' : a.str_CODE_ECHEC),
                        esc(a.str_MOTIF_LIGNE || a.str_RAISON)].join(sep));
                });
            };
            pousser(res.articles_traites);
            pousser(res.articles_non_traites);
            var blob = new Blob(['﻿' + out.join('\r\n')], {type: 'text/csv;charset=utf-8;'});
            var fname = 'compte_rendu_suggestion_' + Ext.Date.format(new Date(), 'Ymd_His') + '.csv';
            if (window.navigator.msSaveOrOpenBlob) {
                window.navigator.msSaveOrOpenBlob(blob, fname);
            } else {
                var url = window.URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = fname;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(url);
            }
        };

        // Charge en-tete et lignes en une seule requete.
        var premierChargement = true;
        var charger = function () {
            // Voile d'attente : l'utilisateur voit que la suggestion est en cours de chargement.
            if (me.win && me.win.body) {
                me.win.setLoading('Chargement de la suggestion...');
            }
            Ext.Ajax.request({
                // PUT .../ouvrir : lit la suggestion ET la reserve si personne ne l'occupe.
                method: 'PUT',
                url: baseUrl + encodeURIComponent(id) + '/ouvrir',
                callback: function () {
                    if (me.win && me.win.body) {
                        me.win.setLoading(false);
                    }
                },
                success: function (response) {
                    var res = Ext.JSON.decode(response.responseText, true) || {};
                    if (res.success === false) {
                        Ext.MessageBox.alert('Message', res.message || 'Suggestion introuvable.');
                        return;
                    }
                    majEntete(res.entete);
                    store.loadData(res.lignes || []);
                    appliquerFiltreBon();
                    appliquerVerrou(res);

                    // A l'ouverture, la main est donnee directement a la premiere quantite saisissable :
                    // la saisie peut commencer sans toucher la souris.
                    if (premierChargement) {
                        premierChargement = false;
                        if (me.modifiable) {
                            focusLigne(0);
                        }
                    }
                    // Une suggestion close ne se retraite pas : le bouton le dit au lieu
                    // de rester actif et de laisser croire qu'il reste quelque chose a faire.
                    var cloturee = res.entete && (res.entete.str_STATUT === 'TRAITEE'
                            || res.entete.str_STATUT === 'SUPPRIMEE'
                            || res.entete.str_STATUT === 'ANNULEE');
                    me.suggestionCloturee = cloturee;
                    // plan du 15/12 (suite) : en consultation seule (ouverte sur un autre poste), le bouton
                    // reste grise ; avant, cette ligne le reactivait juste apres appliquerVerrou
                    me.btnTraiter.setDisabled(cloturee || !me.modifiable);
                    // Une fois la suggestion traitee, le document utile n'est plus la suggestion a
                    // emmener dans les rayons mais le compte rendu de ce qui a ete fait.
                    var traitee = res.entete && (res.entete.str_STATUT === 'TRAITEE'
                            || res.entete.str_STATUT === 'ANNULEE');
                    me.imprimerCompteRendu = traitee;
                    me.btnImprimer.setText(traitee ? 'Imprimer le compte rendu'
                            : 'Imprimer la suggestion');
                    // Visible des qu'un traitement a eu lieu, meme annule depuis : c'est
                    // justement dans ce cas qu'on veut relire ce qui s'est passe.
                    me.btnCompteRendu.setVisible(traitee);
                    if (res.entete && res.entete.str_STATUT === 'ANNULEE') {
                        me.btnTraiter.setText('Annulee');
                        me.btnTraiter.removeCls('btn-suggestions-violet');
                        me.btnTraiter.addCls('btn-deja-traitee');
                    } else if (res.entete && res.entete.str_STATUT === 'TRAITEE') {
                        me.btnTraiter.setText('Deja traitee');
                        me.btnTraiter.removeCls('btn-suggestions-violet');
                        me.btnTraiter.addCls('btn-deja-traitee');
                    } else {
                        me.btnTraiter.setText('Traiter la suggestion');
                        me.btnTraiter.removeCls('btn-deja-traitee');
                        me.btnTraiter.addCls('btn-suggestions-violet');
                    }
                    var echec = false;
                    Ext.each(res.lignes || [], function (l) {
                        var resolue = (l.str_ETAT === 'TRAITEE' || l.str_ETAT === 'SUPPRIMEE'
                                || l.str_ETAT === 'ANNULEE');
                        if (!resolue && (l.str_ETAT === 'ECHEC' || l.str_CODE_ECHEC)) {
                            echec = true;
                        }
                    });
                    btnReessayer.setVisible(echec && me.modifiable);

                    // L'annulation n'apparait que s'il existe un mouvement a defaire ET que le
                    // privilege est detenu. Le serveur revalide de toute facon.
                    var traitees = 0;
                    Ext.each(res.lignes || [], function (l) {
                        if (l.str_ETAT === 'TRAITEE') {
                            traitees++;
                        }
                    });
                    /* plan du 20/12, point 4.b : « Clôturer » sur une suggestion en cours deja traitee en partie
                       (memes droits que le traitement, revalides par le serveur) */
                    me.btnCloturer.setVisible(!!(res.entete && res.entete.str_STATUT === 'EN_COURS' && traitees > 0 && me.modifiable));
                    if (traitees > 0 && me.modifiable) {
                        Ext.Ajax.request({
                            method: 'GET',
                            url: '../api/v1/reserve/peut-annuler',
                            success: function (rep) {
                                var droit = Ext.JSON.decode(rep.responseText, true) || {};
                                me.btnAnnuler.setVisible(droit.autorise === true);
                            }
                        });
                    } else {
                        me.btnAnnuler.setVisible(false);
                    }
                },
                failure: function () {
                    Ext.MessageBox.alert('Erreur', 'Chargement impossible.');
                }
            });
        };

        // Annulation par mouvement inverse : masquee tant que le privilege dedie n'est pas detenu,
        // et de toute facon revalidee cote serveur.
        me.btnAnnuler = Ext.create('Ext.button.Button', {
            text: 'Annuler les mouvements',
            hidden: true,
            handler: function () {
                toutAfficher();
                var traitees = 0;
                store.each(function (r) {
                    if (r.get('str_ETAT') === 'TRAITEE') {
                        traitees++;
                    }
                });
                if (traitees === 0) {
                    Ext.MessageBox.alert('Message', 'Aucun mouvement a annuler.');
                    return;
                }
                Ext.MessageBox.show({
                    title: 'Annuler les mouvements',
                    msg: 'Motif de l\'annulation (' + traitees + ' ligne(s)) :',
                    buttons: Ext.MessageBox.OKCANCEL,
                    prompt: true,
                    width: 460,
                    fn: function (btn, texte) {
                            if (btn !== 'ok') {
                                return;
                            }
                            var progress = Ext.MessageBox.wait('Veuillez patienter...', 'Annulation en cours');
                            Ext.Ajax.request({
                                method: 'PUT',
                                url: baseUrl + encodeURIComponent(id) + '/annuler',
                                jsonData: {motif: texte || ''},
                                success: function (response) {
                                    progress.hide();
                                    var res = Ext.JSON.decode(response.responseText, true) || {};
                                    charger();
                                    afficherResultatAnnulation(res);
                                    var pv = me.getParentview();
                                    if (pv && pv.reloadGrid) {
                                        pv.reloadGrid();
                                    }
                                },
                                failure: function () {
                                    progress.hide();
                                    Ext.MessageBox.alert('Erreur', 'L\'annulation a echoue.');
                                }
                            });
                    }
                });
            }
        });

        // Chaque refus est explique individuellement : une ligne bloquee n'empeche pas les autres.
        var afficherResultatAnnulation = function (res) {
            var bloc = function (titre, arr, couleur) {
                if (!arr || arr.length === 0) {
                    return '';
                }
                var h = '<br><b style="color:' + couleur + ';">' + titre + '</b>';
                for (var i = 0; i < arr.length; i++) {
                    var a = arr[i];
                    var ident = a.identite || a;
                    h += '<div style="padding:3px 6px;border-bottom:1px solid #eee;">'
                            + Ext.String.htmlEncode(ident.int_CIP || '') + ' - '
                            + Ext.String.htmlEncode(ident.str_NAME || '')
                            + (a.code ? ' <b style="color:#c0392b;">[' + Ext.String.htmlEncode(a.code) + ']</b> ' : ' ')
                            + Ext.String.htmlEncode(a.message || a.motif_refus || '')
                            + '</div>';
                }
                return h;
            };
            Ext.create('Ext.window.Window', {
                title: 'Resultat de l\'annulation',
                width: 700, height: 420, modal: true, autoScroll: true, bodyPadding: 8,
                html: '<div style="font-size:12px;">'
                        + '<div style="padding:6px;background:#f5f7fa;border:1px solid #ddd;">'
                        + '<b style="color:#2a6b2e;">Annulees :</b> ' + (res.total_annule || 0)
                        + ' &nbsp;|&nbsp; <b style="color:#c0392b;">Refusees :</b> ' + (res.total_refuse || 0)
                        + '</div>'
                        + bloc('Lignes annulees', res.lignes_annulees, '#2a6b2e')
                        + bloc('Lignes refusees', res.lignes_refusees, '#c0392b')
                        + bloc('Lignes sans mouvement a annuler', res.lignes_non_annulables, '#777777')
                        + '</div>',
                buttons: [{text: 'Fermer', handler: function () {
                            this.up('window').close();
                        }}]
            }).show();
        };

        me.btnTraiter = Ext.create('Ext.button.Button', {
            text: 'Traiter la suggestion',
            cls: 'btn-suggestions-violet',
            handler: function () {
                toutAfficher();
                var aTraiter = 0;
                store.each(function (r) {
                    if (r.get('str_ETAT') !== 'SUPPRIMEE' && r.get('str_ETAT') !== 'TRAITEE'
                            && r.get('str_ETAT') !== 'ANNULEE'
                            && r.get('int_QTE_RETENUE') > 0) {
                        aTraiter++;
                    }
                });
                if (aTraiter === 0) {
                    Ext.MessageBox.alert('Message', 'Aucune ligne a traiter.');
                    return;
                }
                Ext.MessageBox.confirm('Confirmation',
                        'Traiter ' + aTraiter + ' ligne(s) ? Le stock sera d\u00e9plac\u00e9.',
                        function (btn) {
                            if (btn === 'yes') {
                                lancerTraitement(baseUrl + encodeURIComponent(id) + '/traiter', false);
                            }
                        });
            }
        });

        /* Plan du 20/12, point 4.b (SR-RAY-7VJ3Q et SR-RES-261208-192600 sur plaque) : une suggestion traitee en partie
           ne pouvait ni etre supprimee ni etre terminee. « Clôturer » garde les mouvements faits et retire les lignes
           non traitees, avec un motif. Confirmation dans le bouton : premier clic, il passe au rouge ; second clic,
           la cloture. */
        me.btnCloturer = Ext.create('Ext.button.Button', {
            text: 'Clôturer',
            itemId: 'btnCloturerSuggestion',
            hidden: true,
            tooltip: 'Terminer la suggestion : les mouvements déjà faits restent, les lignes non traitées sont retirées.',
            handler: function (b) {
                toutAfficher();
                /* contre-verification du 21/12 : compte fait au clic, sur la liste affichee (un retrait par 0 + Entree
                   ne recharge pas la fenetre) */
                var n = 0;
                store.each(function (r) {
                    var e = r.get('str_ETAT');
                    if (e !== 'TRAITEE' && e !== 'SUPPRIMEE' && e !== 'ANNULEE') {
                        n++;
                    }
                });
                PrestigeConfirmation.bouton(b, n > 0
                        ? 'Confirmer : clôturer et retirer ' + n + (n > 1 ? ' lignes non traitées ?' : ' ligne non traitée ?')
                        : 'Confirmer : clôturer ?', function () {
                    b.setDisabled(true);
                    Ext.Ajax.request({
                        method: 'PUT',
                        url: baseUrl + encodeURIComponent(id) + '/cloturer',
                        callback: function () {
                            if (!b.isDestroyed) {
                                b.setDisabled(false);
                            }
                        },
                        success: function (response) {
                            var res = Ext.JSON.decode(response.responseText, true) || {};
                            // contre-verification du 21/12 : succes annonce seulement sur reponse explicite du serveur
                            if (res.success !== true || res.interdit) {
                                PrestigeToast.afficher(res.message || res.msg || 'Clôture impossible.', {niveau: 'erreur'});
                                charger();
                                return;
                            }
                            PrestigeToast.afficher(res.message || 'Suggestion clôturée.', {niveau: 'ok'});
                            charger();
                            var pv = me.getParentview();
                            if (pv && pv.reloadGrid) {
                                pv.reloadGrid();
                            }
                            if (typeof refreshNotificationBadge === 'function') {
                                refreshNotificationBadge();
                            }
                        },
                        failure: function (response) {
                            PrestigeToast.afficher(PrestigeErreur.texte(response, 'La clôture a échoué'), {niveau: 'erreur'});
                        }
                    });
                });
            }
        });

        // Le libelle suit l'etat de la suggestion : tant qu'elle est a traiter on imprime la
        // suggestion, une fois traitee on imprime le compte rendu.
        me.btnImprimer = Ext.create('Ext.button.Button', {
            text: 'Imprimer la suggestion',
            handler: function () {
                window.open('../webservices/stockmanagement/reserve/ws_generate_pdf_suggestion.jsp?mode='
                        + (me.imprimerCompteRendu ? 'compte_rendu' : 'suggestion')
                        + '&id=' + encodeURIComponent(id), '_blank');
            }
        });

        // Relit la suggestion depuis le serveur : utile quand le stock a bouge entre-temps, ou
        // quand un autre poste vient de liberer le verrou.
        me.btnActualiser = Ext.create('Ext.button.Button', {
            text: 'Actualiser',
            tooltip: 'Relire la suggestion et les stocks depuis le serveur',
            handler: function () {
                charger();
            }
        });

        // Revoir le compte rendu sans avoir a retraiter : il est relu depuis le serveur.
        me.btnCompteRendu = Ext.create('Ext.button.Button', {
            text: 'Voir le compte rendu',
            hidden: true,
            handler: function () {
                Ext.Ajax.request({
                    method: 'GET',
                    url: baseUrl + encodeURIComponent(id) + '/compte-rendu',
                    success: function (response) {
                        var res = Ext.JSON.decode(response.responseText, true) || {};
                        if (res.success === false) {
                            Ext.MessageBox.alert('Message', res.message || 'Compte rendu indisponible.');
                            return;
                        }
                        afficherCompteRendu(res);
                    },
                    failure: function () {
                        Ext.MessageBox.alert('Erreur', 'Le compte rendu n\'a pas pu etre relu.');
                    }
                });
            }
        });

        /* Plan du 15/12 : la fenetre tient dans l'ecran en largeur ET en hauteur (620 px au plus ; 580 px sur un
           ecran de 1280 x 600, barre des taches deduite), et suit un changement de taille de l'ecran */
        var largeurFenetre = function () {
            return Math.min(Ext.Element.getViewportWidth() - 20, Math.max(1150, Math.min(Ext.Element.getViewportWidth() - 80, 1400)));
        };
        var hauteurFenetre = function () {
            return Math.max(400, Math.min(620, Ext.Element.getViewportHeight() - 20));
        };
        var suivreEcran = function () {
            if (win && !win.isDestroyed && !win.maximized) {
                win.setSize(largeurFenetre(), hauteurFenetre());
                win.center();
                /* les colonnes flexibles se recalculent sur la nouvelle largeur (sinon barre horizontale) */
                Ext.defer(function () {
                    if (!win.isDestroyed && grid && !grid.isDestroyed) {
                        grid.headerCt.updateLayout();
                        grid.updateLayout();
                    }
                }, 50);
            }
        };
        var win = new Ext.window.Window({
            autoShow: true,
            title: 'Traitement de la suggestion',
            /* Plan du 08/11, point 9c : la fenetre suit la largeur de l'ecran (1 150 px au moins quand l'ecran le
               permet, 1 400 px au plus) : toutes les colonnes tiennent, sans barre horizontale */
            width: largeurFenetre(),
            height: hauteurFenetre(),
            minWidth: 800,
            minHeight: 400,
            modal: true,
            maximizable: true,
            constrainHeader: true,
            layout: {type: 'vbox', align: 'stretch'},
            items: [entete, bandeauVerrou, grid],
            buttons: [
                me.btnTraiter,
                me.btnCloturer,
                btnReessayer,
                me.btnAnnuler,
                me.btnCompteRendu,
                me.btnActualiser,
                me.btnImprimer,
                {
                    text: 'Fermer',
                    handler: function () {
                        win.close();
                    }
                }
            ],
            listeners: {
                // A la fermeture, la liste des suggestions est rechargee : le statut passe a "En cours"
                // des la premiere quantite saisie s'affiche immediatement, sans avoir a relancer une
                // recherche.
                close: function () {
                    // On rend la suggestion aux autres des la fermeture.
                    Ext.Ajax.request({
                        method: 'PUT',
                        url: baseUrl + encodeURIComponent(id) + '/liberer',
                        callback: function () {
                            var pv = me.getParentview();
                            if (pv && pv.reloadGrid) {
                                pv.reloadGrid();
                            }
                        }
                    });
                },
                /* la bulle de l'historique et le suivi de la taille de l'ecran partent avec la fenetre affichee */
                destroy: function () {
                    Ext.EventManager.removeResizeListener(suivreEcran);
                    me.fermerHistorique();
                }
            }
        });
        Ext.EventManager.onWindowResize(suivreEcran);
        me.win = win;

        charger();
        me.callParent();
    }
});
