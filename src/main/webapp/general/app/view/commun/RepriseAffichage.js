/* global Ext */

/*
 * Demande du 28/12 : affichage commun des mois repris d'un autre logiciel (menu « Reprise de l'historique ») dans la
 * balance vente / caisse, le récapitulatif d'activité et le tableau de bord du pharmacien. Le serveur joint à chaque
 * réponse un bloc « reprise » (RepriseSurPeriode.json) : part reprise de la période, totaux Prestige de l'écran et
 * total « Prestige + repris ». La part reprise reste sur sa propre ligne : les totaux Prestige ne changent pas.
 * Saisie simple : CA TTC et achats ; les colonnes comptant, crédit, marge et TVA restent vides. Saisie détaillée : elles
 * se remplissent quand tous les mois comptés les portent. Mois couvert en partie par la période : non compté et
 * signalé, ou compté au prorata et marqué « estimé », selon le réglage.
 */
Ext.define('testextjs.view.commun.RepriseAffichage', {
    singleton: true,

    /** Montant entier lisible ; vide pour null (champ non renseigné). */
    n: function (v) {
        if (v === null || v === undefined || v === '') {
            return '';
        }
        return (v < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(v), '0,000');
    },

    /** Le bloc mérite-t-il d'être montré : part comptée, ou mois partiels à signaler. */
    aMontrer: function (r) {
        return !!r && (r.present === true || (r.moisPartiels && r.moisPartiels.length > 0) || r.erreur === true);
    },

    detaillee: function (r) {
        return !!r && r.saisie === 'DETAILLEE';
    },

    libelle: function (r) {
        return 'Repris d\'un autre logiciel' + (r && r.estime ? ' (estimé)' : '');
    },

    mention: function (r) {
        if (r && r.erreur) {
            return 'Mois repris d\'un autre logiciel : lecture impossible, seuls les chiffres Prestige sont affichés.';
        }
        return (r && r.mention) || '';
    },

    /**
     * Balance vente / caisse : lignes ajoutées sous le TOTAL Prestige (15 colonnes : libellé, ventes, brut TTC, remise,
     * net TTC, %, panier, espèces, chèques, carte, différé, mobile, points, ticket monnaie, tiers payant).
     */
    lignesBalance: function (r, resume) {
        var me = this, vide = '<td class="vb-n"></td>', i, s = '';
        if (!me.aMontrer(r)) {
            return '';
        }
        resume = resume || {};
        var queue = function (k) {
            var t = '';
            for (i = 0; i < k; i++) {
                t += vide;
            }
            return t;
        };
        if (r.present) {
            s += '<tr class="vb-reprise" data-vb="repris" style="background:#fff7e6"><td class="vb-lib">' + me.libelle(r)
                    + '</td><td class="vb-n">' + me.n(r.nbVentes) + '</td><td class="vb-n">' + me.n(r.caTtc) + '</td>' + vide
                    + '<td class="vb-n">' + me.n(r.caTtc) + '</td>' + queue(10) + '</tr>';
            if (me.detaillee(r)) {
                Ext.each([['comptant', 'dont comptant'], ['credit', 'dont cr&eacute;dit']], function (c) {
                    s += '<tr class="vb-operateur" data-vb="repris-' + c[0] + '"><td class="vb-lib">&nbsp;&nbsp;&nbsp;' + c[1]
                            + '</td>' + vide + vide + vide + '<td class="vb-n">' + me.n(r[c[0]]) + '</td>' + queue(10) + '</tr>';
                });
            }
            var ventes = r.nbVentes === null || r.nbVentes === undefined ? null : (Number(resume.nbreVente) || 0) + r.nbVentes;
            s += '<tr class="vb-total" data-vb="totalAvecRepris"><td class="vb-lib">PRESTIGE + REPRIS</td><td class="vb-n">'
                    + me.n(ventes) + '</td><td class="vb-n">' + me.n((Number(resume.montantTTC) || 0) + r.caTtc) + '</td>'
                    + '<td class="vb-n">' + me.n(Number(resume.montantRemise) || 0) + '</td><td class="vb-n">' + me.n(r.totalCa)
                    + '</td>' + queue(10) + '</tr>';
        }
        if (me.mention(r)) {
            s += '<tr data-vb="mentionRepris"><td class="vb-lib" colspan="15" style="color:#8a5a00;white-space:normal">'
                    + Ext.String.htmlEncode(me.mention(r)) + '</td></tr>';
        }
        return s;
    },

    /** Balance : indicateurs du résumé (achats et, en saisie détaillée, marge et TVA reprises). */
    kpisBalance: function (r) {
        var me = this, k = function (lib, v, cle) {
            return '<div class="vb-kpi" data-vb="' + cle + '"><span class="vb-kpi-lib">' + lib + '</span><span class="vb-kpi-val">'
                    + me.n(v) + '</span></div>';
        };
        if (!r || !r.present) {
            return '';
        }
        var s = k('Achats repris', r.achatsTtc, 'achatsRepris') + k('Achats Prestige + repris', r.totalAchats, 'achatsAvecRepris');
        if (me.detaillee(r)) {
            s += k('Marge reprise', r.marge, 'margeReprise') + k('TVA reprise', r.tva, 'tvaReprise');
        }
        return s;
    },

    /** Balance sans aucune vente Prestige sur la période : la part reprise seule. */
    balanceSansVente: function (r) {
        var me = this;
        return '<div class="ventilation-balance vb-v2"><div class="vb-rangee"><div class="vb-col vb-large">'
                + '<div class="vb-titre">Balance vente / caisse</div><div style="padding:6px 0;color:#7f8c8d;">Aucune vente Prestige sur la p&eacute;riode.</div>'
                + '<table class="vb-table"><tr><th></th><th>Ventes</th><th>Brut TTC</th><th>Remise</th><th>Net TTC</th><th>%</th><th>Panier</th>'
                + '<th>Esp&egrave;ces</th><th>Ch&egrave;ques</th><th>Carte</th><th>Diff&eacute;r&eacute;</th><th>Mobile</th><th>Pts fid&eacute;lit&eacute;</th>'
                + '<th>Ticket monnaie</th><th>Tiers payant</th></tr>' + me.lignesBalance(r, {}) + '</table>'
                + '<div class="vb-kpis">' + me.kpisBalance(r) + '</div></div></div></div>';
    },

    /** Récapitulatif d'activité : tableau « Repris d'un autre logiciel » puis « Prestige + repris ». */
    blocRecap: function (r) {
        var me = this, d = me.detaillee(r), cel = function (lib, v, cle) {
            return '<td>' + lib + '</td><td data-recap="' + cle + '" style="text-align:right;font-weight:600">' + me.n(v) + '</td>';
        };
        if (!me.aMontrer(r)) {
            return '';
        }
        var s = '<table class="caTTCtable" data-recap="reprise" style="width:100%">';
        if (r.present) {
            s += '<tr><td colspan="8" style="font-weight:700;color:#8a5a00">' + me.libelle(r) + '</td></tr>'
                    + '<tr>' + cel('CA TTC :', r.caTtc, 'caTtc') + cel('Achats TTC :', r.achatsTtc, 'achatsTtc')
                    + cel('CA HT :', r.caHt, 'caHt') + cel('Ventes :', r.nbVentes, 'nbVentes') + '</tr>';
            if (d) {
                s += '<tr>' + cel('Comptant :', r.comptant, 'comptant') + cel('Cr&eacute;dit :', r.credit, 'credit')
                        + cel('TVA :', r.tva, 'tva') + cel('Marge :', r.marge, 'marge') + '</tr>';
            }
            s += '<tr><td colspan="8" style="font-weight:700">Prestige + repris</td></tr>'
                    + '<tr>' + cel('CA TTC :', r.totalCa, 'totalCa') + cel('Achats TTC :', r.totalAchats, 'totalAchats') + '</tr>';
        }
        if (me.mention(r)) {
            s += '<tr><td colspan="8" data-recap="mention" style="color:#8a5a00">' + Ext.String.htmlEncode(me.mention(r)) + '</td></tr>';
        }
        return s + '</table>';
    },

    /** Tableau de bord du pharmacien : une ligne sous les totaux (CA NET, ACHAT NET). */
    barreTableau: function (r) {
        var me = this, b = function (lib, v, cle) {
            return '<span style="margin-right:18px">' + lib + ' <b data-tdb="' + cle + '" style="color:#8a5a00">' + me.n(v) + '</b></span>';
        };
        if (!me.aMontrer(r)) {
            return '';
        }
        var s = '';
        if (r.present) {
            s += '<b>' + me.libelle(r) + ' :</b> ' + b('CA', r.caTtc, 'caTtc') + b('Achats', r.achatsTtc, 'achatsTtc');
            if (me.detaillee(r)) {
                s += b('Comptant', r.comptant, 'comptant') + b('Cr&eacute;dit', r.credit, 'credit');
            }
            s += '<b>Prestige + repris :</b> ' + b('CA NET', r.totalCa, 'totalCa') + b('ACHAT NET', r.totalAchats, 'totalAchats');
        }
        if (me.mention(r)) {
            s += '<span data-tdb="mention" style="color:#8a5a00">' + Ext.String.htmlEncode(me.mention(r)) + '</span>';
        }
        return s;
    }
});
