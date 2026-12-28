/* global Ext, testextjs */

/*
 * PLAN DU 11/12, POINT 1 : TABLEAU DE BORD DU CHARGE DE COMMANDE (sous-menu de GESTION DES COMMANDES, droit
 * P_CEC_TDB_COMMANDE).
 *
 * Meme composant et meme fonctionnement que le tableau de bord de l'accueil du pharmacien (TableauBord) : tuiles et
 * cartes, lecture d'une carte quand elle devient visible, « Actualiser », « Personnaliser » (deplacer, retirer, remettre),
 * « Imprimer (PDF) », reglages des alertes ; disposition et reglages memorises a part (preference
 * « tableau-bord-commande »). Il ne montre ni le chiffre d'affaires ni la marge du jour.
 *
 * Reprises de l'accueil (memes routes, memes chiffres) : tuiles « Achats du jour » et « Ruptures » ; carte « Alertes »
 * reduite a ruptures, peremption, suggestions de reserve, de rayon et de commande, avoirs, stock negatif, prix modifies et
 * articles crees, BL a TVA incoherente ; tops 5 du jour en chiffre d'affaires et en quantite.
 * Cartes propres (v1/tableau-bord-commande/...) : achats du jour par utilisateur ; BL du jour a controler ; temps et delai
 * de saisie des BL (service du menu « Analyse des équipes ») ; produits retires de la suggestion et sous le seuil ;
 * controle des suggestions de reserve et de rayon ; achats par grossiste du mois ou de la quinzaine.
 */
Ext.define('testextjs.view.tableaubord.TableauBordCommande', {
    extend: 'testextjs.view.tableaubord.TableauBord',
    xtype: 'tableaubordcommande',
    requires: ['testextjs.view.tableaubord.TableauBord'],

    TITRE_ECRAN: 'Tableau de bord du chargé de commande',
    PREFERENCE_ECRAN: 'tableau-bord-commande',
    SANS_RATIO_ACHATS: true,

    TUILES_ECRAN: [
        {id: 'achats', titre: 'Achats du jour', ico: 'fa-truck', k: 'k4'},
        {id: 'ruptures', titre: 'Ruptures', ico: 'fa-triangle-exclamation', k: 'k5'}
    ],

    CARTES_ECRAN: [
        {id: 'achatsUtilisateurs', titre: 'Achats du jour par utilisateur', ico: 'fa-user-tag', t: 't-violet', l: 'l4'},
        {id: 'blControle', titre: 'BL du jour à contrôler', ico: 'fa-clipboard-check', t: 't-ambre', l: 'l4'},
        {id: 'alertes', titre: 'Alertes', ico: 'fa-bell', t: 't-ambre', l: 'l4'},
        {id: 'topca', titre: 'Top 5 du chiffre d\'affaires (jour)', ico: 'fa-chart-column', t: 't-vert', l: 'l4'},
        {id: 'topqte', titre: 'Top 5 des quantités vendues (jour)', ico: 'fa-arrow-down-wide-short', t: 't-cyan', l: 'l4'},
        {id: 'grossistesPeriode', titre: 'Achats par grossiste', ico: 'fa-truck-fast', t: 't-violet', l: 'l4'},
        {id: 'saisieBl', titre: 'Temps de saisie des BL', ico: 'fa-stopwatch', t: 't-cyan', l: 'l6'},
        {id: 'delaiBl', titre: 'Délai de saisie des BL', ico: 'fa-hourglass-half', t: 't-rose', l: 'l6'},
        {id: 'sousSeuil', titre: 'Retirés de la suggestion, seuil atteint', ico: 'fa-arrow-trend-down', t: 't-rose', l: 'l6'},
        {id: 'controleSugg', titre: 'Contrôle des suggestions réserve / rayon', ico: 'fa-list-check', t: 't-bleu', l: 'l6'}
    ],

    /* alertes de la carte (ordre de la carte) ; les autres alertes de l'accueil ne sont jamais lues */
    ALERTES: [['ruptures', 'Ruptures'], ['peremptions', 'Péremptions'], ['reserve', 'Sugg. réserve'], ['rayon', 'Sugg. rayon'],
        ['commande', 'Sugg. commande'], ['avoirs', 'Avoirs'], ['negatifs', 'Stock négatif'], ['prix', 'Prix modifiés'], ['crees', 'Articles créés'],
        ['tvabl', 'BL à TVA incohérente']],
    ALERTES_HORS_ECRAN: ['renouvellements', 'nonvendus', 'retours', 'annulees', 'ajustements', 'impayes', 'reimpressions'],
    REGLAGES_ALERTES: ['per', 'rup', 'sug', 'cr', 'ev'],
    LIBELLE_PERIODE_EV: 'Prix modifiés',

    /** Reglages de l'utilisateur, plus les alertes absentes de cet ecran toujours decochees (jamais lues). */
    alertesPrefs: function () {
        var a = this.callParent(arguments), off = a.off ? a.off.split(',') : [];
        return Ext.apply({}, {off: Ext.Array.unique(off.concat(this.ALERTES_HORS_ECRAN)).join(',')}, a);
    },

    /** Alertes decochees par l'utilisateur parmi celles de la carte (le rappel « N alerte(s) masquée(s) »). */
    alertesDecochees: function () {
        var me = this, s = (me.prefs.alertes || {}).off || '', cles = Ext.Array.map(me.ALERTES, function (x) {
            return x[0];
        });
        return Ext.Array.filter(s ? s.split(',') : [], function (k) {
            return cles.indexOf(k) >= 0;
        });
    },

    /* ------------------------------------------------------------------ outils */

    date: function (iso) {
        return String(iso || '').split('-').reverse().join('/');
    },

    /** Duree lisible : « 1 h 05 min », « 3 min 20 s », « 45 s ». */
    duree: function (secondes) {
        var s = Math.round(Number(secondes) || 0);
        if (s >= 3600) {
            return Math.floor(s / 3600) + ' h ' + String(Math.round((s % 3600) / 60)).padStart(2, '0') + ' min';
        }
        if (s >= 60) {
            return Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s';
        }
        return s + ' s';
    },

    nombre1: function (v) {
        return v === null || v === undefined ? '—' : (Math.round(Number(v) * 10) / 10).toLocaleString('fr-FR');
    },

    /** Periode des BL (temps et delai de saisie) : jour, 7 jours ou mois en cours. */
    periodeBl: function () {
        var j = Ext.Date.parse(this.jour(), 'Y-m-d'), p = this.prefs.perBl || 'jour';
        var debut = p === 'semaine' ? Ext.Date.add(j, Ext.Date.DAY, -6) : p === 'mois' ? Ext.Date.getFirstDateOfMonth(j) : j;
        return {code: p, debut: Ext.Date.format(debut, 'Y-m-d'), fin: this.jour()};
    },

    segmentPeriodeBl: function () {
        var p = this.periodeBl().code;
        return '<span class="tb-seg" data-seg="perBl">' + [['jour', 'Jour'], ['semaine', '7 jours'], ['mois', 'Mois']].map(function (x) {
            return '<button data-v="' + x[0] + '" class="' + (p === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
        }).join('') + '</span>';
    },

    segmentEcran: function (seg, v) {
        var me = this;
        if (seg === 'perGros') {
            me.prefs.perGros = v;
            me.chargerCarte('grossistesPeriode');
        } else if (seg === 'perBl') {
            me.prefs.perBl = v;
            me.chargerCarte('saisieBl');
            me.chargerCarte('delaiBl');
        }
    },

    /** Reponse refusee (droit retire pendant la session) : message clair au lieu de « indisponible ». */
    refuse: function (id, o) {
        var c = this.corps(id);
        if (c && o && o.interdit) {
            c.innerHTML = '<div class="tb-attente">' + this.esc(o.msg || 'Accès refusé.') + '</div>';
            return true;
        }
        return false;
    },

    /* ------------------------------------------------------------------ cartes propres */

    routeCarte: function (id, lire, j, fr) {
        var me = this, R = '../api/v1/tableau-bord-commande/';
        var routes = {
            achatsUtilisateurs: function () {
                lire(R + 'achats-utilisateurs', {date: j, achats: me.prefs.achats || 'saisie', frais: fr}, function (o) {
                    me.dessinerAchatsUtilisateurs(o);
                });
            },
            blControle: function () {
                lire(R + 'bl-a-controler', {date: j, frais: fr}, function (o) {
                    me.dessinerBlControle(o);
                });
            },
            grossistesPeriode: function () {
                lire(R + 'grossistes', {date: j, periode: me.prefs.perGros === 'quinzaine' ? 'quinzaine' : 'mois', frais: fr}, function (o) {
                    me.dessinerGrossistesPeriode(o);
                });
            },
            saisieBl: function () {
                var p = me.periodeBl();
                lire(R + 'saisie-bl', {debut: p.debut, fin: p.fin, frais: fr}, function (o) {
                    me.dessinerSaisieBl(o);
                });
            },
            delaiBl: function () {
                /* meme lecture que le temps de saisie (cache d'une minute) */
                var p = me.periodeBl();
                lire(R + 'saisie-bl', {debut: p.debut, fin: p.fin, frais: fr}, function (o) {
                    me.dessinerDelaiBl(o);
                });
            },
            sousSeuil: function () {
                lire(R + 'sous-seuil', {frais: fr}, function (o) {
                    me.dessinerSousSeuil(o);
                });
            },
            controleSugg: function () {
                lire(R + 'controle-suggestions', {frais: fr}, function (o) {
                    me.dessinerControleSugg(o);
                });
            }
        };
        if (routes[id]) {
            routes[id]();
        }
    },

    /** La tuile « Achats du jour » change de date (saisie / BL) : la carte par utilisateur suit. */
    chargerTuiles: function () {
        this.callParent(arguments);
        if (this.corps('achatsUtilisateurs') && this.dejaConstruit) {
            this.chargerCarte('achatsUtilisateurs');
        }
        this.dejaConstruit = true;
    },

    dessinerAchatsUtilisateurs: function (o) {
        var me = this, id = 'achatsUtilisateurs', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var l = o.data || [], t = o.total || {}, max = l.length ? l[0].bl || 1 : 1;
        var mode = o.mode === 'bl' ? 'selon la date figurant sur le BL du grossiste' : 'selon la date de saisie (entrée en stock)';
        if (!l.length) {
            c.innerHTML = '<div class="tb-attente">Aucun BL ce jour-là.</div><div class="tb-note">' + mode + '</div>';
            return;
        }
        c.innerHTML = '<table class="tb-fixe tbc-achats"><tr><th style="width:40%">Utilisateur</th><th class="tb-n" style="width:10%">BL</th><th style="width:18%"></th>'
                + '<th class="tb-n" style="width:16%">HT</th><th class="tb-n" style="width:16%">TTC</th></tr>'
                + l.map(function (x) {
                    return '<tr data-utilisateur="' + me.esc(x.id) + '"><td class="tb-nom1" title="' + me.esc(x.nom) + '">' + me.esc(x.nom) + '</td><td class="tb-n"><b>' + me.fmt(x.bl) + '</b></td>'
                            + '<td><div class="tb-barre"><i style="width:' + (x.bl * 100 / max) + '%;background:#7c3aed"></i></div></td>'
                            + '<td class="tb-n">' + me.fmt(x.ht) + '</td><td class="tb-n">' + me.fmt(x.ttc) + '</td></tr>';
                }).join('')
                + '<tr class="tbc-total"><td><b>Total</b></td><td class="tb-n"><b>' + me.fmt(t.bl) + '</b></td><td></td><td class="tb-n"><b>' + me.fmt(t.ht)
                + '</b></td><td class="tb-n"><b>' + me.fmt(t.ttc) + '</b></td></tr></table>'
                + '<div class="tb-note" style="margin-top:6px">BL clôturés du jour, ' + mode + ' (comme la tuile « Achats du jour »).</div>';
    },

    dessinerBlControle: function (o) {
        var me = this, id = 'blControle', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var out = me.outils(id);
        if (out) {
            out.innerHTML = me.lien('etatscontrolemanager', 'Ouvrir l\'état de contrôle →');
        }
        var l = o.data || [];
        c.innerHTML = '<div class="tb-v tbc-grand">' + me.fmt(o.total) + '</div><div class="tb-d">BL saisis le ' + me.date(o.date) + ' et pas encore contrôlés</div>'
                + (l.length ? '<table class="tb-fixe tbc-bl" style="margin-top:8px"><tr><th style="width:24%">BL</th><th style="width:28%">Grossiste</th><th style="width:28%">Saisi par</th>'
                        + '<th class="tb-n" style="width:20%">Montant</th></tr>' + l.map(function (x) {
                            return '<tr data-bl="' + me.esc(x.id) + '"><td class="tb-nom1" title="' + me.esc(x.reference) + '">' + me.esc(x.reference) + '</td><td class="tb-nom1" title="' + me.esc(x.grossiste) + '">'
                                    + me.esc(x.grossiste) + '</td><td class="tb-nom1" title="' + me.esc(x.saisiPar) + '">' + me.esc(x.saisiPar) + '</td><td class="tb-n">' + me.fmt(x.montant) + '</td></tr>';
                        }).join('') + '</table>' + (o.total > l.length ? '<div class="tb-note">' + l.length + ' premiers sur ' + me.fmt(o.total) + '.</div>' : '')
                        : '<div class="tb-attente">Tous les BL du jour sont contrôlés.</div>');
    },

    dessinerGrossistesPeriode: function (o) {
        var me = this, id = 'grossistesPeriode', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var q = o.periode === 'quinzaine';
        var out = me.outils(id);
        if (out) {
            out.innerHTML = '<span class="tb-seg" data-seg="perGros"><button data-v="mois" class="' + (q ? '' : 'on') + '">Mois</button>'
                    + '<button data-v="quinzaine" class="' + (q ? 'on' : '') + '">Quinzaine</button></span>';
        }
        var l = o.data || [];
        var tot = Ext.Array.sum(Ext.Array.map(l, function (x) {
            return Number(x.valeur) || 0;
        })), nb = Ext.Array.sum(Ext.Array.map(l, function (x) {
            return Number(x.nombre) || 0;
        })), max = l.length ? Number(l[0].valeur) || 1 : 1;
        var periode = '<div class="tb-note">Du ' + me.date(o.debut) + ' au ' + me.date(o.fin) + ' : BL clôturés, date de saisie, montants HT.</div>';
        if (!l.length) {
            c.innerHTML = '<div class="tb-attente">Aucun achat sur la période.</div>' + periode;
            return;
        }
        c.innerHTML = '<table class="tb-fixe tbc-grossistes"><tr><th style="width:38%">Grossiste</th><th class="tb-n" style="width:10%">BL</th><th style="width:18%"></th>'
                + '<th class="tb-n" style="width:22%">HT</th><th class="tb-n" style="width:12%">Part</th></tr>'
                + l.map(function (x) {
                    return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td class="tb-n">' + me.fmt(x.nombre) + '</td>'
                            + '<td><div class="tb-barre"><i style="width:' + (x.valeur * 100 / max) + '%;background:#7c3aed"></i></div></td>'
                            + '<td class="tb-n"><b>' + me.fmt(x.valeur) + '</b></td><td class="tb-n tb-note">' + (tot ? Math.round(x.valeur * 100 / tot) : 0) + ' %</td></tr>';
                }).join('')
                + '<tr class="tbc-total"><td><b>Total</b></td><td class="tb-n"><b>' + me.fmt(nb) + '</b></td><td></td><td class="tb-n"><b>' + me.fmt(tot) + '</b></td><td></td></tr></table>' + periode;
    },

    texteDebutFin: function (o) {
        return o.debut === o.fin ? 'le ' + this.date(o.debut) : 'du ' + this.date(o.debut) + ' au ' + this.date(o.fin);
    },

    dessinerSaisieBl: function (o) {
        var me = this, id = 'saisieBl', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var out = me.outils(id);
        if (out) {
            out.innerHTML = me.segmentPeriodeBl();
        }
        var l = o.grossistes || [];
        c.innerHTML = '<div class="tbc-reperes"><div><div class="tb-v">' + me.fmt(o.bl) + '</div><div class="tb-d">BL saisis ' + me.texteDebutFin(o) + '</div></div>'
                + '<div><div class="tb-v">' + me.duree(o.secondesSaisie) + '</div><div class="tb-d">temps de saisie au total</div></div>'
                + '<div><div class="tb-v">' + (o.bl ? me.duree(o.secondesSaisie / o.bl) : '—') + '</div><div class="tb-d">par BL en moyenne</div></div></div>'
                + (l.length ? '<table class="tb-fixe tbc-saisie" style="margin-top:8px"><tr><th style="width:46%">Grossiste</th><th class="tb-n" style="width:14%">BL</th>'
                        + '<th class="tb-n" style="width:20%">Lignes par BL</th><th class="tb-n" style="width:20%">Par ligne</th></tr>' + l.map(function (x) {
                            return '<tr><td class="tb-nom1" title="' + me.esc(x.nom) + '">' + me.esc(x.nom) + '</td><td class="tb-n">' + me.fmt(x.bl) + '</td><td class="tb-n">'
                                    + me.nombre1(x.lignesParBl) + '</td><td class="tb-n"><b>' + me.duree(x.secondesParLigne) + '</b></td></tr>';
                        }).join('') + '</table>' : '<div class="tb-attente">Aucun BL saisi sur la période.</div>')
                + '<div class="tb-note" style="margin-top:6px">Temps par ligne de BL, de l\'ouverture du BL à sa dernière ligne (BL de plus de 4 h écartés) : mêmes chiffres que le menu '
                + (me.menu('activiteequipes') ? me.lien('activiteequipes', 'Analyse des équipes') : '« Analyse des équipes »') + '.</div>';
    },

    dessinerDelaiBl: function (o) {
        var me = this, id = 'delaiBl', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var out = me.outils(id);
        if (out) {
            out.innerHTML = me.segmentPeriodeBl();
        }
        var l = o.retardBl || [];
        var total = Ext.Array.sum(Ext.Array.map(l, function (x) {
            return Number(x.nombre) || 0;
        }));
        c.innerHTML = '<div class="tbc-reperes"><div><div class="tb-v">' + (o.delaiMoyenBl === null || o.delaiMoyenBl === undefined ? '—' : me.nombre1(o.delaiMoyenBl) + ' j')
                + '</div><div class="tb-d">délai moyen ' + me.texteDebutFin(o) + ' (' + me.fmt(o.blMesures) + ' BL mesurés)</div></div></div>'
                + (total ? '<table class="tb-fixe tbc-delai" style="margin-top:8px"><tr><th style="width:34%">Saisi</th><th class="tb-n" style="width:12%">BL</th><th style="width:54%">Grossistes (délai moyen)</th></tr>'
                        + l.map(function (t) {
                            return '<tr data-tranche="' + me.esc(t.code) + '"><td>' + me.esc(t.libelle) + '</td><td class="tb-n"><b>' + me.fmt(t.nombre) + '</b></td><td class="tb-nom1" title="'
                                    + me.esc((t.grossistes || []).map(function (g) {
                                        return g.nom + ' : ' + g.bl + ' BL';
                                    }).join(', ')) + '">' + (t.grossistes || []).slice(0, 3).map(function (g) {
                                return me.esc(g.nom) + ' (' + (g.delaiMoyen === null || g.delaiMoyen === undefined ? '—' : me.nombre1(g.delaiMoyen) + ' j') + ')';
                            }).join(', ') + '</td></tr>';
                        }).join('') + '</table>' : '<div class="tb-attente">Aucun BL sur la période.</div>')
                + '<div class="tb-note" style="margin-top:6px">Écart entre la date de livraison et l\'entrée du BL, comme le menu « Analyse des équipes ».</div>';
    },

    dessinerSousSeuil: function (o) {
        var me = this, id = 'sousSeuil', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var out = me.outils(id);
        if (out) {
            out.innerHTML = me.lien('i_sugg_manager', 'Ouvrir la suggestion →');
        }
        var l = o.data || [];
        c.innerHTML = '<div class="tb-v tbc-grand">' + me.fmt(o.total) + '</div><div class="tb-d">produits retirés de la suggestion alors que le seuil est atteint, dont <b>'
                + me.fmt(o.vendus30) + '</b> vendus ces 30 derniers jours</div>'
                + (l.length ? '<table class="tb-fixe tbc-seuil" style="margin-top:8px"><tr><th style="width:15%">CIP</th><th style="width:33%">Produit</th><th class="tb-n" style="width:9%">Stock</th>'
                        + '<th class="tb-n" style="width:9%">Seuil</th><th class="tb-n" style="width:10%">Vendus 30 j</th><th style="width:24%">Retiré le, par</th></tr>' + l.map(function (x) {
                            var par = x.motifDate + (x.motifPar ? ', ' + x.motifPar : '');
                            return '<tr data-produit="' + me.esc(x.id) + '"><td>' + me.esc(x.cip) + '</td><td class="tb-nom1" title="' + me.esc(x.nom) + '">' + me.esc(x.nom) + '</td><td class="tb-n">'
                                    + me.fmt(x.stock) + '</td><td class="tb-n">' + me.fmt(x.seuil) + '</td><td class="tb-n"><b>' + me.fmt(x.vendus30) + '</b></td><td class="tb-nom1" title="'
                                    + me.esc(par) + '">' + me.esc(par) + '</td></tr>';
                        }).join('') + '</table>' + (o.total > l.length ? '<div class="tb-note">' + l.length + ' premiers sur ' + me.fmt(o.total)
                        + ' ; la liste complète : bouton « Sous seuil » de la suggestion.</div>' : '') : '<div class="tb-attente">Aucun produit retiré sous le seuil.</div>');
    },

    dessinerControleSugg: function (o) {
        var me = this, id = 'controleSugg', c = me.corps(id);
        if (!c || me.refuse(id, o)) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        if (o.masque) {
            c.innerHTML = '<div class="tb-attente">Réservé au droit « Voir les suggestions de réserve ».</div>';
            return;
        }
        var out = me.outils(id);
        if (out) {
            out.innerHTML = me.lien('reservemanager', 'Ouvrir les suggestions →');
        }
        var ligne = function (cle, libelle) {
            var x = o[cle] || {};
            return '<tr data-categorie="' + cle + '"><td><b>' + libelle + '</b></td><td class="tb-n"><span class="tb-pastille ' + (x.aFaire ? 'p-a' : 'p-v') + '">' + me.fmt(x.aFaire)
                    + '</span></td><td class="tb-n">' + me.fmt(x.faits) + '</td></tr>';
        };
        c.innerHTML = '<table class="tb-fixe tbc-controle"><tr><th style="width:40%">Suggestions</th><th class="tb-n" style="width:30%">À contrôler</th><th class="tb-n" style="width:30%">Contrôlées</th></tr>'
                + ligne('reserve', 'Réserve') + ligne('rayon', 'Rayon') + '</table>'
                + '<div class="tb-note" style="margin-top:6px">À contrôler : suggestions traitées dont le contrôle sur le terrain n\'est pas encore fait (« Contrôler » de la liste des suggestions).</div>';
    }
});
