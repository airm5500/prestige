/*
 * SONDE DES GELS DE PAGE (demande du 10/12 : gels de 1 a 5 s a la caisse 1 de moaye et de la capitale).
 *
 * Active seulement si le parametre SONDE_GELS_ACTIF vaut 1 (lu au chargement par v1/support/sonde-gels/etat) ; a 0,
 * ce fichier ne fait qu'un appel au chargement et n'installe rien.
 *
 * Mesures, dans le navigateur :
 *  - delai de chaque touche : de l'appui a l'image suivante affichee ; nombre de touches par tranche (< 100 ms,
 *    100-300, 300-1 000, > 1 000), par ecran, et les touches de plus de 300 ms (heure, delai, champ, ecran) ;
 *  - gels : la page ne rend pas la main pendant plus de 1 s (minuteur de 100 ms en retard) : heure, duree, ecran,
 *    champ actif, cause, appels au serveur finis juste avant ou en cours (chemin sans parametres).
 * Envoi d'un resume toutes les 60 s et a la fermeture (sendBeacon) a v1/support/sonde-gels, ecrit par le Payara du
 * poste dans logs/sonde-gels-AAAA-MM-JJ.log. Le resume ne contient AUCUNE touche ni aucun texte saisi : identifiants
 * de champ et d'ecran, nombres, heures, chemins d'appel. Le serveur le refiltre de son cote (liste blanche).
 *
 * Le releve local des 5 000 dernieres touches (delai, champ, ecran) reste sur le poste, dans le localStorage, et ne se
 * recupere que par le bouton de la pastille. Depuis la version 2.0 il ne garde plus la touche elle-meme : un caractere
 * devient « caractere », seules les touches de commande (Enter, Tab, F2, ArrowDown...) gardent leur nom.
 *
 * Fiabilite (12/12, reprise des versions Tampermonkey 1.3 a 1.5) :
 *  - page cachee (Firefox reduit, autre onglet) : le navigateur y ralentit lui-meme les minuteurs ; tout ecart qui
 *    touche une periode cachee est ecarte et compte (ecartes.caches), et rien n'est envoye depuis une page cachee (sauf
 *    le dernier resume au moment ou elle se cache, mesure page visible) ;
 *  - gels des 30 premieres secondes : moment « demarrage » (chargement des ecrans), comptes a part ;
 *  - un releve par onglet (identifiant dans sessionStorage, onglet duplique detecte par BroadcastChannel) ;
 *  - chronometrage : mises en page d'ExtJS et gestionnaires inscrits par control() (sans remplacer les methodes des
 *    controleurs : un retrait d'ecouteur fonctionne toujours) ; chaque gel et chaque touche lente disent ou le temps
 *    est passe (noms de fonctions seulement) ;
 *  - le nom du poste (« Ce poste ») part dans l'en-tete X-Poste, comme pour les autres appels.
 *
 * Version 2.0 (etape B du plan des sondes, analyse des officines du 16/12) :
 *  - une seule sonde : si l'ancien script Tampermonkey (window.sondeGels) est deja la, elle ne s'installe pas et le
 *    signale une fois (autreSonde) ; s'il arrive apres elle, elle s'arrete et le signale une fois. Elle n'enrobe jamais
 *    une fonction deja enrobee par un autre script (c'est ce qui emballait les deux sondes a ferke) ;
 *  - chaque releve porte sa version, un identifiant de chargement de page (chargement.id) et le compteur cumule depuis
 *    le chargement : la sequence est numerotee par chargement, un releve perdu se voit ;
 *  - poste : le nom saisi (« Ce poste ») ou, a defaut, un identifiant tire une fois et garde par le navigateur
 *    (posteAuto), jamais l'adresse reseau ; le Payara qui recoit ajoute son propre nom ;
 *  - ou passe le temps : retours Ajax (Ext.data.Connection.onComplete : rappels et chargements de magasins) et
 *    rafraichissement des grilles (Ext.view.Table.refresh) chronometres ; chaque gel a une cause (retour Ajax, grille,
 *    mise en page, controleur, hors ExtJS) ; chaque appel de meme origine porte un identifiant (en-tete X-Sonde-Id)
 *    que l'API renvoie avec sa duree cote serveur (Server-Timing) ;
 *  - veille : un ecart de plus de 30 s est une mise en veille ou un verrouillage du poste, jamais un gel
 *    (ecartes.veilles, liste veilles) ;
 *  - touche bloquee : la meme touche repetee plus de 15 fois en une seconde ; ses repetitions sont comptees a part
 *    (touches.bloquees) et ne faussent plus les delais ;
 *  - onglet inactif (ni frappe ni clic depuis 10 min) : un releve toutes les 10 min au plus ;
 *  - chemins d'appel : les UUID deviennent {id} (regroupements justes) ;
 *  - mises en page imbriquees comptees une seule fois ; memoireKo absent quand le navigateur ne la donne pas.
 */
(function () {
    'use strict';
    if (window.PrestigeSondeGels) {
        return;
    }
    var VERSION = '2.0';
    var URL_ETAT = '../api/v1/support/sonde-gels/etat', URL_ENVOI = '../api/v1/support/sonde-gels';
    var CLE_LOCALE = 'prestige.sondeGels.touches', CLE_ONGLET = 'prestige.sondeGels.onglet', CLE_POSTE_AUTO = 'prestige.sondeGels.poste';
    var SEUIL_GEL = 1000, SEUIL_VEILLE = 30000, LENTE = 300, PERIODE = 60000, MAX_LOCAL = 5000, DEMARRAGE = 30000, GARDE_JOURS = 14, SEUIL_F = 20;
    /* onglet inactif : ni frappe ni clic depuis INACTIF ; il n'envoie alors qu'un releve par PERIODE_INACTIF au plus */
    var INACTIF = 600000, PERIODE_INACTIF = 600000;
    /* touche bloquee : plus de BLOQUEE_N appuis de la meme touche en une seconde glissante, chacun a moins de
       BLOQUEE_ECART ms du precedent. Les touches qu'on maintient expres (fleches, effacement, pages) n'en sont jamais
       une : leur repetition est un geste voulu (retour de Codex du 16/12, point 7) */
    var BLOQUEE_N = 15, BLOQUEE_ECART = 150, MAINTENUES = /^(Arrow(Up|Down|Left|Right)|Backspace|Delete|PageUp|PageDown)$/;
    /* touches de commande gardees par leur nom dans le releve local ; toute autre touche devient « caractere » ou
       « autre » (retour de Codex du 16/12, point 17 : un ancien releve pouvait garder « Dupont ») */
    var COMMANDES = /^(Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ContextMenu|Unidentified|Dead|F([1-9]|1[0-2]))$/;
    /* endurance (13/12, sanwi : fluide le matin, lent le soir) : compteurs du navigateur toutes les 10 min, premier
       releve 1 min apres le chargement ; numero de chargement de la page dans la session de l'onglet */
    var PERIODE_COMPTEURS = 600000, PREMIER_COMPTEURS = 60000, CLE_CHARGEMENTS = 'prestige.sondeGels.chargements';
    var ouvrir = XMLHttpRequest.prototype.open, envoyer = XMLHttpRequest.prototype.send, poserEntete = XMLHttpRequest.prototype.setRequestHeader;

    var nouvelId = function () {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    };
    var heure = function () {
        var d = new Date(), p = function (n) {
            return (n < 10 ? '0' : '') + n;
        };
        return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    };

    /* l'ancien script Tampermonkey (versions 1.x) se declare dans window.sondeGels et marque ses enveloppes __sg */
    function autreSondePresente() {
        try {
            var E = window.Ext, C = E && E.layout && E.layout.Context, X = E && E.data && E.data.Connection, T = E && E.view && E.view.Table;
            /* marque de l'ancien script sur l'une des trois methodes qu'il enrobe (retour de Codex du 16/12, point 9) */
            return !!window.sondeGels || !!(C && C.prototype.run && C.prototype.run.__sg) || !!(X && X.prototype.onComplete && X.prototype.onComplete.__sg)
                    || !!(T && T.prototype.refresh && T.prototype.refresh.__sg);
        } catch (e) {
            return false;
        }
    }

    /* nom du poste saisi une fois (« Ce poste ») : meme en-tete que les autres appels de Prestige */
    function nomPoste() {
        try {
            return window.PrestigePoste && window.PrestigePoste.lire ? String(window.PrestigePoste.lire() || '') : '';
        } catch (e) {
            return '';
        }
    }

    /* poste sans nom saisi : identifiant tire une fois et garde par le navigateur (garde a la deconnexion, voir
       PrestigePoste.GARDES) ; il ne change pas quand Firefox joint le serveur tantot en IPv4, tantot en IPv6 */
    function posteAuto() {
        try {
            var v = localStorage.getItem(CLE_POSTE_AUTO) || '';
            if (!/^auto-[a-z0-9]{8}$/.test(v)) {
                v = 'auto-' + (Math.random().toString(36).slice(2) + '00000000').slice(0, 8);
                localStorage.setItem(CLE_POSTE_AUTO, v);
            }
            return v;
        } catch (e) {
            return '';
        }
    }

    /* identite du releve : onglet (survit a F5) et chargement de la page (identifiant neuf a chaque chargement) */
    function identite() {
        var onglet, chargement = {id: nouvelId(), type: '', numero: 1, sessionNeuve: true, heure: heure()};
        try {
            onglet = sessionStorage.getItem(CLE_ONGLET) || nouvelId();
            sessionStorage.setItem(CLE_ONGLET, onglet);
        } catch (e) {
            onglet = nouvelId();
        }
        try {
            var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
            chargement.type = nav && /^(navigate|reload|back_forward|prerender)$/.test(nav.type) ? nav.type : '';
            var deja = Number(sessionStorage.getItem(CLE_CHARGEMENTS) || 0) || 0;
            chargement.sessionNeuve = deja === 0;
            chargement.numero = deja + 1;
            sessionStorage.setItem(CLE_CHARGEMENTS, String(chargement.numero));
        } catch (e) {
            /* sessionStorage refuse : chargement inconnu */
        }
        return {onglet: onglet, chargement: chargement};
    }

    /* envoi d'un releve : jamais bloquant (XMLHttpRequest asynchrone, ou fetch keepalive / sendBeacon a la fermeture) */
    function poster(corps, fermeture, surReponse) {
        var poste = nomPoste();
        try {
            /* fermeture : fetch keepalive garde l'en-tete du poste (corps de moins de 64 Ko) ; sinon sendBeacon */
            if (fermeture && window.fetch && corps.length < 60000) {
                var entetes = {'Content-Type': 'application/json'};
                if (poste) {
                    entetes['X-Poste'] = encodeURIComponent(poste);
                }
                window.fetch(URL_ENVOI, {method: 'POST', keepalive: true, credentials: 'same-origin', headers: entetes, body: corps})['catch'](function () {
                    /* fetch refuse (quota keepalive) : sendBeacon en secours ; le nom saisi est aussi dans le corps */
                    try {
                        if (navigator.sendBeacon) {
                            navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
                        }
                    } catch (e) {
                        /* une mesure perdue ne doit jamais gener la caisse */
                    }
                });
                return;
            }
            if (fermeture && navigator.sendBeacon) {
                navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
                return;
            }
            var x = new XMLHttpRequest();
            ouvrir.call(x, 'POST', URL_ENVOI);
            poserEntete.call(x, 'Content-Type', 'application/json');
            if (poste) {
                poserEntete.call(x, 'X-Poste', encodeURIComponent(poste));
            }
            x.onload = function () {
                if (surReponse) {
                    surReponse(x);
                }
            };
            envoyer.call(x, corps);
        } catch (e) {
            /* une mesure perdue ne doit jamais gener la caisse */
        }
    }

    /* une autre sonde est deja la : rien n'est installe, et on le dit une fois (un releve « autreSonde ») */
    function refuser() {
        var id = identite();
        window.PrestigeSondeGels = {actif: false, version: VERSION, refus: 'autre-sonde', onglet: id.onglet, chargement: id.chargement};
        poster(JSON.stringify({version: VERSION, autreSonde: true, sequence: 1, periodeMs: 0, onglet: id.onglet, posteAuto: posteAuto(),
            posteSaisi: nomPoste(), chargement: id.chargement, cumul: {envois: 1}}), false);
    }

    function demarrer() {
        var x = new XMLHttpRequest();
        ouvrir.call(x, 'GET', URL_ETAT);
        x.onload = function () {
            try {
                if (x.status === 200 && JSON.parse(x.responseText).actif === true) {
                    if (autreSondePresente()) {
                        refuser();
                    } else {
                        installer();
                    }
                }
            } catch (e) {
                /* sonde absente : rien ne change pour la caisse */
            }
        };
        envoyer.call(x);
    }

    /* classe de touche gardee dans le releve local : jamais le caractere tape */
    function classeTouche(k) {
        k = String(k || '');
        if (k.length === 1) {
            return 'caractere';
        }
        return COMMANDES.test(k) ? k : 'autre';
    }

    function installer() {
        var actif = true, autre = false, sequence = 0, debutPeriode = Date.now(), nAppel = 0, installee = performance.now();
        var dernierGesteMur = Date.now(), dernierEnvoiMur = Date.now();
        var touches, parEcran, lentes, gels, veilles, bloquees, ecartes, operations, operationsLentes, parFonction, compteurs, ventesDepuisChargement = 0;
        var cumul = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, gels: 0, gelsDemarrage: 0, lentes: 0, envois: 0, operations: 0,
            operationsLentes: 0, ecartsCaches: 0, veilles: 0, touchesBloquees: 0, repetitionsBloquees: 0};
        /* page cachee : un ecart compte comme gel seulement si la page est restee visible de bout en bout, c'est-a-dire
           si elle n'est pas cachee maintenant et n'est pas redevenue visible apres le debut de l'ecart. Pas de marge :
           un blocage qui commence juste apres le retour au premier plan est un vrai gel (retour de Codex du 12/12). */
        var visibleDepuis = document.hidden ? Infinity : -1;
        var touchePeriodeCachee = function (debut) {
            return document.hidden || visibleDepuis > debut;
        };
        var repartir = null;
        document.addEventListener('visibilitychange', function () {
            visibleDepuis = document.hidden ? Infinity : performance.now();
            /* retour au premier plan : le minuteur repart de cet instant, un blocage qui commence avant son premier
               battement visible est mesure depuis le retour (retour de Codex, seconde passe) */
            if (!document.hidden && typeof repartir === 'function') {
                repartir(visibleDepuis);
            }
        });
        var id = identite(), onglet = id.onglet, chargement = id.chargement, posteAutoLu = posteAuto();
        var cleLocale = function () {
            return CLE_LOCALE + '.' + onglet;
        };
        /*
         * OPERATIONS DE LA VENTE (demande du 11/12) : du geste (Entree ou clic) a l'ecran a jour, pour chaque appel qui
         * porte une action de la vente ; part du serveur (l'appel) et part du navigateur (avant l'envoi et apres la
         * reponse, jusqu'a l'image suivante). Lente au-dela de 1 s, 2 s pour la validation.
         */
        var ACTIONS = [
            {nom: 'validation', re: /\/vente\/cloturer\//, seuil: 2000},
            {nom: 'ajout', re: /\/vente\/(add\/(vno|item|assurance)\b|kit\/ajouter\b)/, seuil: 1000},
            {nom: 'suppression', re: /\/vente\/remove\//, seuil: 1000},
            {nom: 'modification', re: /\/vente\/update\/item\//, seuil: 1000},
            {nom: 'net', re: /\/vente\/net\//, seuil: 1000},
            {nom: 'attente', re: /\/vente-saisie\/[^/?]+\/attente\b/, seuil: 1000}
        ];
        var actionDe = function (u) {
            for (var i = 0; i < ACTIONS.length; i++) {
                if (ACTIONS[i].re.test(u)) {
                    return ACTIONS[i];
                }
            }
            return null;
        };
        var dernierGeste = -1e9;
        var appels = [], enCours = {}, local = [], localModifie = false;
        function remettre() {
            touches = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, pireMs: 0, bloquees: 0};
            parEcran = {};
            lentes = [];
            gels = [];
            veilles = [];
            bloquees = [];
            ecartes = {caches: 0, veilles: 0};
            operations = {};
            operationsLentes = [];
            parFonction = {};
            compteurs = [];
        }
        remettre();
        /*
         * ENDURANCE (13/12) : la page s'alourdit-elle au fil des ventes ? Toutes les 10 min : composants ExtJS vivants,
         * magasins, elements en cache d'ExtJS, noeuds du document, memoire JavaScript (Chromium et Edge seulement, absente
         * ailleurs), ventes encaissees depuis le chargement, minutes depuis le chargement. Aucun texte, que des nombres.
         */
        function relever() {
            try {
                var E = window.Ext, mem = performance.memory, c = {
                    heure: heure(), ecran: ecranOuvert(),
                    composants: E && E.ComponentManager && E.ComponentManager.all ? E.ComponentManager.all.getCount() : 0,
                    magasins: E && E.data && E.data.StoreManager ? E.data.StoreManager.getCount() : 0,
                    cache: E && E.cache ? Object.keys(E.cache).length : 0,
                    noeuds: document.getElementsByTagName('*').length,
                    ventes: ventesDepuisChargement,
                    depuisChargementMin: Math.round((performance.now() - installee) / 60000)
                };
                if (mem && mem.usedJSHeapSize) {
                    c.memoireKo = Math.round(mem.usedJSHeapSize / 1024);
                }
                garder(compteurs, c, 12);
            } catch (e) {
                /* une mesure perdue ne doit jamais gener la caisse */
            }
        }
        /* releves du poste : celui de chaque onglet, et l'ancien releve commun (avant le 12/12) ; plus de 14 jours : supprime */
        var clesReleves = function () {
            var r = [];
            try {
                for (var i = 0; i < localStorage.length; i++) {
                    var k = localStorage.key(i);
                    if (k === CLE_LOCALE || (k && k.indexOf(CLE_LOCALE + '.') === 0)) {
                        r.push(k);
                    }
                }
            } catch (e) {
                /* stockage interdit */
            }
            return r;
        };
        var lireReleve = function (k) {
            try {
                var o = JSON.parse(localStorage.getItem(k) || 'null');
                if (Array.isArray(o)) {
                    var der = o.length ? o[o.length - 1] : null, ms = der && der.date ? Date.parse(der.date) : NaN;
                    return {onglet: 'ancien', sauveMs: isNaN(ms) ? 0 : ms, touches: o};
                }
                return o && typeof o === 'object' ? o : null;
            } catch (e) {
                return null;
            }
        };
        clesReleves().forEach(function (k) {
            var o = lireReleve(k);
            try {
                if (!o || !o.sauveMs || Date.now() - o.sauveMs > GARDE_JOURS * 86400000) {
                    localStorage.removeItem(k);
                    return;
                }
                /* releves des versions d'avant la 2.0 : la touche tapee y etait gardee ; on n'en garde que la classe */
                var change = false;
                (Array.isArray(o.touches) ? o.touches : []).forEach(function (t) {
                    if (t && t.touche !== undefined && classeTouche(t.touche) !== t.touche) {
                        t.touche = classeTouche(t.touche);
                        change = true;
                    }
                });
                if (change || Array.isArray(JSON.parse(localStorage.getItem(k) || 'null'))) {
                    localStorage.setItem(k, JSON.stringify(o));
                }
            } catch (e) {
                /* sans importance */
            }
        });
        var repris = lireReleve(cleLocale());
        local = repris && Array.isArray(repris.touches) ? repris.touches : [];
        var garder = function (t, x, max) {
            t.push(x);
            if (t.length > max) {
                t.splice(0, t.length - max);
            }
        };
        /* chemin d'appel : point d'entree et deux segments au plus, en minuscules (sinon :x) ; les UUID deviennent
           {id} et ne comptent pas dans les deux segments ; jamais de parametre
           ni de segment libre qui pourrait porter un texte saisi (meme regle que le serveur) */
        var chemin = function (u) {
            var p = String(u || '').replace(/^(https?:)?\/\/[^/]*/, '').split('?')[0].split('#')[0].split('/'), g = [], i = 0, max = 2;
            for (var k = 0; k < p.length; k++) {
                if (p[k] === 'api' && /^v\d{1,2}$/.test(p[k + 1] || '')) {
                    g.push('api', p[k + 1]);
                    i = k + 2;
                    break;
                }
            }
            if (!g.length) {
                while (i < p.length && (p[i] === '' || p[i] === '..' || p[i] === '.' || p[i] === 'prestige')) {
                    i++;
                }
            }
            for (var n = 0, ids = 0; i < p.length && n < max; i++) {
                if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(p[i])) {
                    if (ids++ < 2) {
                        g.push('{id}');
                    }
                    continue;
                }
                g.push(/^[a-z][a-z0-9_-]{0,40}$/.test(p[i]) ? p[i] : ':x');
                n++;
            }
            return g.join('/');
        };
        var memeOrigine = function (u) {
            try {
                return new URL(String(u), location.href).origin === location.origin;
            } catch (e) {
                return false;
            }
        };
        /* champ : identifiant de l'element ; quand ExtJS l'a numerote (numberfield-1153-inputEl), le nom donne par
           l'ecran (itemId ou name du composant : montantRecu-inputEl), plus parlant et stable d'une page a l'autre */
        var idDe = function (el) {
            var i = el && el.id;
            if (!i || !/^[A-Za-z0-9_.\-]{1,80}$/.test(i)) {
                return '';
            }
            var m = /^(.+?-\d+)(-[A-Za-z]+)?$/.exec(i);
            if (m && window.Ext && Ext.getCmp) {
                try {
                    var c = Ext.getCmp(m[1]), n = c && (c.itemId || c.name);
                    if (n && /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(n)) {
                        return n + (m[2] || '-el');
                    }
                } catch (e) {
                    /* identifiant brut */
                }
            }
            return i;
        };
        /* ecran ouvert (xtype de la vue du centre), relu au plus une fois par seconde : une recherche dans les
           composants a chaque touche couterait plus que la mesure elle-meme */
        var ecranCache = '', ecranLu = 0;
        var ecranOuvert = function () {
            var t = Date.now();
            if (t - ecranLu < 1000) {
                return ecranCache;
            }
            ecranLu = t;
            try {
                var c = window.Ext && Ext.ComponentQuery && Ext.ComponentQuery.query('#contenuCentre, [region=center]')[0];
                var v = c && c.items && c.items.first && c.items.first();
                var n = v ? String(v.xtype || '') : '';
                ecranCache = /^[A-Za-z0-9_.\-]{1,80}$/.test(n) ? n : '';
            } catch (e) {
                ecranCache = '';
            }
            return ecranCache;
        };

        /* appels au serveur : chemin seulement, pour situer un gel ; identifiant de requete pour les appels de meme origine */
        XMLHttpRequest.prototype.open = function (m, u) {
            if (!actif) {
                /* sonde arretee : plus aucune analyse (retour de Codex du 16/12, point 10) */
                this.__sondeGels = null;
                return ouvrir.apply(this, arguments);
            }
            /* l'adresse brute ne sert qu'a reconnaitre l'action et l'origine ; seul le chemin reduit est garde */
            var a = actionDe(String(u || '').split('?')[0]);
            this.__sondeGels = {m: String(m || '').toUpperCase(), u: chemin(u), action: a, memeOrigine: memeOrigine(u)};
            return ouvrir.apply(this, arguments);
        };
        XMLHttpRequest.prototype.send = function () {
            var x = this, s = x.__sondeGels, n = ++nAppel;
            if (s && s.u.indexOf('sonde-gels') < 0 && actif) {
                s.debut = performance.now();
                /* geste a l'origine : l'appui ou le clic des 1,5 s precedentes, sinon l'envoi lui-meme */
                var geste = s.debut - dernierGeste <= 1500 ? dernierGeste : s.debut, ecranOp = s.action ? ecranOuvert() : '';
                enCours[n] = s;
                s.n = n;
                s.fini = false;
                s.geste = geste;
                s.ecranOp = ecranOp;
                s.rid = '';
                s.finReseau = 0;
                if (s.memeOrigine) {
                    /* l'API renvoie cet identifiant avec sa duree (ServerTimingFilter) : la duree lue est bien celle de cet appel */
                    try {
                        poserEntete.call(x, 'X-Sonde-Id', chargement.id + '-' + n);
                        s.rid = chargement.id + '-' + n;
                    } catch (e) {
                        /* requete deja partie : pas d'identifiant */
                    }
                }
                /* un seul ecouteur par objet : un XMLHttpRequest reutilise n'est pas compte deux fois (retour de Codex) */
                x.__sondeGelsCourant = s;
                if (!x.__sondeGelsEcoute) {
                    x.__sondeGelsEcoute = true;
                    x.addEventListener('loadend', function () {
                        finAppel(x);
                    });
                    /* reponse arrivee : le traitement JavaScript qui suit (onComplete d'ExtJS, avant loadend) n'est pas du
                       reseau (retour de Codex du 16/12, point 8) ; ExtJS pose son gestionnaire avant celui-ci, d'ou aussi
                       la marque posee a l'entree d'onComplete */
                    x.addEventListener('readystatechange', function () {
                        finReseau(x);
                    });
                }
            }
            try {
                return envoyer.apply(this, arguments);
            } catch (e) {
                delete enCours[n];
                throw e;
            }
        };

        /* duree cote serveur (Server-Timing: app;dur=12.3) de l'appel dont l'identifiant revient ; -1 sinon (JSP) */
        function dureeServeur(x, rid) {
            try {
                if (!rid || x.getResponseHeader('X-Sonde-Id') !== rid) {
                    return -1;
                }
                var m = /(?:^|,)\s*app;dur=([0-9]+(?:\.[0-9]+)?)/.exec(x.getResponseHeader('Server-Timing') || '');
                return m ? Math.round(parseFloat(m[1])) : -1;
            } catch (e) {
                return -1;
            }
        }
        function finReseau(x) {
            var s = x && x.__sondeGelsCourant;
            if (s && !s.fini && !s.finReseau && x.readyState === 4) {
                s.finReseau = performance.now();
            }
        }
        function finAppel(x) {
            var s = x.__sondeGelsCourant, finServeur = performance.now();
            if (!s || s.fini) {
                return;
            }
            finServeur = s.finReseau && s.finReseau <= finServeur ? s.finReseau : finServeur;
            s.fini = true;
            delete enCours[s.n];
            var ds = dureeServeur(x, s.rid);
            garder(appels, {fin: finServeur, ms: Math.round(finServeur - s.debut), m: s.m, u: s.u, statut: x.status, id: s.rid, dureeServeurMs: ds}, 40);
            /* operations de la vente seulement sur l'ecran de vente (le devis emprunte les memes routes) */
            if (s.action && actif && s.ecranOp === 'doventemanager') {
                requestAnimationFrame(function () {
                    setTimeout(function () {
                        noterOperation(s.action, s.geste, s.debut, finServeur, performance.now(), x.status, s.ecranOp, s.rid, ds);
                    }, 0);
                });
            }
        }
        function noterOperation(a, geste, envoi, finServeur, fin, statut, ecran, rid, ds) {
            /* ventes encaissees depuis le chargement : comptees meme page cachee (compteur d'endurance, pas une duree) */
            if (a.nom === 'validation' && statut === 200) {
                ventesDepuisChargement++;
            }
            var total = Math.round(fin - geste), serveur = Math.round(finServeur - envoi);
            if (!(total >= 0 && total < 600000) || touchePeriodeCachee(geste)) {
                return;
            }
            var o = operations[a.nom] = operations[a.nom] || {n: 0, lentes: 0, totalMs: 0, pireMs: 0};
            o.n++;
            o.totalMs += total;
            o.pireMs = Math.max(o.pireMs, total);
            cumul.operations++;
            if (total >= a.seuil) {
                o.lentes++;
                cumul.operationsLentes++;
                var ol = {heure: heure(), action: a.nom, totalMs: total, serveurMs: serveur, navigateurMs: Math.max(0, total - serveur), statut: statut, ecran: ecran, id: rid};
                if (ds >= 0) {
                    /* serveurMs = appel complet vu du navigateur ; dureeServeurMs = traitement dans Payara ; le reste = reseau */
                    ol.dureeServeurMs = Math.min(ds, serveur);
                    ol.reseauMs = Math.max(0, serveur - ds);
                }
                garder(operationsLentes, ol, 100);
                majPastille();
            }
        }
        document.addEventListener('mousedown', function (e) {
            dernierGeste = e.timeStamp;
            dernierGesteMur = Date.now();
        }, true);

        /* touche bloquee : la meme touche (son code, garde en memoire seulement) repetee tres vite */
        var rafale = null;
        /* episode : repetitions = frappes ecartees des delais (meme quantite que touches.bloquees et
           cumul.repetitionsBloquees), frappes = toute la rafale (retour de Codex du 16/12, point 6) */
        function finRafale() {
            if (rafale && rafale.bloquee) {
                cumul.touchesBloquees++;
                garder(bloquees, {heure: rafale.heure, repetitions: rafale.exclues, frappes: rafale.n, dureeMs: Math.round(rafale.dernier - rafale.debut),
                    champ: rafale.champ, ecran: rafale.ecran}, 20);
                majPastille();
            }
            rafale = null;
        }
        /* delai de chaque touche */
        document.addEventListener('keydown', function (e) {
            if (!actif) {
                return;
            }
            dernierGesteMur = Date.now();
            if (e.key === 'Enter' || e.key === 'Delete' || e.key === 'F12') {
                dernierGeste = e.timeStamp;
            }
            var appui = e.timeStamp, champ = idDe(document.activeElement), ecran = ecranOuvert(), code = String(e.code || e.key || '');
            if (rafale && rafale.code === code && appui - rafale.dernier <= BLOQUEE_ECART) {
                rafale.n++;
                rafale.dernier = appui;
                /* seconde glissante : les BLOQUEE_N + 1 derniers appuis (avant : ancree sur le premier appui, une rafale
                   d'abord lente puis rapide n'etait jamais vue) */
                rafale.temps.push(appui);
                if (rafale.temps.length > BLOQUEE_N + 1) {
                    rafale.temps.shift();
                }
                if (!rafale.bloquee && !MAINTENUES.test(code) && rafale.temps.length > BLOQUEE_N && appui - rafale.temps[0] <= 1000) {
                    rafale.bloquee = true;
                    rafale.heure = heure();
                }
            } else {
                finRafale();
                rafale = {code: code, debut: appui, dernier: appui, n: 1, exclues: 0, temps: [appui], bloquee: false, champ: champ, ecran: ecran};
            }
            if (rafale.bloquee) {
                /* repetition d'une touche bloquee : comptee a part, jamais dans les delais */
                rafale.exclues++;
                touches.bloquees++;
                cumul.repetitionsBloquees++;
                return;
            }
            var touche = classeTouche(e.key);
            requestAnimationFrame(function () {
                setTimeout(function () {
                    var d = Math.round(performance.now() - appui);
                    if (!(d >= 0 && d < 600000) || touchePeriodeCachee(appui)) {
                        return;
                    }
                    var tranche = d < 100 ? 'moins100' : d < 300 ? 'de100a300' : d < 1000 ? 'de300a1000' : 'plus1000';
                    touches.total++;
                    touches[tranche]++;
                    cumul.total++;
                    cumul[tranche]++;
                    touches.pireMs = Math.max(touches.pireMs, d);
                    var k = ecran || '?', pe = parEcran[k] = parEcran[k] || {touches: 0, lentes: 0, plus1000: 0, pireMs: 0};
                    pe.touches++;
                    pe.lentes += d >= LENTE ? 1 : 0;
                    pe.plus1000 += d >= 1000 ? 1 : 0;
                    pe.pireMs = Math.max(pe.pireMs, d);
                    var h = heure();
                    /* releve local du poste : classe de touche seulement, jamais le caractere */
                    garder(local, {date: new Date().toISOString().slice(0, 10), heure: h, delaiMs: d, touche: touche, champ: champ, ecran: ecran}, MAX_LOCAL);
                    localModifie = true;
                    if (d >= LENTE) {
                        cumul.lentes++;
                        garder(lentes, {heure: h, delaiMs: d, champ: champ, ecran: ecran, ouLeTemps: ouLeTemps(appui, performance.now())}, 200);
                        majPastille();
                    }
                }, 0);
            });
        }, true);

        /* chronometrage : mises en page d'ExtJS, retours Ajax, rafraichissement des grilles et gestionnaires inscrits par
           control() (specialkey, select, click...). Les methodes des controleurs ne sont pas remplacees (un ecouteur pose
           avec la methode d'origine doit pouvoir etre retire avec elle) : on chronometre le fireFn de l'ecouteur,
           listener.fn reste l'original. Seuls les appels de 20 ms ou plus sont notes ; un appel imbrique dans un appel du
           meme nom (mise en page dans une mise en page) n'est pas compte deux fois. Cout : une mesure d'horloge par appel. */
        var pile = [], fonctions = [];
        var noter = function (nom, debut, d, u) {
            garder(fonctions, {t: debut, fin: debut + d, ms: Math.round(d), f: pile.slice(-2).concat(nom).join(' > '), racine: pile.length ? pile[0] : nom,
                haut: !pile.length, u: u || ''}, 400);
            var pf = parFonction[nom] = parFonction[nom] || {appels: 0, ms: 0, pireMs: 0};
            pf.appels++;
            pf.ms += Math.round(d);
            pf.pireMs = Math.max(pf.pireMs, Math.round(d));
        };
        var chrono = function (nom, f, detail) {
            var g = function () {
                if (!actif) {
                    /* sonde arretee : l'appel d'origine seul (retour de Codex du 16/12, point 10) */
                    return f.apply(this, arguments);
                }
                var imbrique = pile.indexOf(nom) >= 0;
                pile.push(nom);
                var t = performance.now();
                try {
                    return f.apply(this, arguments);
                } finally {
                    var d = performance.now() - t;
                    pile.pop();
                    if (d >= SEUIL_F && actif && !imbrique) {
                        var u = '';
                        try {
                            u = detail ? detail.apply(this, arguments) : '';
                        } catch (e) {
                            u = '';
                        }
                        noter(nom, t, d, u);
                    }
                }
            };
            g.__sondeGels = true;
            return g;
        };
        var nomValide = function (n) {
            return /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(n) ? n : '';
        };
        /* methode du prototype d'ExtJS enrobee une seule fois ; si un autre script l'a remplacee entre-temps, on ne
           l'enrobe plus jamais (deux sondes qui s'enrobent l'une l'autre toutes les 5 s : « too much recursion », ferke) */
        var poses = [];
        var envelopper = function (obj, cle, nom, detail, avant) {
            if (!obj || typeof obj[cle] !== 'function') {
                return;
            }
            for (var i = 0; i < poses.length; i++) {
                if (poses[i].obj === obj && poses[i].cle === cle) {
                    return;
                }
            }
            if (obj[cle].__sg) {
                return;
            }
            var origine = obj[cle], f = origine;
            if (avant) {
                f = function () {
                    try {
                        avant.apply(this, arguments);
                    } catch (e) {
                        /* jamais bloquant */
                    }
                    return origine.apply(this, arguments);
                };
            }
            var notre = chrono(nom, f, detail);
            obj[cle] = notre;
            poses.push({obj: obj, cle: cle, notre: notre});
        };
        var cheminRequete = function (requete) {
            var o = requete && requete.options;
            return o && typeof o.url === 'string' ? chemin(o.url) : '';
        };
        var enrober = function () {
            if (!actif) {
                return;
            }
            if (autreSondePresente()) {
                arreterPourAutreSonde();
                return;
            }
            try {
                var E = window.Ext;
                envelopper(E && E.layout && E.layout.Context && E.layout.Context.prototype, 'run', 'mise en page');
                envelopper(E && E.data && E.data.Connection && E.data.Connection.prototype, 'onComplete', 'retour Ajax', cheminRequete, function (requete) {
                    finReseau(requete && requete.xhr);
                });
                envelopper(E && E.view && E.view.Table && E.view.Table.prototype, 'refresh', 'grille');
                var app = window.testextjs && testextjs.app, domaines = E && E.app && E.app.EventDomain && E.app.EventDomain.instances;
                if (!app || !app.controllers || !domaines) {
                    return;
                }
                Object.keys(domaines).forEach(function (dom) {
                    var bus = domaines[dom] && domaines[dom].bus || {};
                    Object.keys(bus).forEach(function (ev) {
                        Object.keys(bus[ev]).forEach(function (sel) {
                            Object.keys(bus[ev][sel]).forEach(function (idC) {
                                var c = app.controllers.get(idC), nomC = nomValide(String(idC).split('.').pop());
                                var liste = bus[ev][sel][idC];
                                (Array.isArray(liste) ? liste : []).forEach(function (evt) {
                                    (evt && Array.isArray(evt.listeners) ? evt.listeners : []).forEach(function (l) {
                                        /* deja enrobe par nous (marque sur l'ecouteur) ou par un autre script : jamais deux fois */
                                        if (!l || l.__sondeGels || typeof l.fireFn !== 'function' || l.fireFn.__sondeGels || l.fireFn.__sg) {
                                            return;
                                        }
                                        var nom = nomValide(ev) || 'evenement';
                                        if (c) {
                                            for (var k in c) {
                                                if (c[k] === l.fn) {
                                                    nom = nomValide(k) || nom;
                                                    break;
                                                }
                                            }
                                        }
                                        l.fireFn = chrono((nomC || 'controleur') + '.' + nom, l.fireFn);
                                        l.__sondeGels = true;
                                    });
                                });
                            });
                        });
                    });
                });
            } catch (e) {
                /* jamais bloquant */
            }
        };
        /* ou est passe le temps entre deux instants : les fonctions les plus longues, et le total des mises en page */
        var ouLeTemps = function (a, b) {
            var dedans = fonctions.filter(function (x) {
                return x.fin >= a && x.t <= b;
            });
            return {
                misesEnPageMs: dedans.filter(function (x) {
                    return /mise en page$/.test(x.f);
                }).reduce(function (s, x) {
                    return s + x.ms;
                }, 0),
                plusLongues: dedans.sort(function (x, y) {
                    return y.ms - x.ms;
                }).slice(0, 6).map(function (x) {
                    return x.ms + ' ms ' + x.f;
                })
            };
        };
        /* cause d'un gel : la famille de la fonction de plus haut niveau qui en occupe la plus grande part (au moins la
           moitie de la duree) ; sinon « hors ExtJS » (script hors des fonctions chronometrees, navigateur, systeme) */
        var famille = function (racine) {
            return racine === 'mise en page' || racine === 'retour Ajax' || racine === 'grille' ? racine : 'controleur';
        };
        var causeDe = function (a, b) {
            var part = {}, chem = {}, meilleure = '', max = 0;
            fonctions.forEach(function (x) {
                if (!x.haut || x.fin < a || x.t > b) {
                    return;
                }
                var fa = famille(x.racine), ms = Math.min(x.fin, b) - Math.max(x.t, a);
                part[fa] = (part[fa] || 0) + ms;
                if (fa === 'retour Ajax' && (!chem.ms || x.ms > chem.ms)) {
                    chem = {ms: x.ms, u: x.u};
                }
            });
            Object.keys(part).forEach(function (fa) {
                if (part[fa] > max) {
                    max = part[fa];
                    meilleure = fa;
                }
            });
            var cause = max >= (b - a) / 2 ? meilleure : 'hors ExtJS';
            return {cause: cause, causeChemin: cause === 'retour Ajax' ? chem.u || '' : ''};
        };
        var parFonctionTriee = function () {
            var r = {};
            Object.keys(parFonction).sort(function (a, b) {
                return parFonction[b].ms - parFonction[a].ms;
            }).slice(0, 40).forEach(function (k) {
                r[k] = parFonction[k];
            });
            return r;
        };

        /* ecarts du minuteur de 100 ms : au-dela de 1 s, la page n'a pas rendu la main. Classement exclusif :
           1. la page est ou a ete cachee entre-temps : le navigateur ralentit lui-meme ses minuteurs, ecart ecarte (caches) ;
           2. plus de 30 s (horloge de la page ou horloge murale) : mise en veille ou verrouillage du poste (veilles) ;
           3. sinon : gel (de demarrage s'il commence dans les 30 premieres secondes). */
        var prec = performance.now(), precMur = Date.now(), retour = false;
        repartir = function (t) {
            prec = t;
            precMur = Date.now();
            retour = true;
        };
        /* premier battement apres le retour au premier plan : le minuteur ralenti de la page cachee peut encore tirer
           jusqu'a ~1 s plus tard ; un ecart de 1,1 s au plus a cet instant reste un ecart de page cachee (avant : des
           « gels » de 1 003 a 1 049 ms a ferke). Au-dela, c'est un vrai blocage : gel. */
        var classer = function (t, ecart, ecartMur, apresRetour) {
            /* horloge de la page suspendue pendant la veille (performance.now arrete) : seule l'horloge murale a
               avance ; l'ecart murale est donc lu avant le seuil du gel (retour de Codex du 16/12, point 2) */
            if (ecart <= SEUIL_GEL && !(ecartMur > SEUIL_VEILLE)) {
                return '';
            }
            if (touchePeriodeCachee(prec) || (apresRetour && ecart <= SEUIL_GEL + 100)) {
                ecartes.caches++;
                cumul.ecartsCaches++;
                return 'cache';
            }
            if (ecart > SEUIL_VEILLE || ecartMur > SEUIL_VEILLE) {
                ecartes.veilles++;
                cumul.veilles++;
                garder(veilles, {heure: heure(), dureeMs: Math.round(Math.max(ecart, ecartMur))}, 20);
                return 'veille';
            }
            /* moment du debut du gel : un gel commence a 29,5 s reste un gel du demarrage */
            var moment = prec - installee < DEMARRAGE ? 'demarrage' : 'travail';
            if (moment === 'demarrage') {
                cumul.gelsDemarrage++;
            } else {
                cumul.gels++;
            }
            var c = causeDe(prec - 200, t);
            garder(gels, {
                heure: heure(), dureeMs: Math.round(ecart), moment: moment, cause: c.cause, causeChemin: c.causeChemin, ecran: ecranOuvert(),
                champActif: idDe(document.activeElement),
                appelsAvant: appels.filter(function (a) {
                    return a.fin >= prec - 3000;
                }).map(function (a) {
                    return {m: a.m, u: a.u, ms: a.ms, statut: a.statut, id: a.id, dureeServeurMs: a.dureeServeurMs};
                }),
                appelsEnCours: Object.keys(enCours).slice(-20).map(function (k) {
                    return {m: enCours[k].m, u: enCours[k].u, depuisMs: Math.round(t - enCours[k].debut), id: enCours[k].rid};
                }),
                noeudsDom: document.getElementsByTagName('*').length,
                ouLeTemps: ouLeTemps(prec - 200, t)
            }, 50);
            majPastille();
            return 'gel';
        };
        setInterval(function () {
            var t = performance.now(), m = Date.now();
            if (actif) {
                classer(t, t - prec, m - precMur, retour);
            }
            retour = false;
            prec = t;
            precMur = m;
        }, 100);

        /* pastille : compte des gels, bouton de telechargement du releve des touches (reste sur le poste) */
        var pastille = document.createElement('div'), texte = document.createElement('span'), bouton = document.createElement('a');
        pastille.id = 'sondeGelsPastille';
        pastille.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:99990;background:#1e3a5f;color:#fff;font:11px Arial,sans-serif;'
                + 'padding:2px 4px 2px 8px;border-radius:9px;opacity:.8;pointer-events:none;white-space:nowrap';
        bouton.id = 'sondeGelsTelecharger';
        bouton.href = '#';
        bouton.title = 'Telecharger le releve des touches de ce poste';
        bouton.textContent = '⤓';
        bouton.style.cssText = 'pointer-events:auto;color:#fff;text-decoration:none;margin-left:6px;padding:0 4px;font-weight:bold;cursor:pointer';
        bouton.addEventListener('click', function (e) {
            e.preventDefault();
            telecharger();
        });
        pastille.appendChild(texte);
        pastille.appendChild(bouton);
        var majPastille = function () {
            texte.textContent = 'gels ' + cumul.gels + (cumul.gelsDemarrage ? ' (+' + cumul.gelsDemarrage + ' au démarrage)' : '') + ' · lentes ' + cumul.lentes
                    + (cumul.operationsLentes ? ' · op. ' + cumul.operationsLentes : '');
            pastille.style.background = cumul.gels || cumul.plus1000 ? '#a93226' : '#1e3a5f';
        };
        majPastille();
        var poser = function () {
            if (actif && document.body && !pastille.parentNode) {
                document.body.appendChild(pastille);
            }
        };
        poser();
        document.addEventListener('DOMContentLoaded', poser);

        function sauverLocal() {
            if (!localModifie) {
                return;
            }
            localModifie = false;
            for (var essai = 0; essai < 4; essai++) {
                try {
                    localStorage.setItem(cleLocale(), JSON.stringify({onglet: onglet, sauveMs: Date.now(), touches: local}));
                    return;
                } catch (e) {
                    /* stockage plein : on garde moins de touches ; interdit : le releve reste dans l'onglet */
                    local.splice(0, Math.ceil(local.length / 2));
                }
            }
        }
        /* tous les releves du poste : cet onglet (a jour) et les autres onglets, ouverts ou anciens */
        function tousLesReleves() {
            var r = [{onglet: onglet, cumul: cumul, touches: local}];
            clesReleves().forEach(function (k) {
                if (k !== cleLocale()) {
                    var o = lireReleve(k);
                    if (o) {
                        r.push({onglet: o.onglet || 'ancien', touches: o.touches || []});
                    }
                }
            });
            return r;
        }
        function telecharger() {
            localModifie = true;
            sauverLocal();
            var corps = JSON.stringify({version: VERSION, navigateur: navigator.userAgent, onglet: onglet, cumul: cumul, touches: local, onglets: tousLesReleves()}, null, 1);
            var a = document.createElement('a'), d = new Date();
            a.href = URL.createObjectURL(new Blob([corps], {type: 'application/json'}));
            a.download = 'sonde-gels-' + d.toISOString().slice(0, 10) + '-' + d.getHours() + 'h' + d.getMinutes() + '.json';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () {
                URL.revokeObjectURL(a.href);
                a.parentNode.removeChild(a);
            }, 1000);
        }

        /* resume envoye : le cumul depuis le chargement permet de verifier qu'aucun releve n'a ete perdu */
        function resume() {
            var r = {version: VERSION, sequence: ++sequence, periodeMs: Date.now() - debutPeriode, onglet: onglet, posteAuto: posteAutoLu, posteSaisi: nomPoste(),
                ecran: ecranOuvert(), touches: touches, parEcran: parEcran, lentes: lentes, gels: gels, veilles: veilles, bloquees: bloquees, ecartes: ecartes,
                cumul: {gels: cumul.gels, gelsDemarrage: cumul.gelsDemarrage, ecartsCaches: cumul.ecartsCaches, veilles: cumul.veilles,
                    touchesBloquees: cumul.touchesBloquees, repetitionsBloquees: cumul.repetitionsBloquees, touches: cumul.total, envois: cumul.envois + 1},
                operations: operations, operationsLentes: operationsLentes, parFonction: parFonctionTriee(), compteurs: compteurs, chargement: chargement};
            if (autre) {
                r.autreSonde = true;
            }
            return r;
        }
        var vide = function () {
            return !touches.total && !touches.bloquees && !gels.length && !veilles.length && !bloquees.length && !ecartes.caches && !ecartes.veilles
                    && !Object.keys(operations).length && !compteurs.length;
        };
        function envoyerResume(fermeture, force) {
            sauverLocal();
            /* episode en cours : fini a la fermeture (sinon perdu, retour de Codex du 16/12, point 5), ou apres 1 s sans
               repetition */
            if (rafale && rafale.bloquee && (fermeture || performance.now() - rafale.dernier > 1000)) {
                finRafale();
            }
            /* page cachee : rien n'est envoye (sauf le resume de fermeture, au moment ou elle se cache) */
            if ((!actif && !force) || (document.hidden && !fermeture && !force) || (vide() && !force)) {
                return null;
            }
            /* onglet inactif : un releve toutes les 10 min au plus (fin des milliers de lignes d'un onglet oublie ouvert) */
            if (!fermeture && !force && Date.now() - dernierGesteMur >= INACTIF && Date.now() - dernierEnvoiMur < PERIODE_INACTIF) {
                return null;
            }
            var r = resume(), corps = JSON.stringify(r);
            remettre();
            debutPeriode = Date.now();
            dernierEnvoiMur = Date.now();
            cumul.envois++;
            poster(corps, fermeture, function (x) {
                try {
                    if (JSON.parse(x.responseText).actif === false) {
                        arreter();
                    }
                } catch (e) {
                    /* sans importance */
                }
            });
            return r;
        }
        function arreter() {
            actif = false;
            window.PrestigeSondeGels.actif = false;
            if (pastille.parentNode) {
                pastille.parentNode.removeChild(pastille);
            }
        }
        /* l'ancien script est arrive apres nous : un releve « autreSonde », une fois, puis plus aucune mesure */
        function arreterPourAutreSonde() {
            if (autre) {
                return;
            }
            autre = true;
            envoyerResume(false, true);
            arreter();
            window.PrestigeSondeGels.refus = 'autre-sonde';
        }
        enrober();
        setInterval(enrober, 5000); /* controleurs et ecrans charges plus tard ; autre sonde arrivee apres nous */
        setInterval(function () {
            envoyerResume(false);
        }, PERIODE);
        setInterval(sauverLocal, 10000);
        setTimeout(function () {
            relever();
            setInterval(relever, PERIODE_COMPTEURS);
        }, PREMIER_COMPTEURS);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') {
                envoyerResume(true);
            }
        });
        window.addEventListener('pagehide', function () {
            envoyerResume(true);
        });

        /* onglet duplique : il recoit une copie du sessionStorage, donc le meme identifiant qu'un onglet ouvert ; le nouveau
           le demande aux autres et, si l'identifiant est deja pris, en prend un neuf avec un releve vide */
        try {
            /* seul le plus ancien des deux garde l'identifiant (deux demarrages simultanes ne changent pas tous les deux) */
            var moi = nouvelId(), canal = new BroadcastChannel('prestige.sondeGels'), ne = Date.now();
            var plusAncien = function (x) {
                return ne < x.ne || (ne === x.ne && moi < x.de);
            };
            canal.onmessage = function (m) {
                var x = m.data || {};
                if (x.qui === onglet && x.de !== moi && plusAncien(x)) {
                    canal.postMessage({deja: onglet, pour: x.de});
                } else if (x.deja === onglet && x.pour === moi) {
                    onglet = nouvelId();
                    try {
                        sessionStorage.setItem(CLE_ONGLET, onglet);
                    } catch (e) {
                        /* sans importance */
                    }
                    local = [];
                    localModifie = true;
                    window.PrestigeSondeGels.onglet = onglet;
                    sauverLocal();
                }
            };
            canal.postMessage({qui: onglet, de: moi, ne: ne});
        } catch (e) {
            /* BroadcastChannel absent : un seul releve pour les onglets dupliques */
        }

        window.PrestigeSondeGels.actif = true;
        window.PrestigeSondeGels.version = VERSION;
        window.PrestigeSondeGels.onglet = onglet;
        /* pour les tests : envoi immediat (rend le resume envoye) et compteurs depuis le chargement */
        window.PrestigeSondeGels.envoyer = function () {
            return envoyerResume(false);
        };
        window.PrestigeSondeGels.relever = function () {
            relever();
            return compteurs[compteurs.length - 1];
        };
        window.PrestigeSondeGels.chargement = chargement;
        window.PrestigeSondeGels.posteAuto = posteAutoLu;
        window.PrestigeSondeGels.cumul = function () {
            return JSON.parse(JSON.stringify(cumul));
        };
    }

    window.PrestigeSondeGels = {actif: false, version: VERSION};
    demarrer();
})();
