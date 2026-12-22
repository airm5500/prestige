/* global Ext */
/*
 * Mode de la FNE (demande du 22/12) : Production ou Test, pour toute l'officine. Lu a l'ouverture des ecrans de
 * factures, puis chaque minute tant que l'un d'eux est visible. En Production, rien n'est ajoute a l'ecran. En Test, un
 * bandeau orange est pose en haut de chaque ecran concerne et les icones FNE portent sur les pieces de test.
 * Le mode affiche part avec chaque demande : s'il a change entre-temps, le serveur n'envoie rien.
 */
window.PrestigeModeFne = (function () {
    'use strict';
    var DELAI = 60000, ecrans = [], mode = null, detail = {}, minuterie = null;

    function test() {
        return mode === 'TEST';
    }
    function vivants() {
        ecrans = ecrans.filter(function (e) {
            return e && !e.isDestroyed;
        });
        return ecrans;
    }
    function texte() {
        return '<div class="prestige-bandeau-fne" role="status" style="background:#b45309;color:#fff;font-weight:bold;'
                + 'font-size:14px;line-height:20px;padding:6px 12px;text-align:center">FNE EN MODE TEST : aucune pièce '
                + 'envoyée n\'a de valeur fiscale'
                + (detail.depuis ? ' <span style="font-weight:normal">(depuis le ' + Ext.String.htmlEncode(detail.depuis)
                        + (detail.par ? ', par ' + Ext.String.htmlEncode(detail.par) : '') + ')</span>' : '') + '</div>';
    }
    function afficher(ecran) {
        var b = ecran.getDockedComponent && ecran.getDockedComponent('bandeauFneTest');
        if (test() && !b) {
            ecran.insertDocked(0, {xtype: 'component', itemId: 'bandeauFneTest', dock: 'top', html: texte()});
        } else if (test()) {
            b.update(texte());
        } else if (b) {
            ecran.removeDocked(b, true);
        }
    }
    function recevoir(r) {
        var avant = mode;
        if (!r || (r.mode !== 'TEST' && r.mode !== 'PRODUCTION')) {
            return;
        }
        mode = r.mode;
        detail = {depuis: r.depuis, par: r.par};
        Ext.each(vivants(), function (e) {
            afficher(e);
            /* les icones des lignes dependent du mode : seules les lignes sont redessinees, sans relire la liste */
            var g = e.getView ? e : e.down('grid');
            if (avant !== mode && (test() || avant) && g && g.getView().rendered) {
                g.getView().refresh();
            }
        });
    }
    function lire(suite) {
        Ext.Ajax.request({
            url: '../api/v1/fne-parametres/mode', method: 'GET',
            success: function (rep) {
                recevoir(Ext.JSON.decode(rep.responseText, true));
            },
            callback: function () {
                if (suite) {
                    suite();
                }
            }
        });
    }
    function veiller() {
        if (minuterie) {
            return;
        }
        minuterie = setInterval(function () {
            if (!vivants().length) {
                clearInterval(minuterie);
                minuterie = null;
            } else if (!document.hidden && ecrans.some(function (e) {
                return e.isVisible(true);
            })) {
                lire();
            }
        }, DELAI);
    }
    return {
        /** A appeler dans initComponent de l'ecran, apres callParent. */
        suivre: function (ecran) {
            ecran.on('afterrender', function () {
                ecrans.push(ecran);
                lire();
                veiller();
            }, null, {single: true});
        },
        recevoir: recevoir,
        lire: lire,
        test: test,
        /**
         * « ?mode=TEST » a joindre aux demandes. A lire a l'OUVERTURE de la confirmation, jamais a l'envoi : le mode
         * peut etre relu pendant qu'elle attend, et l'avoir de test confirme partirait en reel. Mode encore inconnu :
         * l'ecran se presente en Production, c'est donc ce qui est annonce au serveur.
         */
        parametre: function () {
            return '?mode=' + (mode || 'PRODUCTION');
        },
        /** Nombre de factures certifiees d'une ligne de facture de groupe, selon le mode. */
        certifiees: function (rec) {
            return Number(rec.get(test() ? 'NB_CERTIFIEES_TEST' : 'NB_CERTIFIEES') || 0);
        },
        /** Champs FNE d'une ligne selon le mode : pieces de test en Test, pieces reelles en Production. */
        piece: function (rec) {
            var t = test(), v = function (c) {
                return rec.get(c) || '';
            };
            if (!t) {
                return {test: false, url: v('fneUrl'), date: v('fneDateCertification'), avoir: v('fneAvoirReference'),
                    avoirUrl: v('fneAvoirUrl'), avoirDate: v('fneDateAvoir'), certifiee: !!v('fneUrl')};
            }
            return {test: true, url: v('fneTestUrl'), reference: v('fneTestReference'), date: v('fneTestDate'),
                avoir: v('fneTestAvoirReference'), avoirUrl: v('fneTestAvoirUrl'), avoirDate: v('fneTestAvoirDate'),
                certifiee: !!v('fneTestDate')};
        }
    };
})();
