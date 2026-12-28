/* global Ext, testextjs, prestigeOuvrirTaches, prestigeOuvrirMessages, prestigeMessagesBadge, prestigeTachesBadge */
/*
 * 15/12 : toasts des messages entre collegues et des taches en attente.
 *
 * Chaque poste connecte interroge le serveur toutes les 10 s (GET v1/messages-internes/a-signaler) :
 *  - message recu : un toast « Message de … » avec un extrait ; un clic le marque lu et ouvre l'onglet « Messages » de
 *    « Tâches en attente » sur le fil de l'expediteur ; la croix le ferme sans le marquer lu ;
 *  - tache en attente (droits du menu « Tâches en attente » et des notifications de taches) : un toast par tache, une seule fois par tache
 *    et par personne (le serveur le note) ; un clic ouvre « Tâches en attente » sur la tache ; la pastille de l'icone
 *    des taches est mise a jour en meme temps ;
 *  - un poste deconnecte recoit, a sa prochaine connexion, ce qui ne lui a pas encore ete signale.
 * Duree : parametre KEY_NOTIFICATION_DUREE_TOAST (45 s par defaut, 0 = jusqu'a la fermeture). Aucune fenetre : le toast
 * flotte en haut a droite, par-dessus l'ecran, sans rien decaler. Au-dela de 3 toasts d'un coup, un toast de synthese.
 */
(function () {
    'use strict';

    var URL = '../api/v1/messages-internes/a-signaler';
    var PERIODE = 10000, MAX_PAR_TOUR = 3;
    var minuteur = null, arrete = false, enCours = false;

    var esc = function (s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
        });
    };

    function styles() {
        if (document.getElementById('pmt-styles')) {
            return;
        }
        var st = document.createElement('style');
        st.id = 'pmt-styles';
        st.textContent = '#pmt-pile{position:fixed;right:16px;top:64px;z-index:30001;width:360px;max-width:calc(100vw - 32px);'
                + 'display:flex;flex-direction:column;gap:8px;pointer-events:none}'
                + '.pmt-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:10px;padding:10px 10px 10px 12px;border-radius:10px;'
                + 'background:#ffffff;border:1px solid #c9d6e6;box-shadow:0 10px 28px rgba(15,23,42,.22),0 2px 6px rgba(15,23,42,.12);'
                + 'font:13px "Segoe UI",Arial,sans-serif;color:#1e293b;cursor:pointer;animation:pmt-arrivee .2s ease-out}'
                + '.pmt-toast:hover{border-color:#1e3a5f}'
                + '.pmt-toast:focus-visible{outline:2px solid #f2b84b;outline-offset:2px}'
                + '@keyframes pmt-arrivee{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}'
                + '.pmt-ic{width:30px;height:30px;flex:0 0 30px;border-radius:50%;display:grid;place-items:center;color:#fff;font-size:15px;background:#1e3a5f}'
                + '.pmt-tache .pmt-ic{background:#16a085}'
                + '.pmt-corps{flex:1 1 auto;min-width:0;line-height:1.35}'
                + '.pmt-titre{display:block;font-weight:600}'
                + '.pmt-texte{display:block;white-space:pre-wrap;overflow-wrap:anywhere;max-height:7.5em;overflow:hidden}'
                + '.pmt-heure{display:block;font-size:11px;color:#64748b;margin-top:2px}'
                + '.pmt-fermer{flex:0 0 auto;border:0;background:transparent;color:#64748b;font-size:14px;line-height:1;padding:2px 4px;cursor:pointer;border-radius:4px}'
                + '.pmt-fermer:hover{background:#eef2f7;color:#1e293b}';
        document.head.appendChild(st);
    }

    function pile() {
        var p = document.getElementById('pmt-pile');
        if (!p) {
            p = document.createElement('div');
            p.id = 'pmt-pile';
            p.setAttribute('aria-live', 'polite');
            document.body.appendChild(p);
        }
        return p;
    }

    function retirer(el) {
        if (el && el.parentNode) {
            el.parentNode.removeChild(el);
        }
    }

    function heure(d) {
        var m = /(\d{2}):(\d{2})/.exec(String(d || '').split(' ')[1] || '');
        return m ? m[1] + ' h ' + m[2] : '';
    }

    /* toast : type (message, tache, synthese), id, titre, texte, heure ; action au clic */
    function poser(o, duree, action) {
        styles();
        var el = document.createElement('div');
        el.className = 'pmt-toast pmt-' + o.type;
        el.setAttribute('role', 'alert');
        el.tabIndex = 0;
        el.setAttribute('data-type', o.type);
        el.setAttribute('data-id', o.id || '');
        el.setAttribute('data-duree', String(duree));
        el.setAttribute('data-apparu', String(Date.now()));
        el.innerHTML = '<span class="pmt-ic"><i class="fa ' + (o.type === 'tache' ? 'fa-clipboard-check' : 'fa-envelope') + '"></i></span>'
                + '<span class="pmt-corps"><span class="pmt-titre">' + esc(o.titre) + '</span>'
                + (o.texte ? '<span class="pmt-texte">' + esc(o.texte) + '</span>' : '')
                + (o.heure ? '<span class="pmt-heure">' + esc(o.heure) + '</span>' : '') + '</span>'
                + '<button type="button" class="pmt-fermer" title="Fermer" aria-label="Fermer">✕</button>';
        pile().appendChild(el);
        var minuterie = duree > 0 ? setTimeout(function () {
            retirer(el);
        }, duree * 1000) : null;
        var agir = function (ev) {
            var fermer = ev.target && ev.target.closest && ev.target.closest('.pmt-fermer');
            clearTimeout(minuterie);
            retirer(el);
            if (!fermer) {
                action();
            }
        };
        el.addEventListener('click', agir);
        el.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
                agir(ev);
            } else if (ev.key === 'Escape') {
                clearTimeout(minuterie);
                retirer(el);
            }
        });
        return el;
    }

    var TYPES_TACHE = {DECONDITIONNEMENT: 'Boîte ouverte', PRIX_MODIFIE: 'Prix modifié', VENTE_STOCK_NUL: 'Vente à stock nul'};

    function afficher(r) {
        var duree = Number(r.duree);
        duree = isNaN(duree) || duree < 0 ? 45 : duree;
        var msgs = r.messages || [], taches = r.taches || [];
        msgs.slice(0, MAX_PAR_TOUR).forEach(function (m) {
            poser({type: 'message', id: m.id, titre: 'Message de ' + (m.deNom || 'un collègue') + (m.groupe ? ' · groupe ' + m.groupe : ''),
                texte: m.texte, heure: heure(m.creeLe)}, duree, function () {
                Ext.Ajax.request({url: '../api/v1/messages-internes/' + encodeURIComponent(m.id) + '/lu', method: 'POST',
                    callback: function (o, ok, rep) {
                        var x = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                        if (typeof prestigeMessagesBadge === 'function' && x.nonLus !== undefined) {
                            prestigeMessagesBadge(x.nonLus);
                        }
                        prestigeOuvrirMessages(m.de);
                    }});
            });
        });
        if (msgs.length > MAX_PAR_TOUR) {
            poser({type: 'synthese', id: '', titre: (msgs.length - MAX_PAR_TOUR) + ' autre(s) message(s) reçu(s)',
                texte: 'Ouvrir l\'onglet Messages'}, duree, function () {
                prestigeOuvrirMessages();
            });
        }
        taches.slice(0, MAX_PAR_TOUR).forEach(function (t) {
            poser({type: 'tache', id: t.id, titre: 'Tâche en attente : ' + (TYPES_TACHE[t.type] || t.type),
                texte: (t.cip ? t.cip + ' ' : '') + (t.libelle || '') + (t.quantite ? ' (qté ' + t.quantite + ')' : ''),
                heure: heure(t.creeLe)}, duree, function () {
                prestigeOuvrirTaches({tacheId: t.id});
            });
        });
        if (taches.length > MAX_PAR_TOUR) {
            poser({type: 'tache', id: '', titre: (taches.length - MAX_PAR_TOUR) + ' autre(s) tâche(s) en attente',
                texte: 'Ouvrir « Tâches en attente »'}, duree, function () {
                prestigeOuvrirTaches({});
            });
        }
        /* suite du plan du 27/12, point 5 : la pastille suit meme sans le droit des notifications */
        if ((taches.length || r.tachesNouvelles) && typeof prestigeTachesBadge === 'function') {
            prestigeTachesBadge();
        }
        if (typeof prestigeMessagesBadge === 'function') {
            prestigeMessagesBadge(r.nonLus);
        }
        /* l'ecran des messages ouvert se met a jour seul */
        if (msgs.length) {
            var ecran = Ext.ComponentQuery.query('messagesinternes')[0];
            if (ecran && typeof ecran.rafraichir === 'function') {
                ecran.rafraichir();
            }
        }
    }

    function verifier() {
        if (arrete || enCours || !window.Ext || !Ext.Ajax) {
            return;
        }
        enCours = true;
        /* fetch et non Ext.Ajax : cet appel periodique ne doit declencher aucun ecouteur global (sondes de geometrie,
           mesure de l'ouverture des ecrans, roue d'attente des boutons) */
        fetch(URL, {credentials: 'same-origin', cache: 'no-store'}).then(function (rep) {
            /* session perdue (le filtre repond 401) : plus d'interrogation */
            if (rep.status === 401) {
                return {deconnecte: true};
            }
            return rep.ok ? rep.json() : null;
        }).then(function (r) {
            enCours = false;
            if (r && r.deconnecte) {
                arrete = true;
                clearInterval(minuteur);
                return;
            }
            if (r && r.success) {
                afficher(r);
            }
        }).catch(function () {
            enCours = false;
        });
    }

    function demarrer() {
        if (!(window.Ext && window.testextjs && testextjs.app && Ext.getCmp('msg-btn'))) {
            setTimeout(demarrer, 1000);
            return;
        }
        verifier();
        minuteur = setInterval(verifier, PERIODE);
    }

    window.PrestigeToasts = {verifier: verifier, poser: poser};
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', demarrer);
    } else {
        demarrer();
    }
})();
