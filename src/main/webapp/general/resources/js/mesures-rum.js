/*
 * EXPERIENCE UTILISATEUR (RUM, retour du 14/10) : ce que vit la personne a la caisse, mesure dans son navigateur.
 *  - API : duree de chaque appel au serveur (XMLHttpRequest, donc Ext.Ajax et les magasins, et fetch), echecs ;
 *  - ECRAN : temps entre le clic sur un menu et l'ecran pret (affiche ET ses appels termines) ;
 *  - ERREUR : erreurs JavaScript (le message seul, nettoye) ;
 *  - PAGE : chargement de l'application ;
 *  - REPRISE (demande du 10/12) : premieres actions apres une pause (aucune touche ni clic pendant 2 min) - duree de
 *    la pause, delai des 10 premieres touches, premier appel et premiere recherche (duree totale et temps du serveur,
 *    en-tete Server-Timing), gels de plus de 1 s dans la minute du retour ; hors reprise, touches et recherches
 *    « actif » servent de reference. Paliers : moins-5min, 5-15min, plus-15min. Le serveur ajoute le poste (nom et
 *    adresse IP). Jamais le texte tape ni la recherche : seulement des durees.
 * Les mesures sont regroupees par minute dans le navigateur et envoyees par lots toutes les 60 s (et a la fermeture)
 * a v1/support/rum. Aucun contenu, aucun parametre d'appel, aucune donnee de patient ou de vente n'est envoye : le
 * serveur ne garde qu'une cle normalisee (ecran, ou methode + chemin sans identifiants). Le serveur peut arreter
 * l'envoi (parametre SUPPORT_RUM_ACTIF).
 */
(function () {
    'use strict';
    if (window.PrestigeRum) {
        return;
    }
    var URL_ENVOI = '../api/v1/support/rum';
    var lots = {}, enCours = 0, actif = true;

    function minute() {
        return Math.floor(Date.now() / 60000) * 60000;
    }

    function ajouter(type, cle, ms, echec, methode) {
        if (!actif || !cle) {
            return;
        }
        var m = minute(), k = m + '|' + type + '|' + (methode || '') + '|' + cle, l = lots[k];
        if (!l) {
            l = lots[k] = {minute: m, type: type, cle: String(cle).substring(0, 300), methode: methode || '', nombre: 0, totalMs: 0, maxMs: 0, echecs: 0};
        }
        ms = Math.max(0, Math.round(ms || 0));
        l.nombre++;
        l.totalMs += ms;
        l.maxMs = Math.max(l.maxMs, ms);
        l.echecs += echec ? 1 : 0;
    }

    /* --- reprise apres inactivite */
    var REPRISE = {seuilMs: 120000, fenetreMs: 60000, touchesMax: 10};
    var derniereAction = Date.now(), reprise = null, tic = Date.now();
    function palier(ms) {
        return ms < 300000 ? 'moins-5min' : (ms < 900000 ? '5-15min' : 'plus-15min');
    }
    function repriseEnCours() {
        if (reprise && Date.now() - reprise.debut > REPRISE.fenetreMs) {
            reprise = null;
        }
        return reprise;
    }
    function action() {
        var t = Date.now(), pause = t - derniereAction;
        derniereAction = t;
        if (pause >= REPRISE.seuilMs) {
            reprise = {palier: palier(pause), debut: t, touches: 0, appel: false, recherche: false};
            /* les gels se comptent a partir du retour (minuteur ralenti pendant la pause : pas un gel) */
            tic = t;
            ajouter('REPRISE', 'inactivite ' + reprise.palier, pause, false);
        }
    }
    /* chemin d'un appel, sans parametres ni identifiants : « v1.vente.search » */
    function chemin(url) {
        var u = String(url || '').split('?')[0].split('#')[0];
        var i = u.indexOf('/api/');
        u = i >= 0 ? u.substring(i + 5) : u.replace(/^(https?:\/\/[^/]+)?\/?(prestige\/)?/, '').replace(/^(\.\.\/)+/, '');
        return u.split('/').filter(function (x) {
            return x && !/\d{3}/.test(x) && x.length < 40;
        }).join('.').replace(/[^A-Za-z0-9_.-]/g, '').substring(0, 100);
    }
    /* recherche : lecture d'une liste distante avec un texte cherche (parametre query d'ExtJS) */
    function estRecherche(methode, url) {
        return String(methode || 'GET').toUpperCase() === 'GET' && /[?&]query=[^&]/.test(String(url || ''));
    }
    function tempsServeur(entete) {
        var m = /app;dur=([0-9.]+)/.exec(String(entete || ''));
        return m ? Math.round(parseFloat(m[1])) : null;
    }
    function mesurerAppel(methode, url, debut, ms, echec, entete) {
        var r = repriseEnCours(), serveur = tempsServeur(entete), rech = estRecherche(methode, url);
        if (r && debut >= r.debut && !r.appel) {
            r.appel = true;
            ajouter('REPRISE', 'appel ' + r.palier, ms, echec);
            if (serveur !== null) {
                ajouter('REPRISE', 'appel-serveur ' + r.palier, Math.min(serveur, ms), echec);
            }
        }
        if (rech) {
            var etat = r && debut >= r.debut && !r.recherche ? r.palier : (r ? null : 'actif');
            if (r && etat) {
                r.recherche = true;
            }
            if (etat) {
                ajouter('REPRISE', 'recherche ' + etat + ' ' + chemin(url), ms, echec);
                if (serveur !== null) {
                    ajouter('REPRISE', 'recherche-serveur ' + etat + ' ' + chemin(url), Math.min(serveur, ms), echec);
                }
            }
        }
    }
    document.addEventListener('mousedown', action, true);
    document.addEventListener('touchstart', action, true);
    document.addEventListener('keydown', function (e) {
        action();
        if (!actif) {
            return;
        }
        var r = repriseEnCours(), etat = r ? (r.touches < REPRISE.touchesMax ? r.palier : null) : 'actif';
        if (!etat || !window.requestAnimationFrame) {
            return;
        }
        if (r) {
            r.touches++;
        }
        var appui = e.timeStamp && e.timeStamp > 1e12 ? e.timeStamp - (Date.now() - performance.now()) : e.timeStamp;
        requestAnimationFrame(function () {
            setTimeout(function () {
                var d = performance.now() - appui;
                if (d >= 0 && d < 600000) {
                    ajouter('REPRISE', 'touche ' + etat, d, false);
                }
            }, 0);
        });
    }, true);
    /* gels dans la minute du retour : minuteur de 250 ms, un ecart de plus de 1 s = page bloquee */
    setInterval(function () {
        var t = Date.now(), ecart = t - tic;
        tic = t;
        var r = actif ? repriseEnCours() : null;
        if (r && ecart > 1250) {
            ajouter('REPRISE', 'gel ' + r.palier, ecart - 250, false);
        }
    }, 250);

    function exclu(url) {
        return !url || String(url).indexOf('support/rum') >= 0;
    }

    /* --- appels : XMLHttpRequest (Ext.Ajax, magasins, envois de fichiers) */
    var ouvrir = XMLHttpRequest.prototype.open, envoyer = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (methode, url) {
        this.__rum = {methode: methode, url: url};
        return ouvrir.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
        var x = this, r = x.__rum;
        if (r && !exclu(r.url)) {
            var debut = Date.now(), fini = false;
            enCours++;
            var terminer = function () {
                if (fini) {
                    return;
                }
                fini = true;
                enCours = Math.max(0, enCours - 1);
                var ms = Date.now() - debut, echec = !(x.status >= 200 && x.status < 400);
                ajouter('API', r.url, ms, echec, r.methode);
                var entete = null;
                try {
                    entete = x.getResponseHeader('Server-Timing');
                } catch (e) {
                    /* sans importance */
                }
                mesurerAppel(r.methode, r.url, debut, ms, echec, entete);
            };
            x.addEventListener('loadend', terminer);
        }
        return envoyer.apply(this, arguments);
    };

    /* --- appels : fetch (ecrans recents) */
    if (window.fetch) {
        var fetchOrigine = window.fetch;
        window.fetch = function (entree, options) {
            var url = typeof entree === 'string' ? entree : (entree && entree.url), methode = (options && options.method) || (entree && entree.method) || 'GET';
            if (exclu(url)) {
                return fetchOrigine.apply(this, arguments);
            }
            var debut = Date.now();
            enCours++;
            return fetchOrigine.apply(this, arguments).then(function (rep) {
                enCours = Math.max(0, enCours - 1);
                var ms = Date.now() - debut;
                ajouter('API', url, ms, !rep.ok, methode);
                mesurerAppel(methode, url, debut, ms, !rep.ok, rep.headers && rep.headers.get ? rep.headers.get('Server-Timing') : null);
                return rep;
            }, function (e) {
                enCours = Math.max(0, enCours - 1);
                ajouter('API', url, Date.now() - debut, true, methode);
                throw e;
            });
        };
    }

    /* --- erreurs JavaScript (sans remplacer le collecteur du Centre de support) */
    window.addEventListener('error', function (e) {
        ajouter('ERREUR', String((e && e.message) || 'Erreur').replace(/[^A-Za-z0-9_. -]/g, ' ').substring(0, 100), 0, true);
    });
    window.addEventListener('unhandledrejection', function () {
        ajouter('ERREUR', 'Promesse rejetee', 0, true);
    });

    /* --- chargement de l'application */
    window.addEventListener('load', function () {
        setTimeout(function () {
            var t = window.performance && performance.timing;
            if (t && t.loadEventEnd > 0 && t.navigationStart > 0) {
                ajouter('PAGE', 'chargement', t.loadEventEnd - t.navigationStart, false);
            }
        }, 0);
    });

    /* --- ouverture d'un ecran : du clic jusqu'a l'ecran rendu et ses appels termines (calme 400 ms, 60 s au plus) */
    var ecran = null;
    function debutEcran(xtype) {
        ecran = {xtype: xtype, debut: Date.now()};
    }
    function finEcranQuandCalme(xtype) {
        var e = ecran;
        if (!e || e.xtype !== xtype) {
            return;
        }
        var calmeDepuis = null;
        var minuteur = setInterval(function () {
            if (ecran !== e) {
                clearInterval(minuteur);
                return;
            }
            var maintenant = Date.now();
            if (enCours === 0) {
                calmeDepuis = calmeDepuis || maintenant;
            } else {
                calmeDepuis = null;
            }
            if ((calmeDepuis && maintenant - calmeDepuis >= 400) || maintenant - e.debut > 60000) {
                clearInterval(minuteur);
                ecran = null;
                ajouter('ECRAN', xtype, (calmeDepuis || maintenant) - e.debut, maintenant - e.debut > 60000);
            }
        }, 100);
    }

    /* --- envoi */
    function lot() {
        var a = [], k, m = minute();
        for (k in lots) {
            if (lots.hasOwnProperty(k)) {
                a.push(lots[k]);
            }
        }
        lots = {};
        return a;
    }
    function envoyerLots(fermeture) {
        var a = lot();
        if (!a.length || !actif) {
            return;
        }
        var corps = JSON.stringify({lots: a});
        if (fermeture && navigator.sendBeacon) {
            navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
            return;
        }
        try {
            fetchOrigineOuXhr(corps);
        } catch (e) {
            /* une mesure perdue ne doit jamais gener la caisse */
        }
    }
    function fetchOrigineOuXhr(corps) {
        var x = new XMLHttpRequest();
        ouvrir.call(x, 'POST', URL_ENVOI);
        x.setRequestHeader('Content-Type', 'application/json');
        x.onload = function () {
            try {
                var o = JSON.parse(x.responseText);
                if (o && o.actif === false) {
                    actif = false;
                }
            } catch (e) {
                /* sans importance */
            }
        };
        envoyer.call(x, corps);
    }
    setInterval(function () {
        envoyerLots(false);
    }, 60000);
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            envoyerLots(true);
        }
    });

    window.PrestigeRum = {debutEcran: debutEcran, finEcranQuandCalme: finEcranQuandCalme, envoyer: envoyerLots,
        /* pour les tests : nombre d'appels en cours et lots en attente */
        etat: function () {
            return {enCours: enCours, lots: Object.keys(lots).length, actif: actif, reprise: !!repriseEnCours()};
        },
        /* pour les tests : seuil de la pause ramene a quelques secondes */
        reglerReprise: function (o) {
            if (o && o.seuilMs > 0) {
                REPRISE.seuilMs = o.seuilMs;
            }
            if (o && o.fenetreMs > 0) {
                REPRISE.fenetreMs = o.fenetreMs;
            }
            derniereAction = Date.now();
            reprise = null;
        }};
})();
