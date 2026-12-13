/* global Ext, testextjs */
/*
 * FUSION DE PRODUITS (13/12/2026, notice docs/notices/NOTICE_FUSION_PRODUITS.md ; menu GESTION DU STOCK, droit
 * P_FUSION_PRODUIT ; API ../api/v1/fusion-produit).
 *  - etape 1 : fiche gardee (cible) et fiche a absorber (source) cote a cote ;
 *  - etape 2 : apercu chiffre (refus, stock par emplacement, lots, codes, valeurs a choisir) ;
 *  - « Fusionner » se confirme dans le bouton (second clic), sans fenetre surgissante ;
 *  - historique des fusions de la fiche gardee, avec « Annuler la fusion » (meme confirmation dans le bouton).
 * Ouvert depuis la fiche article (« Fusionner avec… ») : data.cibleId preselectionne la fiche gardee.
 */
Ext.define('testextjs.view.stockmanagement.fusion.FusionProduits', {
    extend: 'Ext.panel.Panel',
    xtype: 'fusionproduits',
    itemId: 'fusionProduits',
    cls: 'fusion-produits',
    title: 'Fusion de produits',
    layout: {type: 'vbox', align: 'stretch'},
    autoScroll: true,
    bodyPadding: 10,
    API: '../api/v1/fusion-produit/',

    initComponent: function () {
        var me = this;
        me.items = [{
                xtype: 'component',
                itemId: 'fpAide',
                cls: 'fp-aide',
                html: 'Choisir la fiche <b>gardée</b> puis la fiche <b>à absorber</b> (doublon). Le stock, les lots et les codes '
                        + 'de la fiche absorbée passent sur la fiche gardée ; la fiche absorbée est désactivée, son historique '
                        + 'reste en place.',
                margin: '0 0 8 0'
            }, {
                xtype: 'container',
                layout: {type: 'hbox', align: 'stretch'},
                items: [me.cote('cible', 'Fiche gardée'), {xtype: 'component', width: 12}, me.cote('source', 'Fiche à absorber')]
            }, {
                xtype: 'fieldset',
                itemId: 'fpChoix',
                title: 'Valeurs gardées (les deux fiches diffèrent)',
                hidden: true,
                margin: '10 0 0 0',
                defaults: {xtype: 'radiogroup', labelWidth: 120, columns: 2, width: 560},
                items: [
                    {itemId: 'fpChoixPrix', fieldLabel: 'Prix de vente', hidden: true, items: []},
                    {itemId: 'fpChoixPaf', fieldLabel: 'Prix d\'achat', hidden: true, items: []},
                    {itemId: 'fpChoixTva', fieldLabel: 'Code TVA', hidden: true, items: []}
                ]
            }, {
                xtype: 'toolbar',
                margin: '10 0 0 0',
                items: [{
                        xtype: 'button', itemId: 'fpApercu', text: 'Voir l\'aperçu', cls: 'ordo-btn-primaire', disabled: true,
                        handler: function () {
                            me.apercu();
                        }
                    }, {
                        xtype: 'button', itemId: 'fpFusionner', text: 'Fusionner', cls: 'ordo-btn-primaire', disabled: true,
                        handler: function (b) {
                            me.confirmerDansBouton(b, 'Confirmer la fusion', function () {
                                me.executer();
                            });
                        }
                    }, {
                        xtype: 'tbtext', itemId: 'fpEtat', text: ''
                    }]
            }, {
                xtype: 'component',
                itemId: 'fpApercuZone',
                cls: 'fp-apercu',
                margin: '8 0 0 0',
                html: ''
            }, {
                xtype: 'gridpanel',
                itemId: 'fpHistorique',
                cls: 'fp-historique',
                title: 'Fusions de la fiche gardée',
                margin: '10 0 0 0',
                minHeight: 140,
                store: Ext.create('Ext.data.Store', {
                    fields: ['id', 'date', 'etat', 'role', 'sourceCip', 'sourceNom', 'cibleCip', 'cibleNom', 'utilisateur',
                        'dateAnnulation', 'utilisateurAnnulation', 'annulable', 'refusAnnulation', 'lignes'],
                    data: []
                }),
                emptyText: 'Aucune fusion pour cette fiche.',
                viewConfig: {deferEmptyText: false, enableTextSelection: true},
                tbar: [{
                        xtype: 'button', itemId: 'fpAnnuler', text: 'Annuler la fusion sélectionnée', disabled: true,
                        handler: function (b) {
                            var rec = me.down('#fpHistorique').getSelectionModel().getSelection()[0];
                            if (!rec) {
                                return;
                            }
                            me.confirmerDansBouton(b, 'Confirmer l\'annulation', function () {
                                me.annuler(rec.get('id'));
                            });
                        }
                    }, {xtype: 'tbtext', itemId: 'fpAnnulerAide', text: ''}],
                listeners: {
                    selectionchange: function (sm, sel) {
                        var r = sel[0], b = me.down('#fpAnnuler');
                        b.setDisabled(!(r && r.get('etat') === 'FAITE' && r.get('annulable')));
                        me.down('#fpAnnulerAide').setText(r && r.get('etat') === 'FAITE' && !r.get('annulable')
                                ? Ext.String.htmlEncode(r.get('refusAnnulation') || '') : '');
                    }
                },
                columns: [
                    {text: 'Date', dataIndex: 'date', width: 125},
                    {text: 'Fiche absorbée', dataIndex: 'sourceNom', flex: 1, renderer: function (v, m, r) {
                            return Ext.String.htmlEncode((r.get('sourceCip') || '') + ' ' + (v || ''));
                        }},
                    {text: 'Gardée', dataIndex: 'cibleNom', flex: 1, renderer: function (v, m, r) {
                            return Ext.String.htmlEncode((r.get('cibleCip') || '') + ' ' + (v || ''));
                        }},
                    {text: 'Par', dataIndex: 'utilisateur', width: 110},
                    {text: 'Détail', dataIndex: 'lignes', flex: 1.4, renderer: function (v, m) {
                            m.style = 'white-space:normal';
                            return Ext.Array.map(v || [], function (l) {
                                return Ext.String.htmlEncode(me.libelleLigne(l));
                            }).join('<br>');
                        }},
                    {text: 'État', dataIndex: 'etat', width: 170, renderer: function (v, m, r) {
                            return v === 'ANNULEE' ? 'Annulée le ' + Ext.String.htmlEncode(r.get('dateAnnulation') || '')
                                    + ' par ' + Ext.String.htmlEncode(r.get('utilisateurAnnulation') || '') : 'Faite';
                        }}
                ]
            }];
        me.callParent(arguments);
        me.on('afterrender', function () {
            var d = me.data || {};
            if (d.cibleId) {
                me.choisir('cible', d.cibleId);
            }
        });
    },

    /** Un cote de la comparaison : recherche + fiche lue. */
    cote: function (cote, titre) {
        var me = this;
        return {
            xtype: 'panel',
            itemId: 'fp_' + cote,
            cls: 'fp-cote fp-cote-' + cote,
            title: titre,
            flex: 1,
            bodyPadding: 8,
            items: [{
                    xtype: 'combobox',
                    itemId: 'fpRecherche_' + cote,
                    emptyText: 'Code ou nom du produit',
                    width: '100%',
                    minChars: 2,
                    queryParam: 'query',
                    displayField: 'libelle',
                    valueField: 'id',
                    hideTrigger: true,
                    queryDelay: 300,
                    store: Ext.create('Ext.data.Store', {
                        fields: ['id', 'cip', 'nom', 'prix', 'creation', 'stock', {name: 'libelle', convert: function (v, r) {
                                    return '[' + r.get('cip') + '] ' + r.get('nom') + ' - créée le ' + r.get('creation')
                                            + ' - stock ' + r.get('stock');
                                }}],
                        proxy: {type: 'ajax', url: me.API + 'recherche', reader: {type: 'json', root: 'data'}}
                    }),
                    listeners: {
                        select: function (c, recs) {
                            var r = Ext.isArray(recs) ? recs[0] : recs;
                            if (r) {
                                me.choisir(cote, r.get('id'));
                            }
                        }
                    }
                }, {
                    xtype: 'component',
                    itemId: 'fpFiche_' + cote,
                    cls: 'fp-fiche',
                    margin: '8 0 0 0',
                    html: '<span class="fp-vide">Aucune fiche choisie.</span>'
                }]
        };
    },

    choisir: function (cote, id) {
        var me = this;
        me.ids = me.ids || {};
        me.ids[cote] = id;
        me.reinitialiserApercu();
        Ext.Ajax.request({
            url: me.API + 'fiche/' + encodeURIComponent(id),
            method: 'GET',
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                if (!r.success) {
                    me.down('#fpFiche_' + cote).update('<span class="fp-refus">' + Ext.String.htmlEncode(r.msg || 'Erreur') + '</span>');
                    return;
                }
                me.fiches = me.fiches || {};
                me.fiches[cote] = r.data;
                me.down('#fpFiche_' + cote).update(me.htmlFiche(r.data));
                if (cote === 'cible') {
                    me.chargerHistorique(id);
                }
                me.majChoix();
            }
        });
    },

    htmlFiche: function (f) {
        var h = Ext.String.htmlEncode, fmt = function (v) {
            return Ext.util.Format.number(v || 0, '0,000.');
        };
        var lignes = [
            ['Code', '<b class="fp-cip">[' + h(f.cip || '') + ']</b>' + (f.cip !== Ext.String.trim(f.cip || '')
                        ? ' <span class="fp-alerte">(espaces dans le code)</span>' : '')],
            ['Nom', h(f.nom)],
            ['Créée le', h(f.creation || '')],
            ['Prix de vente', fmt(f.prix)],
            ['Prix d\'achat', fmt(f.paf)],
            ['TVA', f.tauxTva === null || f.tauxTva === undefined ? h(f.tva || '') : h(String(f.tauxTva)) + ' %'],
            ['Stock', Ext.Array.map(f.stocks || [], function (s) {
                    return h(s.emplacement || s.emplacementId) + ' : <b>' + fmt(s.stock) + '</b>';
                }).join('<br>') || '0'],
            ['Réserve', fmt(f.reserve)],
            ['Lots', Ext.Array.map(f.lots || [], function (l) {
                    return h(l.numero || '(sans numéro)') + ' : ' + fmt(l.stock) + (l.peremption ? ' (exp. ' + h(l.peremption) + ')' : '');
                }).join('<br>') || 'aucun'],
            ['Codes grossistes', Ext.Array.map(f.codes || [], function (c) {
                    return h(c.grossiste || '') + ' : [' + h(c.code || '') + ']';
                }).join('<br>') || 'aucun'],
            ['Ventes', fmt(f.nbVentes)],
            ['Dernière vente', h(f.derniereVente || 'aucune')]
        ];
        var t = '<table class="fp-table">' + Ext.Array.map(lignes, function (l) {
            return '<tr><th>' + l[0] + '</th><td>' + l[1] + '</td></tr>';
        }).join('') + '</table>';
        if (f.fusionneeDans) {
            t = '<div class="fp-bandeau">Fusionnée dans [' + h(f.fusionneeDans.cibleCip || '') + '] '
                    + h(f.fusionneeDans.cibleNom || '') + ' le ' + h(f.fusionneeDans.date) + ' par '
                    + h(f.fusionneeDans.utilisateur || '') + '</div>' + t;
        }
        return t;
    },

    /** Choix explicites des valeurs differentes (prix, prix d'achat, TVA). */
    majChoix: function () {
        var me = this, s = me.fiches && me.fiches.source, c = me.fiches && me.fiches.cible, fs = me.down('#fpChoix');
        var pret = !!(s && c && me.ids.source && me.ids.cible);
        me.down('#fpApercu').setDisabled(!pret);
        if (!pret) {
            fs.hide();
            return;
        }
        var visible = false;
        Ext.Array.each([['prix', '#fpChoixPrix'], ['paf', '#fpChoixPaf'], ['tva', '#fpChoixTva']], function (x) {
            var g = me.down(x[1]), diff = String(s[x[0]]) !== String(c[x[0]]);
            g.removeAll();
            g.setVisible(diff);
            if (diff) {
                visible = true;
                var lib = function (f) {
                    return x[0] === 'tva' ? (f.tauxTva !== null && f.tauxTva !== undefined ? f.tauxTva + ' %' : f.tva)
                            : Ext.util.Format.number(f[x[0]], '0,000.');
                };
                g.add([{boxLabel: lib(c) + ' (gardée)', name: 'fp_' + x[0], inputValue: c[x[0]], itemId: 'fp_' + x[0] + '_cible'},
                    {boxLabel: lib(s) + ' (absorbée)', name: 'fp_' + x[0], inputValue: s[x[0]], itemId: 'fp_' + x[0] + '_source'}]);
                g.items.each(function (radio) {
                    radio.on('change', function () {
                        me.reinitialiserApercu();
                    });
                });
            }
        });
        fs.setVisible(visible);
    },

    corps: function () {
        var me = this, p = {sourceId: me.ids.source, cibleId: me.ids.cible};
        Ext.Array.each([['prix', '#fpChoixPrix'], ['paf', '#fpChoixPaf'], ['tva', '#fpChoixTva']], function (x) {
            var g = me.down(x[1]);
            if (g.isVisible()) {
                var v = g.getValue()['fp_' + x[0]];
                if (v !== undefined && v !== null) {
                    p[x[0]] = v;
                }
            }
        });
        return p;
    },

    reinitialiserApercu: function () {
        var b = this.down('#fpFusionner');
        if (b) {
            b.setDisabled(true);
            this.down('#fpApercuZone').update('');
            this.down('#fpEtat').setText('');
        }
    },

    apercu: function () {
        var me = this;
        Ext.Ajax.request({
            url: me.API + 'apercu', method: 'POST', jsonData: me.corps(),
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                var h = Ext.String.htmlEncode, html = '';
                if (r.refus && r.refus.length) {
                    html += '<div class="fp-refus"><b>Fusion impossible :</b><ul>' + Ext.Array.map(r.refus, function (x) {
                        return '<li>' + h(x) + '</li>';
                    }).join('') + '</ul></div>';
                }
                var manque = Ext.Array.filter(r.aChoisir || [], function (champ) {
                    return me.corps()[champ] === undefined;
                });
                if (manque.length) {
                    html += '<div class="fp-refus">Choisir les valeurs gardées : ' + h(manque.join(', ')) + '.</div>';
                }
                if (r.plan) {
                    html += me.htmlPlan(r.plan, r);
                }
                me.down('#fpApercuZone').update(html);
                me.down('#fpFusionner').setDisabled(!(r.success && !manque.length));
            }
        });
    },

    htmlPlan: function (p, r) {
        var h = Ext.String.htmlEncode, fmt = function (v) {
            return Ext.util.Format.number(v || 0, '0,000.');
        };
        var t = '<div class="fp-plan"><b>Ce qui va se passer</b><table class="fp-table fp-table-plan"><tr><th>Emplacement</th>'
                + '<th>Quantité transférée</th><th>Fiche absorbée</th><th>Fiche gardée</th></tr>';
        Ext.Array.each(p.transferts, function (x) {
            t += '<tr class="fp-transfert"><td>' + h(x.emplacement) + '</td><td class="fp-q">' + fmt(x.quantite) + '</td><td>'
                    + fmt(x.sourceAvant) + ' → ' + fmt(x.sourceApres) + '</td><td>' + fmt(x.cibleAvant) + ' → <b>'
                    + fmt(x.cibleApres) + '</b></td></tr>';
        });
        if (!p.transferts.length) {
            t += '<tr><td colspan="4">Aucun stock à transférer.</td></tr>';
        }
        t += '</table>';
        var points = [];
        if (p.reserve) {
            points.push('Réserve : ' + fmt(p.reserve) + ' passent sur la fiche gardée.');
        }
        Ext.Array.each(p.lots, function (l) {
            points.push('Lot ' + h(l.numero || '(sans numéro)') + ' (' + fmt(l.stock) + ') : '
                    + (l.additionne ? 'additionné au lot de même numéro' : 'rattaché à la fiche gardée') + '.');
        });
        Ext.Array.each(p.codes, function (c) {
            points.push('Code ' + h(c.grossiste || '') + ' [' + h(c.code || '') + '] : '
                    + (c.deplace ? 'ajouté à la fiche gardée' : 'la fiche gardée garde [' + h(c.codeCibleApres || '') + ']') + '.');
        });
        if (p.cip2) {
            points.push('Code secondaire de la fiche gardée : [' + h(p.cip2) + '].');
        }
        if (p.ean) {
            points.push('EAN repris : ' + h(p.ean) + '.');
        }
        if (r.suggestionsSource) {
            points.push(fmt(r.suggestionsSource) + ' ligne(s) de suggestion portent encore la fiche absorbée : elles ne sont pas modifiées.');
        }
        points.push('La fiche absorbée est désactivée (jamais supprimée) ; ses ventes, BL et inventaires restent à leur place.');
        t += '<ul>' + Ext.Array.map(points, function (x) {
            return '<li>' + x + '</li>';
        }).join('') + '</ul></div>';
        return t;
    },

    executer: function () {
        var me = this, b = me.down('#fpFusionner');
        b.setDisabled(true);
        Ext.Ajax.request({
            url: me.API + 'executer', method: 'POST', jsonData: me.corps(),
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                me.down('#fpEtat').setText('<span class="' + (r.success ? 'fp-ok' : 'fp-refus') + '">'
                        + Ext.String.htmlEncode(r.msg || '') + '</span>');
                if (r.success) {
                    me.down('#fpApercuZone').update('');
                    me.choisir('source', me.ids.source);
                    me.choisir('cible', me.ids.cible);
                    me.down('#fpEtat').setText('<span class="fp-ok">' + Ext.String.htmlEncode(r.msg || '') + '</span>');
                } else {
                    b.setDisabled(false);
                }
            },
            failure: function () {
                b.setDisabled(false);
                me.down('#fpEtat').setText('<span class="fp-refus">La fusion n\'a pas pu être enregistrée.</span>');
            }
        });
    },

    annuler: function (fusionId) {
        var me = this;
        Ext.Ajax.request({
            url: me.API + 'annuler/' + encodeURIComponent(fusionId), method: 'POST', jsonData: {},
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                me.down('#fpEtat').setText('<span class="' + (r.success ? 'fp-ok' : 'fp-refus') + '">'
                        + Ext.String.htmlEncode(r.msg || '') + '</span>');
                if (me.ids.cible) {
                    me.choisir('cible', me.ids.cible);
                }
                if (me.ids.source) {
                    me.choisir('source', me.ids.source);
                }
            }
        });
    },

    chargerHistorique: function (id) {
        var me = this;
        Ext.Ajax.request({
            url: me.API + 'historique/' + encodeURIComponent(id), method: 'GET',
            success: function (resp) {
                var r = Ext.decode(resp.responseText, true) || {};
                var hist = me.down('#fpHistorique');
                // la selection d'avant le rechargement porterait un etat perime (annulable ou non) : on repart a vide
                hist.getSelectionModel().deselectAll();
                hist.getStore().loadData(r.data || []);
                me.down('#fpAnnuler').setDisabled(true);
                me.down('#fpAnnulerAide').setText('');
            }
        });
    },

    libelleLigne: function (l) {
        var q = l.quantite === null || l.quantite === undefined ? '' : ' : ' + l.quantite;
        switch (l.nature) {
            case 'STOCK':
                return 'Stock ' + (l.libelle || '') + q;
            case 'RESERVE':
                return 'Réserve' + q;
            case 'LOT':
                return (l.libelle || 'Lot') + q;
            case 'CODE_GROSSISTE':
                return 'Code ' + (l.libelle || '') + ' ajouté : ' + (l.apres || '');
            case 'CODE_REMPLACE':
                return 'Code ' + (l.libelle || '') + ' gardé : ' + (l.apres || '');
            case 'CODE_SECONDAIRE':
                return 'Code secondaire : ' + (l.apres || '');
            case 'EAN':
                return 'EAN : ' + (l.apres || '');
            default:
                return l.nature + q;
        }
    },

    /** Premier clic : le bouton demande confirmation ; second clic dans les 6 s : l'action (pas de fenetre). */
    confirmerDansBouton: function (b, texteConfirmation, action) {
        var maintenant = Date.now();
        if (!b.arme) {
            b.arme = maintenant;
            b.texteNormal = b.texteNormal || b.getText();
            b.setText(texteConfirmation);
            if (window.PrestigeConfirmation) {
                PrestigeConfirmation.armer(b);
            }
            b.minuteur = setTimeout(function () {
                if (!b.isDestroyed) {
                    b.arme = false;
                    if (window.PrestigeConfirmation) {
                        PrestigeConfirmation.desarmer(b);
                    }
                    b.setText(b.texteNormal);
                }
            }, 6000);
            return;
        }
        if (maintenant - b.arme < 400) {
            return; /* un double-clic ne vaut pas confirmation */
        }
        clearTimeout(b.minuteur);
        b.arme = false;
        if (window.PrestigeConfirmation) {
            PrestigeConfirmation.desarmer(b);
        }
        b.setText(b.texteNormal);
        action();
    }
});

/* styles de l'ecran (et du bandeau de la fiche absorbee dans « Détail sur l'article ») ; sans liseré coloré */
Ext.util.CSS.createStyleSheet([
    '.fusion-produits .fp-table{border-collapse:collapse;width:100%;font-size:12px}',
    '.fusion-produits .fp-table th{text-align:left;color:#555;font-weight:600;padding:3px 8px 3px 0;vertical-align:top;width:130px}',
    '.fusion-produits .fp-table td{padding:3px 0;vertical-align:top}',
    '.fusion-produits .fp-table-plan th,.fusion-produits .fp-table-plan td{border-bottom:1px solid #e3e6ea;padding:4px 8px;width:auto}',
    '.fusion-produits .fp-q{font-weight:700;text-align:right}',
    '.fusion-produits .fp-refus{color:#b3261e}',
    '.fusion-produits .fp-ok{color:#1b6e3a;font-weight:600}',
    '.fusion-produits .fp-alerte{color:#b35c00}',
    '.fusion-produits .fp-vide{color:#888}',
    '.fusion-produits .fp-bandeau,.fp-bandeau-fiche{background:#fff4e5;color:#7a4100;padding:4px 8px;border-radius:4px;display:inline-block;margin-bottom:6px}',
    '.fusion-produits .fp-apercu ul{margin:4px 0 0 18px;padding:0}'
].join(''), 'fusion-produits-css');
